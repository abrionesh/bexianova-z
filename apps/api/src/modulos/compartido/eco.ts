// Patrón de validación en el borde (tarea T-S1-008): este endpoint de ejemplo
// es la referencia viva hasta que los endpoints reales del anexo C.2 lo
// sustituyan. Esquema Zod en la capa HTTP; el dominio confía en sus tipos.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { enviarProblema, problemaValidacion } from './problemas.js';

const CuerpoEco = z.object({
  nombre: z.string().min(2, 'El nombre necesita al menos 2 caracteres.'),
});

export function registrarRutasEco(app: FastifyInstance): void {
  app.post('/api/v1/eco', async (peticion, respuesta) => {
    const entrada = CuerpoEco.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    return { saludo: `Hola, ${entrada.data.nombre}.` };
  });
}
