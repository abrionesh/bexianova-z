// Pipeline del análisis web como trabajo persistido: solicitud con 202 y
// consulta de estado (BEX-010), deduplicación por hash de URL y ventana de
// 24 h (CL-14, UNIT-07), un trabajo activo por usuario (RN-12 aproximada con
// índice único parcial en la base de datos), ejecución respetuosa con
// robots.txt (RFC 9309 y política BexIA), límites, extracción y perfil
// candidato (BEX-012). Sin BullMQ ni proveedor de IA en esta primera demo:
// la ejecución se dispara en la primera consulta de estado y el análisis lo
// hace el adaptador simulado. La huella por página llega con el descargador
// real (pendiente de autorización de red); el re-análisis sin coste se
// sostiene hoy con la deduplicación por hash.
import { crearHashSha256 } from '@bexia/adaptadores';
import {
  AGENTE_RASTREADOR,
  decisionRastreoRobots,
  descubrirPaginas,
  extraerDeHtml,
  LIMITE_PAGINAS,
  permiteRastrear,
  validarYNormalizarUrl,
} from '@bexia/dominio';
import { TIEMPO_LIMITE_MS, VENTANA_DEDUPLICACION_MS, type DependenciasNegocios } from './comunes.js';
import { insertarPerfilCandidato } from './perfiles.js';

export type EstadoTrabajo = 'pendiente' | 'ejecutando' | 'completado' | 'fallido';

export type TipoFalloAnalisis =
  | 'rastreo-prohibido'
  | 'robots-no-accesible'
  | 'web-no-disponible'
  | 'redireccion-bloqueada'
  | 'tiempo-agotado'
  | 'error-interno';

interface FilaTrabajo {
  id: string;
  usuario_id: string;
  url: string;
  url_normalizada: string;
  hash_url: string;
  estado: EstadoTrabajo;
  tipo_fallo: string | null;
  detalle_fallo: string | null;
  perfil_id: string | null;
  paginas: string[];
  avisos: string[];
  created_at: Date;
  terminado_at: Date | null;
  duracion_ms: number | null;
}

export type ResultadoSolicitud =
  | { tipo: 'creado'; id: string }
  | { tipo: 'reutilizado'; id: string; estado: EstadoTrabajo }
  | { tipo: 'en-curso' }
  | { tipo: 'url-invalida'; detalle: string };

export interface VistaTrabajo {
  id: string;
  url: string;
  estado: EstadoTrabajo;
  tipo_fallo: string | null;
  detalle_fallo: string | null;
  avisos: string[];
  paginas_leidas: string[];
  perfil_id: string | null;
  creado_at: Date;
  terminado_at: Date | null;
  duracion_ms: number | null;
}

function esDuplicado(error: unknown): boolean {
  return (
    error instanceof Error && 'code' in error && (error as { code?: unknown }).code === '23505'
  );
}

/** Paso 1 y 2: validar, normalizar, deduplicar y crear el trabajo (202). */
export async function solicitarAnalisis(
  dep: DependenciasNegocios,
  usuarioId: string,
  urlBruta: string,
): Promise<ResultadoSolicitud> {
  const depurada = validarYNormalizarUrl(urlBruta);
  if (!depurada.ok) return { tipo: 'url-invalida', detalle: depurada.error.detalle };
  const hash = crearHashSha256(depurada.valor.normalizada);
  const desde = new Date(dep.reloj.ahora().getTime() - VENTANA_DEDUPLICACION_MS);
  // La reutilización es por usuario en este hito: el perfil pertenece a quien
  // pidió el análisis. La caché global de análisis llega con el descargador real.
  const { rows: recientes } = await dep.baseDatos.query<{ id: string; estado: EstadoTrabajo }>(
    `SELECT id, estado FROM business.analisis_trabajos
     WHERE usuario_id = $1 AND hash_url = $2 AND created_at >= $3
     ORDER BY created_at DESC LIMIT 1`,
    [usuarioId, hash, desde],
  );
  const reciente = recientes[0];
  if (reciente) return { tipo: 'reutilizado', id: reciente.id, estado: reciente.estado };
  try {
    const { rows: creados } = await dep.baseDatos.query<{ id: string }>(
      `INSERT INTO business.analisis_trabajos
         (usuario_id, url, url_normalizada, hash_url, estado, created_at)
       VALUES ($1, $2, $3, $4, 'pendiente', $5)
       RETURNING id`,
      [usuarioId, depurada.valor.bruta, depurada.valor.normalizada, hash, dep.reloj.ahora()],
    );
    return { tipo: 'creado', id: creados[0]!.id };
  } catch (error) {
    // RN-12 (índice único parcial): ya hay un trabajo activo para el usuario.
    if (esDuplicado(error)) return { tipo: 'en-curso' };
    throw error;
  }
}

async function obtenerTrabajo(
  dep: DependenciasNegocios,
  usuarioId: string,
  id: string,
): Promise<FilaTrabajo | null> {
  const { rows } = await dep.baseDatos.query<FilaTrabajo>(
    `SELECT * FROM business.analisis_trabajos WHERE id = $1 AND usuario_id = $2`,
    [id, usuarioId],
  );
  const fila = rows[0];
  if (!fila) return null;
  return {
    ...fila,
    paginas: Array.isArray(fila.paginas) ? fila.paginas : [],
    avisos: Array.isArray(fila.avisos) ? fila.avisos : [],
  };
}

/** Consulta de estado; ejecuta el trabajo pendiente en la primera consulta. */
export async function consultarAnalisis(
  dep: DependenciasNegocios,
  usuarioId: string,
  id: string,
): Promise<FilaTrabajo | null> {
  const fila = await obtenerTrabajo(dep, usuarioId, id);
  if (!fila) return null;
  if (fila.estado !== 'pendiente') return fila;
  await ejecutarAnalisis(dep, fila);
  return obtenerTrabajo(dep, usuarioId, id);
}

async function marcarFallido(
  dep: DependenciasNegocios,
  id: string,
  tipo: TipoFalloAnalisis,
  detalle: string,
): Promise<void> {
  await dep.baseDatos.query(
    `UPDATE business.analisis_trabajos
     SET estado = 'fallido', tipo_fallo = $2, detalle_fallo = $3, terminado_at = $4
     WHERE id = $1`,
    [id, tipo, detalle, dep.reloj.ahora()],
  );
}

/** Pasos 3 a 9: robots, descarga con límites, extracción, análisis y guardado. */
export async function ejecutarAnalisis(dep: DependenciasNegocios, fila: FilaTrabajo): Promise<void> {
  const { rows: tomadas } = await dep.baseDatos.query<{ id: string }>(
    `UPDATE business.analisis_trabajos SET estado = 'ejecutando'
     WHERE id = $1 AND estado = 'pendiente' RETURNING id`,
    [fila.id],
  );
  if (tomadas.length === 0) return; // otra consulta ya lo ejecutó
  const inicio = dep.reloj.ahora().getTime();
  try {
    // Paso 3: robots.txt antes de rastrear (RFC 9309 y política BexIA),
    // también para la propia portada (CL-04: prohibido, no se rastrea).
    const url = new URL(fila.url_normalizada);
    const robots = await dep.descargadorWeb.robots(url.hostname);
    const decision = decisionRastreoRobots(robots);
    if (!decision.rastrear) {
      await marcarFallido(dep, fila.id, 'robots-no-accesible', decision.motivo);
      return;
    }
    const cuerpoRobots = robots.tipo === 'cuerpo' ? robots.cuerpo : '';
    if (!permiteRastrear(cuerpoRobots, url.pathname, AGENTE_RASTREADOR)) {
      await marcarFallido(
        dep,
        fila.id,
        'rastreo-prohibido',
        'robots.txt prohíbe el rastreo de la web: no se rastrea y se piden los datos mínimos a mano (CL-04).',
      );
      return;
    }
    // Paso 5: portada con revalidación de cada redirección (máximo 3).
    let descarga = await dep.descargadorWeb.pagina(fila.url_normalizada);
    let saltos = 0;
    while (descarga.html === null && descarga.redirecciones > 0 && saltos < 3) {
      const destino = validarYNormalizarUrl(descarga.urlFinal);
      if (!destino.ok) {
        await marcarFallido(
          dep,
          fila.id,
          'redireccion-bloqueada',
          'La redirección lleva a una dirección interna o no pública: bloqueada por seguridad (SSRF).',
        );
        return;
      }
      descarga = await dep.descargadorWeb.pagina(destino.valor.normalizada);
      saltos++;
    }
    if (
      typeof descarga.estado === 'string' ||
      descarga.html === null ||
      descarga.estado >= 400 ||
      !(descarga.tipoContenido ?? '').includes('html')
    ) {
      await marcarFallido(
        dep,
        fila.id,
        'web-no-disponible',
        'La web no responde o no devolvió una página HTML analizable.',
      );
      return;
    }
    // Pasos 4 y 6: extraer la portada y descubrir páginas del menú.
    const datosPortada = extraerDeHtml(descarga.html, fila.url_normalizada);
    const candidatas = descubrirPaginas(datosPortada.enlaces, fila.url_normalizada);
    const paginas: { url: string; datos: ReturnType<typeof extraerDeHtml> }[] = [
      { url: fila.url_normalizada, datos: datosPortada },
    ];
    for (const destinoUrl of candidatas) {
      if (paginas.length >= LIMITE_PAGINAS) break;
      const ruta = new URL(destinoUrl).pathname;
      if (!permiteRastrear(cuerpoRobots, ruta, AGENTE_RASTREADOR)) continue;
      const pagina = await dep.descargadorWeb.pagina(destinoUrl);
      // Página secundaria caída: se salta, no rompe el análisis.
      if (typeof pagina.estado === 'string' || pagina.html === null || pagina.estado >= 400) {
        continue;
      }
      paginas.push({ url: destinoUrl, datos: extraerDeHtml(pagina.html, destinoUrl) });
    }
    // Paso 8: análisis con el adaptador simulado (sin llamada a IA).
    const perfil = await dep.analizadorWeb.analizar(paginas);
    // CL-01: marcaje fallido a los 30 s, con reintento manual.
    const duracionMs = dep.reloj.ahora().getTime() - inicio;
    if (duracionMs > TIEMPO_LIMITE_MS) {
      await marcarFallido(
        dep,
        fila.id,
        'tiempo-agotado',
        'El análisis superó los 30 segundos: se marca como fallido y puedes reintentarlo.',
      );
      return;
    }
    // Paso 9: guardar el perfil con las páginas leídas.
    const avisos: string[] = [];
    if (!perfil.hayVersionEspanola) avisos.push('idioma-no-espanol');
    if (perfil.servicios.length === 0 && perfil.sector === null) {
      avisos.push('contenido-insuficiente');
    }
    const perfilId = await insertarPerfilCandidato(dep, fila.usuario_id, perfil);
    await dep.baseDatos.query(
      `UPDATE business.analisis_trabajos
       SET estado = 'completado', perfil_id = $2, paginas = $3::jsonb, avisos = $4::jsonb,
           terminado_at = $5, duracion_ms = $6
       WHERE id = $1`,
      [fila.id, perfilId, JSON.stringify(paginas.map((p) => p.url)), JSON.stringify(avisos), dep.reloj.ahora(), duracionMs],
    );
  } catch {
    // El fallo se materializa en el trabajo con mensaje específico y sin
    // filtrar detalles internos (PT-S1-U08); el reintento es manual.
    await marcarFallido(
      dep,
      fila.id,
      'error-interno',
      'Error inesperado durante el análisis: reinténtalo en unos minutos.',
    );
  }
}

export function vistaTrabajo(fila: FilaTrabajo): VistaTrabajo {
  return {
    id: fila.id,
    url: fila.url,
    estado: fila.estado,
    tipo_fallo: fila.tipo_fallo,
    detalle_fallo: fila.detalle_fallo,
    avisos: fila.avisos,
    paginas_leidas: fila.paginas,
    perfil_id: fila.perfil_id,
    creado_at: fila.created_at,
    terminado_at: fila.terminado_at,
    duracion_ms: fila.duracion_ms,
  };
}
