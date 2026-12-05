// PT-S1-U05 · verificación de un solo uso (24 h) y reenvío que invalida los
// tokens vivos. PT-S1-U09 · dos usos concurrentes producen exactamente un
// 200 y un 410 (consumo atómico, regla R4).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cabecerasAutenticadas,
  crearAppPrueba,
  registrarUsuario,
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

describe('POST /api/v1/auth/verify', () => {
  it('verifica la cuenta y el usuario pasa a activo', async () => {
    const registro = await registrarUsuario(prueba.app, {
      email: 'feliz@verificacion.prueba.test',
    });
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token },
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{ usuario: { estado: string } }>();
    expect(cuerpo.usuario.estado).toBe('activo');

    const enBase = await prueba.pool.query<{ estado: string; email_verificado_at: Date }>(
      'SELECT estado, email_verificado_at FROM identity.users WHERE id = $1',
      [registro.usuario.id],
    );
    expect(enBase.rows[0]?.estado).toBe('activo');
    expect(enBase.rows[0]?.email_verificado_at).not.toBeNull();
  });

  it('PT-S1-U05 · el token es de un solo uso: la reutilización responde 410', async () => {
    await registrarUsuario(prueba.app, { email: 'reuso@verificacion.prueba.test' });
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const primera = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token },
    });
    expect(primera.statusCode).toBe(200);
    const segunda = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token },
    });
    expect(segunda.statusCode).toBe(410);
    expect(segunda.headers['content-type']).toContain('application/problem+json');
  });

  it('PT-S1-U05 · el token caducado a las 24 horas responde 410', async () => {
    await registrarUsuario(prueba.app, { email: 'caducado@verificacion.prueba.test' });
    const token = tokenDelUltimoEnlace(prueba.enviador);
    prueba.reloj.avanzarDias(2);
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token },
    });
    expect(respuesta.statusCode).toBe(410);
  });

  it('el token desconocido responde 404 (R4)', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token: 'token-que-no-existe-en-base' },
    });
    expect(respuesta.statusCode).toBe(404);
  });

  it('PT-S1-U09 · dos usos concurrentes del token producen un 200 y un 410', async () => {
    await registrarUsuario(prueba.app, { email: 'concurrente@verificacion.prueba.test' });
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const [una, otra] = await Promise.all([
      prueba.app.inject({ method: 'POST', url: '/api/v1/auth/verify', payload: { token } }),
      prueba.app.inject({ method: 'POST', url: '/api/v1/auth/verify', payload: { token } }),
    ]);
    const codigos = [una.statusCode, otra.statusCode].sort();
    expect(codigos).toEqual([200, 410]);
  });
});

describe('POST /api/v1/auth/verify/resend (R5)', () => {
  it('invalida los tokens vivos y crea uno nuevo que funciona', async () => {
    const sesion = await registrarUsuario(prueba.app, {
      email: 'reenvio@verificacion.prueba.test',
    });
    const tokenViejo = tokenDelUltimoEnlace(prueba.enviador);
    const reenvio = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify/resend',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(reenvio.statusCode).toBe(202);
    const tokenNuevo = tokenDelUltimoEnlace(prueba.enviador);
    expect(tokenNuevo).not.toBe(tokenViejo);

    const verificar = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token: tokenNuevo },
    });
    expect(verificar.statusCode).toBe(200);
    // El token anterior del mismo usuario fue invalidado por el reenvío (R5).
    const conElViejo = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token: tokenViejo },
    });
    expect(conElViejo.statusCode).toBe(410);
  });

  it('responde 429 con Retry-After al pedir el reenvío dos veces seguidas', async () => {
    const sesion = await registrarUsuario(prueba.app, {
      email: 'reenvio-lento@verificacion.prueba.test',
    });
    const primera = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify/resend',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(primera.statusCode).toBe(202);
    const segunda = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify/resend',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(segunda.statusCode).toBe(429);
    expect(segunda.headers['retry-after']).toBeDefined();
  });

  it('exige sesión (401) y CSRF válido (403)', async () => {
    const sinSesion = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify/resend',
    });
    expect(sinSesion.statusCode).toBe(401);
    const sesion = await registrarUsuario(prueba.app, {
      email: 'csrf-reenvio@verificacion.prueba.test',
    });
    const sinCsrf = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify/resend',
      headers: { cookie: `bexia_sesion=${sesion.sesion}` },
    });
    expect(sinCsrf.statusCode).toBe(403);
  });
});
