// PT-S1-U06 · uniformidad de la recuperación (202 idéntico exista o no el
// email). PT-S1-I03 · token de 60 minutos que revoca sesiones al usarse.
// R3 · máximo tres tokens vivos; R4 · consumo atómico (410 usado o caducado).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  crearAppPrueba,
  extraerCookie,
  registrarYVerificar,
  iniciarSesion,
  tokenDelUltimoEnlace,
  type AppPrueba,
} from './utilidades.js';

let prueba: AppPrueba;

beforeAll(() => {
  prueba = crearAppPrueba();
});

afterAll(async () => {
  await prueba.app.close();
  await prueba.pool.end();
});

const CONTRASENA = 'contrasena-de-prueba-123';
const NUEVA_CONTRASENA = 'nueva-contrasena-456';

async function pedirRecuperacion(email: string): Promise<unknown> {
  const respuesta = await prueba.app.inject({
    method: 'POST',
    url: '/api/v1/auth/password/forgot',
    payload: { email },
  });
  expect(respuesta.statusCode).toBe(202);
  return respuesta.json();
}

describe('POST /api/v1/auth/password/forgot', () => {
  it('PT-S1-U06 · responde 202 con el mismo cuerpo exista o no el email', async () => {
    await registrarYVerificar(prueba.app, prueba.enviador, 'existe@recuperacion.prueba.test');
    const conCuenta = await pedirRecuperacion('existe@recuperacion.prueba.test');
    // Solo la cuenta real recibió email con enlace de restablecimiento.
    const enviadosAntes = prueba.enviador.enviadosSoloLectura().length;
    const sinCuenta = await pedirRecuperacion('no-existe@recuperacion.prueba.test');
    expect(sinCuenta).toEqual(conCuenta);
    expect(prueba.enviador.enviadosSoloLectura().length).toBe(enviadosAntes);
  });

  it('rechaza el formato de email inválido con 400', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/forgot',
      payload: { email: 'no-es-un-email' },
    });
    expect(respuesta.statusCode).toBe(400);
    const problema = respuesta.json<{ campos?: Array<{ campo: string }> }>();
    expect(problema.campos?.[0]?.campo).toBe('email');
  });
});

describe('POST /api/v1/auth/password/reset', () => {
  it('PT-S1-I03 · fija la contraseña, revoca todas las sesiones e inicia una nueva', async () => {
    const email = 'feliz@recuperacion.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const sesionVieja = await iniciarSesion(prueba.app, email, CONTRASENA);

    await pedirRecuperacion(email);
    const token = tokenDelUltimoEnlace(prueba.enviador);

    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, contrasena: NUEVA_CONTRASENA },
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{ csrf_token: string }>();
    const sesionNueva = extraerCookie(respuesta, 'bexia_sesion');
    expect(sesionNueva).toBeDefined();
    expect(cuerpo.csrf_token).toBeDefined();

    // La sesión anterior fue revocada; la nueva funciona (R6).
    const conLaVieja = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${sesionVieja.sesion}` },
    });
    expect(conLaVieja.statusCode).toBe(401);
    const conLaNueva = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${sesionNueva}` },
    });
    expect(conLaNueva.statusCode).toBe(200);

    // La contraseña nueva sirve; la vieja ya no.
    const conNueva = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: NUEVA_CONTRASENA },
    });
    expect(conNueva.statusCode).toBe(200);
    const conVieja = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: CONTRASENA },
    });
    expect(conVieja.statusCode).toBe(401);

    // Email de aviso del cambio.
    const aviso = prueba.enviador.enviadosSoloLectura().at(-1);
    expect(aviso?.asunto).toContain('fue cambiada');
  });

  it('R4 · el token usado ya no vale (410) y el desconocido responde 404', async () => {
    const email = 'reuso@recuperacion.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    await pedirRecuperacion(email);
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const primera = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, contrasena: NUEVA_CONTRASENA },
    });
    expect(primera.statusCode).toBe(200);
    const segunda = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, contrasena: 'tercera-contrasena-789' },
    });
    expect(segunda.statusCode).toBe(410);
    const desconocido = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token: 'token-que-no-existe', contrasena: NUEVA_CONTRASENA },
    });
    expect(desconocido.statusCode).toBe(404);
  });

  it('R3 · el token caduca a los 60 minutos (410)', async () => {
    const email = 'caducado@recuperacion.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    await pedirRecuperacion(email);
    const token = tokenDelUltimoEnlace(prueba.enviador);
    prueba.reloj.avanzarMinutos(61);
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, contrasena: NUEVA_CONTRASENA },
    });
    expect(respuesta.statusCode).toBe(410);
  });

  it('rechaza la política de contraseña nueva con 400', async () => {
    const email = 'politica@recuperacion.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    await pedirRecuperacion(email);
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, contrasena: 'corta-11' },
    });
    expect(respuesta.statusCode).toBe(400);
    const problema = respuesta.json<{ campos?: Array<{ campo: string }> }>();
    expect(problema.campos?.[0]?.campo).toBe('contrasena');
  });

  it('R3 · mantiene como máximo tres tokens vivos por usuario', async () => {
    const email = 'vivos@recuperacion.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    await pedirRecuperacion(email);
    const token1 = tokenDelUltimoEnlace(prueba.enviador);
    await pedirRecuperacion(email);
    await pedirRecuperacion(email);
    await pedirRecuperacion(email);
    const token4 = tokenDelUltimoEnlace(prueba.enviador);

    const vivos = await prueba.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM identity.password_resets
       WHERE user_id = (SELECT id FROM identity.users WHERE email = $1)
         AND used_at IS NULL AND expires_at > $2`,
      [email, prueba.reloj.ahora()],
    );
    expect(Number(vivos.rows[0]?.total)).toBe(3);

    // El más antiguo fue invalidado (410); el más reciente funciona.
    const conElPrimero = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token: token1, contrasena: NUEVA_CONTRASENA },
    });
    expect(conElPrimero.statusCode).toBe(410);
    const conElUltimo = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token: token4, contrasena: 'funciona-la-ultima-999' },
    });
    expect(conElUltimo.statusCode).toBe(200);
  });
});
