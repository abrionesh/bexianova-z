// Utilidades de las pruebas de integración: aplicación con reloj falso
// determinista, extracción de cookies y ayudantes de los flujos de identidad.
import type { FastifyInstance } from 'fastify';
import { DescargadorWebFixtures, EnviadorEmailsSimulado, WEBS_PRUEBA } from '@bexia/adaptadores';
import type { PuertoDescargadorWeb } from '@bexia/compartido';
import { Pool } from 'pg';
import { crearApp } from '../../src/index.js';
import { BaseDatosPg } from '../../src/modulos/compartido/baseDatos.js';
import { URL_BASE_DATOS_PRUEBAS } from './constantes.js';
import { RelojFalso } from '../comunes.js';

export { RelojFalso };

export interface AppPrueba {
  app: FastifyInstance;
  enviador: EnviadorEmailsSimulado;
  reloj: RelojFalso;
  pool: Pool;
}

export interface OpcionesAppPrueba {
  /**
   * Descargador del análisis web; por defecto, las webs de prueba con avance
   * del reloj en los retardos simulados (timeout de 30 s determinista).
   */
  descargadorWeb?: PuertoDescargadorWeb;
}

export function crearAppPrueba(reloj: RelojFalso = new RelojFalso(), opciones?: OpcionesAppPrueba): AppPrueba {
  const pool = new Pool({ connectionString: URL_BASE_DATOS_PRUEBAS });
  const enviador = new EnviadorEmailsSimulado();
  const descargadorWeb =
    opciones?.descargadorWeb ?? new DescargadorWebFixtures(WEBS_PRUEBA, (ms) => reloj.avanzarMilisegundos(ms));
  const app = crearApp({
    entorno: 'prueba',
    version: '0.1.0-prueba',
    urlApp: 'http://bexia.test',
    baseDatos: new BaseDatosPg(pool),
    reloj,
    enviadorEmails: enviador,
    descargadorWeb,
  });
  return { app, enviador, reloj, pool };
}

export function extraerCookie(
  respuesta: { headers: Record<string, unknown> },
  nombre: string,
): string | undefined {
  const crudas = respuesta.headers['set-cookie'];
  const lista = Array.isArray(crudas) ? crudas : crudas === undefined ? [] : [crudas];
  for (const cruda of lista) {
    if (typeof cruda === 'string' && cruda.startsWith(`${nombre}=`)) {
      return cruda.split(';')[0]!.split('=').slice(1).join('=');
    }
  }
  return undefined;
}

/** Cabeceras de una sesión autenticada con su CSRF de doble envío. */
export function cabecerasAutenticadas(sesion: string, csrf: string): Record<string, string> {
  return {
    cookie: `bexia_sesion=${sesion}; bexia_csrf=${csrf}`,
    'x-csrf-token': csrf,
  };
}

export interface UsuarioRegistrado {
  id: string;
  email: string;
  estado: string;
  nombre: string | null;
  locale: string;
  email_verificado_at: string | null;
}

export interface SesionPrueba {
  sesion: string;
  csrf: string;
  usuario: UsuarioRegistrado;
}

export async function registrarUsuario(
  app: FastifyInstance,
  datos: { email: string; contrasena?: string; nombre?: string },
): Promise<SesionPrueba> {
  const respuesta = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      email: datos.email,
      contrasena: datos.contrasena ?? 'contrasena-de-prueba-123',
      nombre: datos.nombre ?? 'María',
    },
  });
  if (respuesta.statusCode !== 201) {
    throw new Error(`registro falló (${String(respuesta.statusCode)}): ${respuesta.body}`);
  }
  const cuerpo = respuesta.json<{ usuario: UsuarioRegistrado; csrf_token: string }>();
  const sesion = extraerCookie(respuesta, 'bexia_sesion');
  if (!sesion) throw new Error('el registro no fijó la cookie de sesión');
  return { sesion, csrf: cuerpo.csrf_token, usuario: cuerpo.usuario };
}

/** Token de un solo uso extraído del último enlace interceptado del email. */
export function tokenDelUltimoEnlace(enviador: EnviadorEmailsSimulado): string {
  const enlace = enviador.extraerUltimoEnlace();
  if (!enlace) throw new Error('no hay email interceptado con enlace');
  const token = new URL(enlace).searchParams.get('token');
  if (!token) throw new Error(`el enlace no lleva token: ${enlace}`);
  return token;
}

/** Registra y verifica la cuenta; devuelve una sesión plena. */
export async function registrarYVerificar(
  app: FastifyInstance,
  enviador: EnviadorEmailsSimulado,
  email: string,
): Promise<SesionPrueba> {
  const registro = await registrarUsuario(app, { email });
  const token = tokenDelUltimoEnlace(enviador);
  const respuesta = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify',
    payload: { token },
  });
  if (respuesta.statusCode !== 200) {
    throw new Error(`verificación falló: ${respuesta.body}`);
  }
  return registro;
}

/** Inicio de sesión; devuelve sesión y CSRF listos para usar. */
export async function iniciarSesion(
  app: FastifyInstance,
  email: string,
  contrasena = 'contrasena-de-prueba-123',
): Promise<SesionPrueba> {
  const respuesta = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, contrasena },
  });
  if (respuesta.statusCode !== 200) {
    throw new Error(`login falló (${String(respuesta.statusCode)}): ${respuesta.body}`);
  }
  const cuerpo = respuesta.json<{ usuario: UsuarioRegistrado; csrf_token: string }>();
  const sesion = extraerCookie(respuesta, 'bexia_sesion');
  if (!sesion) throw new Error('el login no fijó la cookie de sesión');
  return { sesion, csrf: cuerpo.csrf_token, usuario: cuerpo.usuario };
}
