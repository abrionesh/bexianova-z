// Utilidades de prueba de la API: lectura tipada del cuerpo JSON de las
// respuestas inject (fastify devuelve any; aquí se normaliza a un tipo) y
// base de datos falsa para las pruebas unitarias sin E/S.
import type { PuertoBaseDatos } from '@bexia/compartido';

export function comoJson<T>(respuesta: { json(): unknown }): T {
  return respuesta.json() as T;
}

/** Puerto de base de datos falso: solo /ready lo usa en las pruebas unitarias. */
export function baseDatosFalsa(estado: 'sana' | 'caida'): PuertoBaseDatos {
  return {
    ping:
      estado === 'sana'
        ? () => Promise.resolve()
        : () => Promise.reject(new Error('conexión rechazada')),
    query: () => Promise.resolve({ rows: [] }),
    connect: () => Promise.reject(new Error('sin base de datos en pruebas unitarias')),
  };
}
