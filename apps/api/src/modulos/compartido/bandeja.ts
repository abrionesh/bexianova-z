// Bandeja del email simulado: permite al recorrido E2E y al arranque local
// recuperar el enlace interceptado sin proveedor real (ADR-012, PD-04 en el
// Sprint 3). Solo se registra fuera de producción y solo con el adaptador
// simulado; con un proveedor real responde 503 sin filtrar nada.
import type { FastifyInstance } from 'fastify';
import { EnviadorEmailsSimulado } from '@bexia/adaptadores';
import type { PuertoEnviadorEmails } from '@bexia/compartido';
import { enviarProblema, problemaCampos, problemaOperacion } from './problemas.js';

const PATRON_ENLACES = /https?:\/\/\S+/g;

export function registrarRutasBandeja(app: FastifyInstance, enviador: PuertoEnviadorEmails): void {
  app.get('/api/v1/dev/bandeja', async (peticion, respuesta) => {
    if (!(enviador instanceof EnviadorEmailsSimulado)) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          503,
          'Bandeja no disponible',
          'El proveedor de email configurado no expone bandeja de pruebas.',
          peticion.url,
        ),
      );
    }
    const consulta = peticion.query as { email?: string };
    const email = (consulta.email ?? '').trim().toLowerCase();
    if (!email) {
      return enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'email', mensaje: 'El email es obligatorio.' }], peticion.url),
      );
    }
    const ultimo = enviador
      .enviadosSoloLectura()
      .filter((e) => e.para.toLowerCase() === email)
      .at(-1);
    if (!ultimo) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          404,
          'Sin email',
          'No hay email interceptado para esa dirección.',
          peticion.url,
        ),
      );
    }
    const enlaces = ultimo.cuerpo.match(PATRON_ENLACES) ?? [];
    return respuesta.code(200).send({
      para: ultimo.para,
      asunto: ultimo.asunto,
      cuerpo: ultimo.cuerpo,
      enlaces,
    });
  });
}
