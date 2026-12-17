// Análisis web de la fase 2 (BEX-010 a BEX-016): validación y normalización
// de URL con rechazo previo a cualquier conexión (A10/SSRF), semántica de
// robots.txt según la RFC 9309 con la política más estricta de BexIA
// (no se rastrea ante 401, 403, 429, 5xx ni fallos de red), extracción de
// datos de HTML y reglas de construcción del perfil candidato con
// procedencia por dato. Todo puro y sin E/S: la red la aporta el
// DescargadorWeb (adaptador), la persistencia la aplica el módulo de API.
// La validación de la IP resuelta por DNS (anti rebinding) vive con el
// adaptador de red real, que aún no está autorizado.
import type {
  DatoPerfil,
  DatosExtraidos,
  JsonLdNegocio,
  PerfilCandidato,
  ResultadoRobots,
} from '@bexia/compartido';
import { exito, fallo, type Resultado } from './comun.js';

// ── Paso 1 · Validar la URL (antes de conectar, BEX-011 y A10) ──

export type CodigoErrorUrl =
  | 'esquema_no_valido'
  | 'usuario_en_url'
  | 'longitud_excesiva'
  | 'host_no_publico';

export interface UrlDepurada {
  bruta: string;
  normalizada: string;
  host: string;
}

const LONGITUD_MAXIMA_URL = 2048;
const PARAMETROS_SEGUIMIENTO = new Set(['gclid', 'fbclid', 'msclkid', 'mc_eid', 'mc_cid']);
const HOSTS_PROHIBIDOS = new Set(['localhost', 'metadata.google.internal']);

function ipv4AOctetos(host: string): number[] | null {
  const partes = host.split('.');
  if (partes.length !== 4) return null;
  const octetos: number[] = [];
  for (const parte of partes) {
    if (!/^\d{1,3}$/.test(parte)) return null;
    const valor = Number(parte);
    if (valor > 255) return null;
    octetos.push(valor);
  }
  return octetos;
}

function ipv4Bloqueado(octetos: number[]): boolean {
  const a = octetos[0] ?? 0;
  const b = octetos[1] ?? 0;
  if (a === 0 || a === 10 || a === 127) return true; // no especificada, privada, loopback
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a === 169 && b === 254) return true; // enlace local: incluye metadatos de nube
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast, reservado y experimental
  return false;
}

/** Expande una IPv6 (con o sin corchetes) a sus 8 grupos; null si no lo es. */
function expandirIpv6(host: string): number[] | null {
  const limpio = host.replace(/^\[/, '').replace(/\]$/, '').toLowerCase();
  if (!limpio.includes(':') || limpio.includes('%')) return null;
  const gruposDe = (texto: string): number[] | null => {
    if (texto === '') return [];
    const salida: number[] = [];
    for (const grupo of texto.split(':')) {
      const ipv4 = ipv4AOctetos(grupo);
      if (ipv4) {
        salida.push((ipv4[0] ?? 0) * 256 + (ipv4[1] ?? 0), (ipv4[2] ?? 0) * 256 + (ipv4[3] ?? 0));
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/.test(grupo)) return null;
      salida.push(parseInt(grupo, 16));
    }
    return salida;
  };
  const partes = limpio.split('::');
  if (partes.length > 2) return null;
  if (partes.length === 1) {
    const grupos = gruposDe(limpio);
    return grupos && grupos.length === 8 ? grupos : null;
  }
  const izquierda = gruposDe(partes[0] ?? '');
  const derecha = gruposDe(partes[1] ?? '');
  if (!izquierda || !derecha) return null;
  const faltan = 8 - izquierda.length - derecha.length;
  if (faltan < 0) return null;
  return [...izquierda, ...new Array<number>(faltan).fill(0), ...derecha];
}

function ipv6Bloqueado(g: number[]): boolean {
  const cero = (i: number) => g[i] === 0;
  const prefijoCero = [0, 1, 2, 3, 4, 5].every(cero);
  const v4 = [(g[6] ?? 0) >> 8, (g[6] ?? 0) & 0xff, (g[7] ?? 0) >> 8, (g[7] ?? 0) & 0xff];
  if (prefijoCero) return ipv4Bloqueado(v4); // ::, ::1 y compatibles ::a.b.c.d
  if ([0, 1, 2, 3, 4].every(cero) && g[5] === 0xffff) return ipv4Bloqueado(v4); // mapeadas
  if (g[0] === 0x64 && g[1] === 0xff9b) return ipv4Bloqueado(v4); // NAT64 64:ff9b::/96
  const byteAlto = (g[0] ?? 0) >> 8;
  if (byteAlto === 0xfc || byteAlto === 0xfd) return true; // ULA fc00::/7
  if ((g[0] ?? 0) >>> 6 === 0x3fa) return true; // enlace local fe80::/10
  if (byteAlto === 0xff) return true; // multicast ff00::/8
  return false;
}

export function validarYNormalizarUrl(
  bruta: string,
): Resultado<UrlDepurada, { codigo: CodigoErrorUrl; detalle: string }> {
  if (bruta.length > LONGITUD_MAXIMA_URL) {
    return fallo({ codigo: 'longitud_excesiva', detalle: 'La URL supera los 2048 caracteres.' });
  }
  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    return fallo({ codigo: 'esquema_no_valido', detalle: 'La dirección no es una URL válida.' });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return fallo({ codigo: 'esquema_no_valido', detalle: 'Solo se aceptan direcciones http y https.' });
  }
  if (url.username !== '' || url.password !== '') {
    return fallo({ codigo: 'usuario_en_url', detalle: 'La URL no puede llevar usuario ni contraseña.' });
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const noPublico = (): { codigo: CodigoErrorUrl; detalle: string } => ({
    codigo: 'host_no_publico',
    detalle: 'El dominio no es público: no se rastrea por política de seguridad (SSRF).',
  });
  if (HOSTS_PROHIBIDOS.has(host) || host.endsWith('.localhost')) return fallo(noPublico());
  const octetos = ipv4AOctetos(host);
  if (octetos && ipv4Bloqueado(octetos)) return fallo(noPublico());
  const grupos = expandirIpv6(host);
  if (grupos && ipv6Bloqueado(grupos)) return fallo(noPublico());
  if (!octetos && !grupos && (!host.includes('.') || !/^[a-z0-9.-]+$/.test(host))) {
    return fallo(noPublico());
  }
  return exito({ bruta, normalizada: normalizarUrl(url), host });
}

// ── Paso 2 · Normalizar y deduplicar (CL-14: hash de URL, ventana 24 h) ──

export function normalizarUrl(url: URL): string {
  const copia = new URL(url.toString());
  copia.hash = '';
  for (const clave of [...copia.searchParams.keys()]) {
    if (clave.startsWith('utm_') || PARAMETROS_SEGUIMIENTO.has(clave)) {
      copia.searchParams.delete(clave);
    }
  }
  let salida = copia.toString();
  if (copia.pathname === '/' && !copia.search) salida = salida.replace(/\/$/, '');
  return salida;
}

// ── Paso 3 · robots.txt según la RFC 9309, con la política propia de BexIA ──

export const AGENTE_RASTREADOR = 'BexIA-Analizador';
export const VENTANA_CACHE_ROBOTS_MS = 24 * 3_600_000;

interface ReglaPath {
  permite: boolean;
  ruta: string;
}

function analizarRobots(texto: string): Map<string, ReglaPath[]> {
  const grupos = new Map<string, ReglaPath[]>();
  let agentes: string[] = [];
  for (const lineaCruda of texto.split(/\r?\n/)) {
    const linea = lineaCruda.replace(/#.*$/, '').trim();
    if (linea === '') continue;
    const separador = linea.indexOf(':');
    if (separador < 0) continue; // línea no analizable: se ignora (RFC 9309, 2.3.1.5)
    const clave = linea.slice(0, separador).trim().toLowerCase();
    const valor = linea.slice(separador + 1).trim();
    if (clave === 'user-agent') {
      agentes = valor.toLowerCase().split(/[ \t,]+/).filter(Boolean);
      continue;
    }
    if (clave !== 'disallow' && clave !== 'allow') continue; // sitemap, crawl-delay…: sin efecto
    if (agentes.length === 0) continue;
    const regla: ReglaPath =
      clave === 'disallow' && valor === '' ? { permite: true, ruta: '' } : { permite: clave === 'allow', ruta: valor };
    for (const agente of agentes) {
      const lista = grupos.get(agente) ?? [];
      lista.push(regla);
      grupos.set(agente, lista);
    }
  }
  return grupos;
}

/** ¿Permite robots.txt rastrear esta ruta para el agente de BexIA? */
export function permiteRastrear(textoRobots: string, ruta: string, agente = AGENTE_RASTREADOR): boolean {
  const grupos = analizarRobots(textoRobots);
  const propias = grupos.get(agente.toLowerCase()) ?? grupos.get('*') ?? [];
  const aplicables = propias.filter((r) => r.ruta === '' || ruta.startsWith(r.ruta));
  if (aplicables.length === 0) return true;
  const masEspecifica = aplicables.reduce((a, b) =>
    b.ruta.length > a.ruta.length || (b.ruta.length === a.ruta.length && b.permite && !a.permite) ? b : a,
  );
  return masEspecifica.permite;
}

export interface DecisionRastreo {
  rastrear: boolean;
  motivo: string;
}

/**
 * Decide si se rastrea según el resultado de pedir robots.txt. La semántica
 * 4xx/5xx/inalcanzable es de la RFC 9309; el no rastrear ante 401, 403 y 429
 * es política propia de BexIA (más estricta que la RFC), no una regla de
 * Google: se ofrece el camino manual.
 */
export function decisionRastreoRobots(resultado: ResultadoRobots): DecisionRastreo {
  if (resultado.tipo === 'cuerpo') {
    return { rastrear: true, motivo: 'robots.txt entregado: se aplican sus reglas página a página.' };
  }
  if (resultado.tipo === 'error-red') {
    return { rastrear: false, motivo: 'robots.txt inalcanzable por red: se asume prohibición total (RFC 9309).' };
  }
  const { estado } = resultado;
  if (estado >= 500) {
    return { rastrear: false, motivo: `robots.txt respondió ${estado}: se asume prohibición total (RFC 9309).` };
  }
  if (estado === 401 || estado === 403) {
    return {
      rastrear: false,
      motivo: `robots.txt respondió ${estado}: política de BexIA, no se rastrea y se ofrece el camino manual.`,
    };
  }
  if (estado === 429) {
    return {
      rastrear: false,
      motivo: 'robots.txt respondió 429: política de BexIA, no se rastrea ni se insiste.',
    };
  }
  return {
    rastrear: true,
    motivo: `robots.txt respondió ${estado}: el archivo no existe y se puede acceder a todo (RFC 9309).`,
  };
}

/** ¿Sigue vigente la copia de robots.txt? 24 h, salvo inalcanzable (RFC 9309). */
export function cacheRobotsVigente(consultadoAt: Date, ahora: Date, inalcanzable: boolean): boolean {
  if (inalcanzable) return true;
  return ahora.getTime() - consultadoAt.getTime() < VENTANA_CACHE_ROBOTS_MS;
}

// ── Paso 4 · Descubrir páginas candidatas (portada, menú, prioridad) ──

export const LIMITE_PAGINAS = 20;
const PRIORIDAD_RUTAS = ['servic', 'contact', 'precio', 'tarifa', 'horario', 'pregunta', 'faq', 'quienes'];

/** Elige páginas del menú priorizando servicios, contacto, precios y horarios. */
export function descubrirPaginas(enlaces: ReadonlyArray<{ href: string }>, portada: string): string[] {
  const claveDe = (url: string): string | null => {
    try {
      const destino = new URL(url);
      return `${destino.host}${destino.pathname === '/' ? '' : destino.pathname}`;
    } catch {
      return null;
    }
  };
  const clavePortada = claveDe(portada);
  if (clavePortada === null) return [];
  const vistas = new Set<string>([clavePortada]);
  const candidatas: { url: string; prioridad: number }[] = [];
  for (const { href } of enlaces) {
    const clave = claveDe(href);
    if (clave === null || vistas.has(clave)) continue;
    vistas.add(clave);
    const ruta = new URL(href).pathname.toLowerCase();
    const prioridad = PRIORIDAD_RUTAS.findIndex((p) => ruta.includes(p));
    candidatas.push({ url: href, prioridad: prioridad < 0 ? PRIORIDAD_RUTAS.length : prioridad });
  }
  return candidatas
    .sort((a, b) => a.prioridad - b.prioridad)
    .slice(0, LIMITE_PAGINAS - 1)
    .map((c) => c.url);
}

// ── Paso 6 · Extraer: texto principal y datos estructurados ──

const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  uuml: 'ü',
  iquest: '¿',
  iexcl: '¡',
};

function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&#(\d+);/g, (_, codigo: string) => String.fromCodePoint(Number(codigo)))
    .replace(/&([a-z]+);/g, (original, nombre: string) => ENTIDADES[nombre] ?? original);
}

function limpiarTexto(html: string): string {
  return decodificarEntidades(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function horarioDe(valor: unknown): string | null {
  if (typeof valor === 'string') return valor;
  if (Array.isArray(valor) && valor.every((v) => typeof v === 'string')) return valor.join(', ');
  return null;
}

function direccionDe(valor: unknown): string | null {
  if (typeof valor === 'string') return valor;
  if (valor && typeof valor === 'object') {
    const o = valor as Record<string, unknown>;
    const partes = ['streetAddress', 'addressLocality', 'postalCode', 'addressCountry']
      .map((c) => (typeof o[c] === 'string' ? o[c] : null))
      .filter((p): p is string => p !== null);
    return partes.length > 0 ? partes.join(', ') : null;
  }
  return null;
}

function extraerJsonLd(html: string): JsonLdNegocio | null {
  const bloques = html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const bloque of bloques) {
    let dato: unknown;
    try {
      dato = JSON.parse((bloque[1] ?? '').trim());
    } catch {
      continue; // JSON-LD mal formado: se ignora, el análisis sigue
    }
    const grafo =
      Array.isArray(dato) || (dato !== null && typeof dato === 'object' && '@graph' in dato);
    const candidatos: unknown[] = Array.isArray(dato)
      ? dato
      : grafo && Array.isArray((dato as { '@graph'?: unknown })['@graph'])
        ? ((dato as { '@graph': unknown[] })['@graph'])
        : [dato];
    for (const candidato of candidatos) {
      if (!candidato || typeof candidato !== 'object') continue;
      const o = candidato as Record<string, unknown>;
      if (!('@type' in o) && !('name' in o)) continue;
      return {
        nombre: typeof o['name'] === 'string' ? o['name'] : null,
        telefono: typeof o['telephone'] === 'string' ? o['telephone'] : null,
        horario: horarioDe(o['openingHours']),
        direccion: direccionDe(o['address']),
        tipo: typeof o['@type'] === 'string' ? o['@type'] : null,
      };
    }
  }
  return null;
}

export function extraerDeHtml(html: string, urlPagina: string): DatosExtraidos {
  const base = new URL(urlPagina);
  const titulo = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const descripcion =
    html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ??
    html.match(/<meta\b[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] ??
    null;
  const encabezados = [...html.matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)]
    .map((m) => ({ nivel: Number(m[1]), texto: limpiarTexto(m[2] ?? '') }))
    .filter((e) => e.texto !== '');
  const idioma = html.match(/<html\b[^>]*\blang=["']([a-zA-Z-]+)["']/i)?.[1]?.toLowerCase() ?? null;
  const alternativasIdioma = [...html.matchAll(/<link\b[^>]*hreflang=["']([a-zA-Z-]+)["']/gi)].map(
    (m) => (m[1] ?? '').toLowerCase(),
  );
  const enlacesVistos = new Set<string>();
  const enlaces: { href: string; texto: string }[] = [];
  for (const m of html.matchAll(/<a\b[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let destino: URL;
    try {
      destino = new URL(m[1] ?? '', base);
    } catch {
      continue;
    }
    if (destino.protocol !== 'http:' && destino.protocol !== 'https:') continue;
    if (destino.host !== base.host) continue;
    const href = `${destino.origin}${destino.pathname}`;
    if (enlacesVistos.has(href)) continue;
    enlacesVistos.add(href);
    const texto = limpiarTexto(m[2] ?? '');
    if (texto !== '') enlaces.push({ href, texto });
  }
  const textoPrincipal = limpiarTexto(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(nav|header|footer)\b[\s\S]*?<\/\1>/gi, ' '),
  );
  return {
    titulo: titulo !== undefined ? decodificarEntidades(titulo).trim() : null,
    descripcion: descripcion !== null ? decodificarEntidades(descripcion).trim() : null,
    encabezados,
    jsonLd: extraerJsonLd(html),
    enlaces,
    idioma,
    alternativasIdioma,
    textoPrincipal,
  };
}

// ── Paso 8 · Reglas de construcción del perfil (adaptador simulado) ──

const SECTORES: ReadonlyArray<{ clave: string; nombre: string }> = [
  { clave: 'panaderia', nombre: 'panadería' },
  { clave: 'reposteria', nombre: 'repostería' },
  { clave: 'peluqueria', nombre: 'peluquería' },
  { clave: 'barberia', nombre: 'barbería' },
  { clave: 'fontaneria', nombre: 'fontanería' },
  { clave: 'electricista', nombre: 'electricista' },
  { clave: 'cerrajeria', nombre: 'cerrajería' },
  { clave: 'veterinaria', nombre: 'veterinaria' },
  { clave: 'dental', nombre: 'clínica dental' },
  { clave: 'gimnasio', nombre: 'gimnasio' },
  { clave: 'restaurante', nombre: 'restaurante' },
  { clave: 'cafe', nombre: 'café' },
  { clave: 'floristeria', nombre: 'floristería' },
  { clave: 'taller', nombre: 'taller' },
  { clave: 'asesoria', nombre: 'asesoría' },
  { clave: 'limpieza', nombre: 'limpieza' },
];

const ENCABEZADOS_GENERICOS = new Set([
  'inicio',
  'contacto',
  'menu',
  'menú',
  'sobre nosotros',
  'politica de privacidad',
  'politica de cookies',
  'aviso legal',
  'blog',
  'noticias',
]);

function sinAcentos(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function detectado<T>(valor: T, fuente: string, razon: string): DatoPerfil<T> {
  return { valor, procedencia: 'detectado', fuente, razon };
}

function inferido<T>(valor: T, fuente: string | null, razon: string): DatoPerfil<T> {
  return { valor, procedencia: 'inferido', fuente, razon };
}

function limpiarTitulo(titulo: string): string {
  return titulo.split(/\s+[|–—]\s+/)[0]?.trim() ?? titulo.trim();
}

function sectorDe(
  paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>,
): DatoPerfil<string> | null {
  const portada = paginas[0];
  if (portada?.datos.jsonLd?.tipo && portada.datos.jsonLd.tipo !== 'LocalBusiness') {
    return detectado(portada.datos.jsonLd.tipo, portada.url, 'tipo de LocalBusiness en JSON-LD');
  }
  const texto = paginas
    .map((p) => `${p.datos.titulo ?? ''} ${p.datos.descripcion ?? ''} ${p.datos.textoPrincipal}`)
    .join(' ');
  const plano = sinAcentos(texto);
  for (const sector of SECTORES) {
    if (plano.includes(sector.clave)) {
      return inferido(sector.nombre, null, 'mencionado en el texto de las páginas leídas');
    }
  }
  return null;
}

function serviciosDe(
  paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>,
): DatoPerfil<string>[] {
  const paginaServicios =
    paginas.find((p) => p.url.toLowerCase().includes('servic')) ??
    paginas
      .slice(1)
      .reduce<undefined | { url: string; datos: DatosExtraidos }>(
        (mejor, p) => (mejor === undefined || p.datos.encabezados.length > mejor.datos.encabezados.length ? p : mejor),
        undefined,
      );
  if (!paginaServicios) return [];
  return paginaServicios.datos.encabezados
    .filter((e) => e.nivel >= 2 && !ENCABEZADOS_GENERICOS.has(sinAcentos(e.texto)))
    .slice(0, 6)
    .map((e) => detectado(e.texto, paginaServicios.url, 'encabezado de la página de servicios'));
}

function tonoDe(paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>): DatoPerfil<string> | null {
  const texto = paginas.map((p) => p.datos.textoPrincipal).join(' ');
  const tuteos = texto.match(/\b(tú|tu|te|contigo|os|vuestro)\b/gi)?.length ?? 0;
  const exclamaciones = /[¡!]/.test(texto);
  const usted = /\b(usted|ustedes)\b/i.test(texto);
  // Una sola señal aislada (un «tu» suelto en un texto genérico) no basta
  // para inferir tono: se exige evidencia repetida o combinada.
  if (usted && tuteos === 0) return inferido('formal', null, 'tratamiento de usted en el texto');
  if (tuteos >= 2 || (tuteos >= 1 && exclamaciones)) {
    return inferido('cercano', null, 'tratamiento de tú y registro directo del texto');
  }
  return null;
}

/** Reglas del análisis: cada dato con su evidencia; sin evidencia, campo vacío. */
export function construirPerfilCandidato(
  paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>,
): PerfilCandidato {
  const portada = paginas[0];
  if (!portada) {
    return {
      nombre: null,
      sector: null,
      servicios: [],
      tono: null,
      telefono: null,
      horario: null,
      idioma: null,
      hayVersionEspanola: false,
    };
  }
  const jsonLd = portada.datos.jsonLd;
  const nombre = jsonLd?.nombre
    ? detectado(jsonLd.nombre, portada.url, 'nombre en JSON-LD de LocalBusiness')
    : portada.datos.titulo
      ? detectado(limpiarTitulo(portada.datos.titulo), portada.url, 'título de la portada')
      : null;
  return {
    nombre,
    sector: sectorDe(paginas),
    servicios: serviciosDe(paginas),
    tono: tonoDe(paginas),
    telefono: jsonLd?.telefono ? detectado(jsonLd.telefono, portada.url, 'teléfono en JSON-LD') : null,
    horario: jsonLd?.horario ? detectado(jsonLd.horario, portada.url, 'horario en JSON-LD') : null,
    idioma: portada.datos.idioma,
    hayVersionEspanola:
      (portada.datos.idioma?.startsWith('es') ?? false) ||
      portada.datos.alternativasIdioma.some((a) => a.startsWith('es')),
  };
}

// ── Calidad de la extracción: acierto frente a resultados esperados ──

export interface ResultadoEsperadoPerfil {
  nombre: string | null;
  sector: string | null;
  servicios: string[];
  tono: string | null;
}

/**
 * Acierto del análisis frente a los resultados esperados revisados a mano,
 * contando cada campo obligatorio como un dato (nombre, sector, tono y cada
 * servicio esperado). Un campo esperado vacío que llega vacío cuenta como
 * acierto: no inventar también es acertar.
 */
export function calcularAcierto(
  candidato: PerfilCandidato,
  esperado: ResultadoEsperadoPerfil,
): { aciertos: number; total: number; porcentaje: number } {
  const normalizar = (t: string) => t.trim().toLowerCase();
  const comprobaciones: boolean[] = [];
  const coincide = (dato: DatoPerfil<string> | null, esperadoValor: string | null): boolean => {
    if (esperadoValor === null) return dato === null;
    return dato !== null && normalizar(dato.valor) === normalizar(esperadoValor);
  };
  comprobaciones.push(coincide(candidato.nombre, esperado.nombre));
  comprobaciones.push(coincide(candidato.sector, esperado.sector));
  comprobaciones.push(coincide(candidato.tono, esperado.tono));
  for (const servicio of esperado.servicios) {
    comprobaciones.push(candidato.servicios.some((s) => normalizar(s.valor) === normalizar(servicio)));
  }
  const aciertos = comprobaciones.filter(Boolean).length;
  const total = comprobaciones.length;
  return { aciertos, total, porcentaje: total === 0 ? 0 : aciertos / total };
}
