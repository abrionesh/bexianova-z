// Endpoints de vida y preparación (anexo C.2): /health es la vida del proceso
// y responde 200 siempre; /ready comprueba las dependencias y devuelve 503
// con el componente caído identificado. /estado es el punto de verificación
// del entorno local (nombre, versión, entorno y hora UTC).
import type { FastifyInstance } from 'fastify';
import type { PuertoSalud } from '@bexia/compartido';

export interface DependenciasEstado {
  baseDatos: PuertoSalud;
  /** Opcional en el Sprint 1; llega con los límites centralizados (R7). */
  redis?: PuertoSalud;
}

export interface OpcionesEstado {
  nombre: string;
  version: string;
  entorno: 'desarrollo' | 'prueba' | 'produccion';
  dependencias: DependenciasEstado;
}

export function registrarRutasEstado(app: FastifyInstance, opciones: OpcionesEstado): void {
  app.get('/estado', () => ({
    nombre: opciones.nombre,
    version: opciones.version,
    entorno: opciones.entorno,
    ahoraUtc: new Date().toISOString(),
  }));

  // Exenta de límites de tasa por definición (anexo C.2).
  app.get('/health', () => ({ estado: 'ok' }));

  app.get('/ready', async (_peticion, respuesta) => {
    const componentes: Array<[string, PuertoSalud]> = [
      ['base_datos', opciones.dependencias.baseDatos],
    ];
    if (opciones.dependencias.redis) componentes.push(['redis', opciones.dependencias.redis]);

    for (const [nombre, componente] of componentes) {
      try {
        await componente.ping();
      } catch {
        return void respuesta
          .code(503)
          .type('application/problem+json')
          .send({
            type: 'https://bexia.test/errors/no-listo',
            title: 'El servicio no está listo',
            status: 503,
            detail: `El componente ${nombre} no responde.`,
            caido: nombre,
          });
      }
    }
    return { estado: 'listo' };
  });
}
