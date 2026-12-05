// PT-S1-U07 · sesiones: cookie httpOnly, caducidades absoluta (7 días) y de
// inactividad (24 horas). PT-S1-S04 · mutaciones con CSRF. RN-10 · una sesión
// ajena no se revoca. Logout con revocación en base de datos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cabecerasAutenticadas,
  crearAppPrueba,
  registrarYVerificar,
  iniciarSesion,
  type AppPrueba,
  type SesionPrueba,
} from './utilidades.js';

const CONTRASENA = 'contrasena-de-prueba-123';
const EMAIL_PROPIO = 'propia@sesiones.prueba.test';
const EMAIL_AJENO = 'ajena@sesiones.prueba.test';

let prueba: AppPrueba;
let propia: SesionPrueba;
let ajena: SesionPrueba;
let idSesionAjena = '';

beforeAll(async () => {
  prueba = crearAppPrueba();
  await registrarYVerificar(prueba.app, prueba.enviador, EMAIL_PROPIO);
  await registrarYVerificar(prueba.app, prueba.enviador, EMAIL_AJENO);
  propia = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
  ajena = await iniciarSesion(prueba.app, EMAIL_AJENO, CONTRASENA);
  const { rows } = await prueba.pool.query<{ id: string }>(
    `SELECT id FROM identity.sessions WHERE user_id = (
       SELECT id FROM identity.users WHERE email = $1
     ) AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [EMAIL_AJENO],
  );
  idSesionAjena = rows[0]!.id;
});

afterAll(async () => {
  await prueba.app.close();
  await prueba.pool.end();
});

describe('GET /api/v1/me/sessions', () => {
  it('lista las sesiones activas marcando la actual, sin valores de cookie', async () => {
    await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me/sessions',
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      sesiones: Array<{ id: string; estado: string; actual: boolean }>;
    }>();
    expect(cuerpo.sesiones.length).toBeGreaterThanOrEqual(2);
    expect(cuerpo.sesiones.filter((s) => s.actual)).toHaveLength(1);
    // Nunca se exponen hashes ni valores de cookies.
    expect(respuesta.body).not.toContain('token_hash');
    expect(respuesta.body).not.toContain(propia.sesion);
    expect(respuesta.body).not.toContain(ajena.sesion);
  });

  it('la sesión revocada desaparece de la lista: solo figuran las activas', async () => {
    const nueva = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const logout = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: cabecerasAutenticadas(nueva.sesion, nueva.csrf),
    });
    expect(logout.statusCode).toBe(204);

    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me/sessions',
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      sesiones: Array<{ id: string; estado: string }>;
    }>();
    expect(cuerpo.sesiones.every((s) => s.estado === 'activa')).toBe(true);
    // Ninguna sesión revocada de este usuario figura en la lista.
    const ids = await prueba.pool.query<{ id: string }>(
      `SELECT id FROM identity.sessions WHERE user_id = (
         SELECT id FROM identity.users WHERE email = $1
       ) AND revoked_at IS NOT NULL`,
      [EMAIL_PROPIO],
    );
    const revocadas = ids.rows.map((f) => f.id);
    expect(revocadas.length).toBeGreaterThan(0);
    for (const id of revocadas) {
      expect(cuerpo.sesiones.map((s) => s.id)).not.toContain(id);
    }
  });
});

describe('DELETE /api/v1/me/sessions/:id', () => {
  it('PT-S1-S04 · sin CSRF válido responde 403', async () => {
    const respuesta = await prueba.app.inject({
      method: 'DELETE',
      url: `/api/v1/me/sessions/${idSesionAjena}`,
      headers: { cookie: `bexia_sesion=${propia.sesion}` },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it('revoca una sesión propia y esa sesión deja de funcionar', async () => {
    const segunda = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const lista = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me/sessions',
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    const cuerpo = lista.json<{ sesiones: Array<{ id: string; actual: boolean }> }>();
    const objetivo = cuerpo.sesiones.find((s) => !s.actual);
    expect(objetivo).toBeDefined();
    const revocar = await prueba.app.inject({
      method: 'DELETE',
      url: `/api/v1/me/sessions/${objetivo!.id}`,
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    expect(revocar.statusCode).toBe(204);
    const conLaRevocada = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${segunda.sesion}` },
    });
    expect(conLaRevocada.statusCode).toBe(401);
  });

  it('RN-10 · la sesión ajena no se puede revocar (403)', async () => {
    const respuesta = await prueba.app.inject({
      method: 'DELETE',
      url: `/api/v1/me/sessions/${idSesionAjena}`,
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it('la sesión inexistente responde 404', async () => {
    const respuesta = await prueba.app.inject({
      method: 'DELETE',
      url: '/api/v1/me/sessions/00000000-0000-0000-0000-000000000000',
      headers: cabecerasAutenticadas(propia.sesion, propia.csrf),
    });
    expect(respuesta.statusCode).toBe(404);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revoca la sesión en base de datos y la cookie deja de funcionar', async () => {
    const sesion = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const logout = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(logout.statusCode).toBe(204);
    const trasLogout = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${sesion.sesion}` },
    });
    expect(trasLogout.statusCode).toBe(401);
  });

  it('sin sesión responde 401 y sin CSRF responde 403', async () => {
    const sinSesion = await prueba.app.inject({ method: 'POST', url: '/api/v1/auth/logout' });
    expect(sinSesion.statusCode).toBe(401);
    const sesion = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const sinCsrf = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: `bexia_sesion=${sesion.sesion}` },
    });
    expect(sinCsrf.statusCode).toBe(403);
  });
});

describe('PT-S1-U07 · caducidades de sesión', () => {
  it('la sesión vence a las 24 horas de inactividad', async () => {
    const sesion = await iniciarSesion(prueba.app, EMAIL_PROPIO, CONTRASENA);
    const viva = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(viva.statusCode).toBe(200);
    prueba.reloj.avanzarDias(1); // 24 horas exactas: la inactividad vence.
    const expirada = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(expirada.statusCode).toBe(401);
  });

  it('la sesión vence a los 7 días absolutos aunque haya actividad', async () => {
    const email = 'absoluta@sesiones.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const sesion = await iniciarSesion(prueba.app, email, CONTRASENA);
    // Actividad diaria que renueva la inactividad (cada 23 horas) pero no
    // puede superar la caducidad absoluta de 7 días.
    for (let dia = 0; dia < 7; dia += 1) {
      prueba.reloj.avanzarMinutos(23 * 60);
      const renovada = await prueba.app.inject({
        method: 'GET',
        url: '/api/v1/me',
        headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      });
      expect(renovada.statusCode).toBe(200);
    }
    prueba.reloj.avanzarMinutos(23 * 60); // Más allá del séptimo día absoluto.
    const expirada = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(expirada.statusCode).toBe(401);
  });
});
