// Endpoints del módulo de negocios: solicitud y consulta del análisis de la
// web (respuesta 202 y estado), perfil editable y su confirmación (BEX-012)
// y camino manual de tres datos (BEX-013, CL-02). Todo error sale como
// problem+json en español (PT-S1-U08) y las mutaciones exigen sesión y CSRF.
// Sin confirmación del perfil no se genera contenido (ADR-004 aplicado aquí
// como puerta previa; la RN-01 de publicación llega con su módulo).
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  enviarProblema,
  problemaCampos,
  problemaOperacion,
  problemaValidacion,
} from '../compartido/problemas.js';
import { exigirCsrf, exigirSesionNegocios, type DependenciasNegocios } from './comunes.js';
import { consultarAnalisis, solicitarAnalisis, vistaTrabajo } from './trabajos.js';
import { confirmarPerfil, crearPerfilManual, editarPerfil, obtenerPerfil, vistaPerfil } from './perfiles.js';

const CuerpoAnalisis = z.object({
  url: z.string().min(1, 'La URL es obligatoria.').max(2048, 'La URL supera los 2048 caracteres.'),
});

const CuerpoPerfilManual = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
  sector: z.string().trim().min(1, 'El sector es obligatorio.').max(80),
  servicios: z
    .array(z.string().trim().min(1, 'Cada servicio no puede quedar vacío.').max(120))
    .min(3, 'Indica al menos tres servicios o productos.'),
  tono: z.string().trim().min(1, 'El tono no puede quedar vacío.').max(60).optional(),
});

const CuerpoEdicion = z.object({
  nombre: z.string().trim().min(1, 'El nombre no puede quedar vacío.').max(120).optional(),
  sector: z.string().trim().min(1, 'El sector no puede quedar vacío.').max(80).optional(),
  servicios: z
    .array(z.string().trim().min(1, 'Cada servicio no puede quedar vacío.').max(120))
    .min(3, 'Indica al menos tres servicios o productos.')
    .optional(),
  tono: z.string().trim().min(1, 'El tono no puede quedar vacío.').max(60).nullable().optional(),
});

const CuerpoConfirmacion = z.object({
  idioma_confirmado: z.boolean().optional(),
});

function idDe(peticion: FastifyRequest): string {
  return (peticion.params as { id?: string }).id ?? '';
}

export function registrarRutasNegocios(app: FastifyInstance, dep: DependenciasNegocios): void {
  app.post('/api/v1/negocios/webs/analisis', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    if (!exigirCsrf(peticion, respuesta, sesion)) return;
    const analisis = CuerpoAnalisis.safeParse(peticion.body);
    if (!analisis.success) {
      enviarProblema(respuesta, problemaValidacion(analisis.error, peticion.url));
      return;
    }
    const resultado = await solicitarAnalisis(dep, sesion.usuario.id, analisis.data.url);
    if (resultado.tipo === 'url-invalida') {
      // 422 antes de conectar (BEX-011, A10): la URL nunca abre un socket.
      enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'url', mensaje: resultado.detalle }], peticion.url, 422),
      );
      return;
    }
    if (resultado.tipo === 'en-curso') {
      enviarProblema(
        respuesta,
        problemaOperacion(
          409,
          'Ya hay un análisis en curso',
          'Espera a que termine el análisis activo de tu web antes de pedir otro.',
          peticion.url,
        ),
      );
      return;
    }
    if (resultado.tipo === 'reutilizado') {
      void respuesta.code(200).send({
        id: resultado.id,
        estado: resultado.estado,
        reutilizado: true,
      });
      return;
    }
    void respuesta.code(202).send({ id: resultado.id, estado: 'pendiente', reutilizado: false });
  });

  app.get('/api/v1/negocios/webs/analisis/:id', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    const trabajo = await consultarAnalisis(dep, sesion.usuario.id, idDe(peticion));
    if (!trabajo) {
      enviarProblema(
        respuesta,
        problemaOperacion(404, 'Análisis no encontrado', 'Ese análisis no existe o no es tuyo.', peticion.url),
      );
      return;
    }
    const perfil = trabajo.perfil_id
      ? await obtenerPerfil(dep, sesion.usuario.id, trabajo.perfil_id)
      : null;
    void respuesta.send({ ...vistaTrabajo(trabajo), perfil: perfil ? vistaPerfil(perfil) : null });
  });

  app.post('/api/v1/negocios/perfiles', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    if (!exigirCsrf(peticion, respuesta, sesion)) return;
    const cuerpo = CuerpoPerfilManual.safeParse(peticion.body);
    if (!cuerpo.success) {
      enviarProblema(respuesta, problemaValidacion(cuerpo.error, peticion.url));
      return;
    }
    const id = await crearPerfilManual(dep, sesion.usuario.id, cuerpo.data);
    const perfil = await obtenerPerfil(dep, sesion.usuario.id, id);
    void respuesta.code(201).send(perfil ? vistaPerfil(perfil) : {});
  });

  app.get('/api/v1/negocios/perfiles/:id', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    const perfil = await obtenerPerfil(dep, sesion.usuario.id, idDe(peticion));
    if (!perfil) {
      enviarProblema(
        respuesta,
        problemaOperacion(404, 'Perfil no encontrado', 'Ese perfil no existe o no es tuyo.', peticion.url),
      );
      return;
    }
    void respuesta.send(vistaPerfil(perfil));
  });

  app.patch('/api/v1/negocios/perfiles/:id', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    if (!exigirCsrf(peticion, respuesta, sesion)) return;
    const cuerpo = CuerpoEdicion.safeParse(peticion.body);
    if (!cuerpo.success) {
      enviarProblema(respuesta, problemaValidacion(cuerpo.error, peticion.url));
      return;
    }
    const perfil = await editarPerfil(dep, sesion.usuario.id, idDe(peticion), cuerpo.data);
    if (!perfil) {
      enviarProblema(
        respuesta,
        problemaOperacion(404, 'Perfil no encontrado', 'Ese perfil no existe o no es tuyo.', peticion.url),
      );
      return;
    }
    void respuesta.send(vistaPerfil(perfil));
  });

  app.post('/api/v1/negocios/perfiles/:id/confirmacion', async (peticion, respuesta) => {
    const sesion = await exigirSesionNegocios(dep, peticion, respuesta);
    if (!sesion) return;
    if (!exigirCsrf(peticion, respuesta, sesion)) return;
    const cuerpo = CuerpoConfirmacion.safeParse(peticion.body ?? {});
    if (!cuerpo.success) {
      enviarProblema(respuesta, problemaValidacion(cuerpo.error, peticion.url));
      return;
    }
    const resultado = await confirmarPerfil(
      dep,
      sesion.usuario.id,
      idDe(peticion),
      cuerpo.data.idioma_confirmado ?? false,
    );
    if (resultado.tipo === 'no-encontrado') {
      enviarProblema(
        respuesta,
        problemaOperacion(404, 'Perfil no encontrado', 'Ese perfil no existe o no es tuyo.', peticion.url),
      );
      return;
    }
    if (resultado.tipo === 'idioma-pendiente') {
      enviarProblema(respuesta, problemaCampos([{ campo: 'idioma', mensaje: resultado.detalle }], peticion.url));
      return;
    }
    void respuesta.send(vistaPerfil(resultado.perfil));
  });
}
