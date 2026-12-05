// Catálogo único de errores: todo fallo visible por HTTP sale como
// application/problem+json en español de España, con campo y acción de
// reintento (PT-S1-U08, tarea T-S1-044).
import type { FastifyReply } from 'fastify';
import type { ZodError } from 'zod';

export interface ProblemaCampo {
  campo: string;
  mensaje: string;
}

export interface Problema {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  /** Errores por campo cuando la causa es la validación de la entrada. */
  campos?: ProblemaCampo[];
  /** Acción de reintento en español, legible por la propia persona. */
  reintento?: string;
}

const TYPE_BASE = 'https://bexia.test/errors/';

/** Problema de validación 400 a partir de un ZodError del borde. */
export function problemaValidacion(error: ZodError, ruta?: string): Problema {
  return problemaCampos(
    error.issues.map((i) => ({
      campo: i.path.join('.') || 'entrada',
      mensaje: i.message,
    })),
    ruta,
  );
}

/** Problema de dominio con errores por campo; 400 por defecto (422 para tipos). */
export function problemaCampos(campos: ProblemaCampo[], ruta?: string, status = 400): Problema {
  return {
    type: TYPE_BASE + 'validacion',
    title: 'La petición no es válida',
    status,
    detail: 'Corrige los campos marcados y vuelve a enviar la petición.',
    instance: ruta,
    campos,
    reintento: 'Revisa los campos marcados y vuelve a intentarlo.',
  };
}

/** Problema de operación genérico; para 5xx nunca se filtran detalles internos. */
export function problemaOperacion(
  status: number,
  titulo: string,
  detalle: string,
  ruta?: string,
): Problema {
  return {
    type: TYPE_BASE + 'operacion',
    title: titulo,
    status,
    detail: detalle,
    instance: ruta,
    reintento: 'Reinténtalo en unos minutos; si persiste, escribe a soporte.',
  };
}

/** Envía un problema con el tipo de contenido correcto. */
export function enviarProblema(respuesta: FastifyReply, problema: Problema): void {
  void respuesta.code(problema.status).type('application/problem+json').send(problema);
}
