// Comunes del módulo de negocios: dependencias inyectables y constantes del
// análisis web. Los endpoints viven en rutas-negocios; la lógica del pipeline
// en trabajos.ts y la del perfil editable en perfiles.ts.
import type { FastifyReply, FastifyRequest } from 'fastify';
import type {
  PuertoAnalizadorWeb,
  PuertoBaseDatos,
  PuertoDescargadorWeb,
  PuertoReloj,
} from '@bexia/compartido';
import { enviarProblema, problemaOperacion } from '../compartido/problemas.js';
import { csrfValido, sesionDesdePeticion, type SesionVigente } from '../identidad/sesiones.js';

export interface DependenciasNegocios {
  baseDatos: PuertoBaseDatos;
  reloj: PuertoReloj;
  /** Por defecto, el descargador de fixtures: el real exige autorización de red. */
  descargadorWeb: PuertoDescargadorWeb;
  /** Por defecto, el simulado: sin llamada a IA en la primera demo (BEX-012). */
  analizadorWeb: PuertoAnalizadorWeb;
  entorno: 'desarrollo' | 'prueba' | 'produccion';
}

/** Marcaje fallido a los 30 s (BEX-011, CL-01). */
export const TIEMPO_LIMITE_MS = 30_000;
/** Ventana de deduplicación por hash de URL (CL-14, UNIT-07). */
export const VENTANA_DEDUPLICACION_MS = 24 * 3_600_000;
/** Identificación del rastreador con la política pública (CL-04). */
export const USER_AGENT_RASTREADOR =
  'BexIA-Analizador/0.1 (política de rastreo: https://bexia.test/rastreo)';

/** Sesión válida o 401 en problem+json; null corta el handler. */
export async function exigirSesionNegocios(
  dep: DependenciasNegocios,
  peticion: FastifyRequest,
  respuesta: FastifyReply,
): Promise<SesionVigente | null> {
  const sesion = await sesionDesdePeticion(dep.baseDatos, dep.reloj, peticion);
  if (!sesion) {
    enviarProblema(
      respuesta,
      problemaOperacion(401, 'Sesión no válida', 'Inicia sesión de nuevo para continuar.', peticion.url),
    );
    return null;
  }
  return sesion;
}

/** CSRF de doble envío para toda mutación, igual que identidad. */
export function exigirCsrf(
  peticion: FastifyRequest,
  respuesta: FastifyReply,
  sesion: SesionVigente,
): boolean {
  if (!csrfValido(peticion, sesion)) {
    enviarProblema(
      respuesta,
      problemaOperacion(
        403,
        'Petición sin CSRF válido',
        'Vuelve a enviar la petición desde la aplicación.',
        peticion.url,
      ),
    );
    return false;
  }
  return true;
}
