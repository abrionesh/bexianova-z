'use client';

// Cliente HTTP hacia la API: cookies con credenciales, problem+json en
// español y CSRF de doble envío (cookie legible bexia_csrf + cabecera).

export const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface Problema {
  title?: string;
  status?: number;
  detail?: string;
  campos?: Array<{ campo: string; mensaje: string }>;
  reintento?: string;
}

export interface RespuestaApi<T = unknown> {
  estado: number;
  cuerpo: T | Problema;
}

/** Estrechamiento del problema RFC 7807 devuelto por la API. */
export function esProblema(valor: unknown): valor is Problema {
  return typeof valor === 'object' && valor !== null && 'detail' in valor;
}

export async function pedir<T = unknown>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown; csrf?: string | null } = {},
): Promise<RespuestaApi<T>> {
  const cabeceras: Record<string, string> = {};
  if (opciones.cuerpo !== undefined) cabeceras['content-type'] = 'application/json';
  if (opciones.csrf) cabeceras['x-csrf-token'] = opciones.csrf;
  const respuesta = await fetch(`${BASE}${ruta}`, {
    method: opciones.metodo ?? 'GET',
    headers: cabeceras,
    credentials: 'include',
    body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
  });
  const texto = await respuesta.text();
  let cuerpo: T | Problema;
  if (texto.length > 0) {
    try {
      cuerpo = JSON.parse(texto) as T | Problema;
    } catch {
      // El cuerpo no era JSON: se devuelve como texto plano.
      cuerpo = texto as unknown as T | Problema;
    }
  } else {
    cuerpo = '' as unknown as T | Problema;
  }
  return { estado: respuesta.status, cuerpo };
}

/** Token CSRF legible en la cookie compartida con la API (doble envío). */
export function csrfDesdeCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const encontrada = document.cookie.match(/(?:^|;\s*)bexia_csrf=([^;]+)/);
  return encontrada?.[1] ?? null;
}

/** Mensaje humano del problema: detalle general o el del campo indicado. */
export function mensajeDe(respuesta: RespuestaApi, campo?: string): string {
  if (!esProblema(respuesta.cuerpo)) return 'Ha ocurrido un error inesperado.';
  if (campo) {
    const porCampo = respuesta.cuerpo.campos?.find((c) => c.campo === campo);
    if (porCampo) return porCampo.mensaje;
  }
  return respuesta.cuerpo.detail ?? respuesta.cuerpo.title ?? 'Ha ocurrido un error inesperado.';
}

export interface UsuarioApi {
  id: string;
  email: string;
  estado: string;
  rol: string;
  nombre: string | null;
  locale: string;
  email_verificado_at: string | null;
}

export interface SesionApi {
  id: string;
  creadaAt: string;
  ultimaVistaAt: string;
  expiraAt: string;
  ip: string | null;
  agente: string | null;
  estado: string;
  actual: boolean;
}

export interface ConsentimientoApi {
  consentimiento: string;
  concedido: boolean;
  evidencia: {
    version_texto: string;
    texto_sha256: string;
    registrado_at: string;
  } | null;
}
