// PT-S1-I01 (parcial) · registro: 201 con usuario pendiente, cookie de sesión
// restringida, consentimiento esencial con versión y hash, email de
// verificación interceptado y auditoría. R2: 409 sin datos de la cuenta.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  crearAppPrueba,
  extraerCookie,
  tokenDelUltimoEnlace,
  type AppPrueba,
} from './utilidades.js';
import { SHA256_ESENCIAL_V0, VERSION_TEXTOS_V0 } from '../../src/modulos/identidad/textos-v0.js';

let prueba: AppPrueba;
const EMAIL = 'maria@registro.prueba.test';

beforeAll(() => {
  prueba = crearAppPrueba();
});

afterAll(async () => {
  await prueba.app.close();
  await prueba.pool.end();
});

describe('POST /api/v1/auth/register', () => {
  it('crea la cuenta pendiente con cookie restringida, consentimiento y email', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: EMAIL, contrasena: 'contrasena-de-prueba-123', nombre: 'María' },
    });
    expect(respuesta.statusCode).toBe(201);
    expect(respuesta.headers['content-type']).toContain('application/json');

    const cookie = extraerCookie(respuesta, 'bexia_sesion');
    expect(cookie).toBeDefined();
    const setCookie = respuesta.headers['set-cookie'];
    const crudas = Array.isArray(setCookie) ? setCookie : [setCookie];
    expect(
      crudas.some(
        (c) => typeof c === 'string' && c.includes('bexia_sesion=') && c.includes('HttpOnly'),
      ),
    ).toBe(true);

    const cuerpo = respuesta.json<{
      usuario: { estado: string; email: string; email_verificado_at: string | null };
      csrf_token: string;
    }>();
    expect(cuerpo.usuario.estado).toBe('pendiente');
    expect(cuerpo.usuario.email).toBe(EMAIL);
    expect(cuerpo.usuario.email_verificado_at).toBeNull();
    expect(cuerpo.csrf_token).toBeDefined();

    // Usuario, evidencia de consentimiento y token solo por hash (I01).
    const usuario = await prueba.pool.query<{ id: string; estado: string; password_hash: string }>(
      'SELECT id, estado, password_hash FROM identity.users WHERE email = $1',
      [EMAIL],
    );
    expect(usuario.rows[0]?.estado).toBe('pendiente');
    expect(usuario.rows[0]?.password_hash).not.toContain('contrasena');

    const consentimiento = await prueba.pool.query<{
      consentimiento: string;
      version_texto: string;
      texto_sha256: string;
      accion: string;
    }>(
      `SELECT consentimiento, version_texto, texto_sha256, accion
       FROM identity.consent_records WHERE user_id = $1`,
      [usuario.rows[0]!.id],
    );
    expect(consentimiento.rows).toHaveLength(1);
    expect(consentimiento.rows[0]).toMatchObject({
      consentimiento: 'esencial_contrato',
      version_texto: VERSION_TEXTOS_V0,
      texto_sha256: SHA256_ESENCIAL_V0,
      accion: 'concedido',
    });

    const token = await prueba.pool.query<{ token_hash: string }>(
      'SELECT token_hash FROM identity.email_verifications WHERE user_id = $1 AND used_at IS NULL',
      [usuario.rows[0]!.id],
    );
    expect(token.rows).toHaveLength(1);
    // El enlace del email interceptado lleva el token en claro, no el hash.
    expect(tokenDelUltimoEnlace(prueba.enviador)).not.toBe(token.rows[0]!.token_hash);

    const auditoria = await prueba.pool.query<{ accion: string }>(
      `SELECT accion FROM audit.audit_logs WHERE actor_id = $1 AND accion = 'auth.registro'`,
      [usuario.rows[0]!.id],
    );
    expect(auditoria.rows).toHaveLength(1);
  });

  it('R2 · responde 409 en duplicado sin datos de la cuenta existente', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: EMAIL, contrasena: 'otra-contrasena-12345' },
    });
    expect(respuesta.statusCode).toBe(409);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const problema = respuesta.json<{ detail: string; campos?: unknown[] }>();
    expect(problema.detail).not.toContain(EMAIL);
    expect(problema).not.toHaveProperty('usuario');
  });

  it('PT-S1-CL02 · las variantes del email resuelven a la misma cuenta (R1)', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: `  ${EMAIL.toUpperCase()} `, contrasena: 'otra-contrasena-12345' },
    });
    expect(respuesta.statusCode).toBe(409);
  });

  it('PT-S1-U03 · rechaza la contraseña corta con la política explicada', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'corta@registro.prueba.test', contrasena: 'corta-11' },
    });
    expect(respuesta.statusCode).toBe(400);
    const problema = respuesta.json<{
      campos?: Array<{ campo: string; mensaje: string }>;
    }>();
    expect(problema.campos?.[0]?.campo).toBe('contrasena');
    expect(problema.campos?.[0]?.mensaje).toContain('12');
  });

  it('PT-S1-U03 · rechaza la contraseña comprometida con la política explicada', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'comprometida@registro.prueba.test', contrasena: 'qwerty123456' },
    });
    expect(respuesta.statusCode).toBe(400);
    const problema = respuesta.json<{
      campos?: Array<{ campo: string; mensaje: string }>;
    }>();
    expect(problema.campos?.[0]?.mensaje).toContain('filtraciones');
  });

  it('U08 · rechaza el email mal formado con error por campo', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'no-es-un-email', contrasena: 'contrasena-de-prueba-123' },
    });
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const problema = respuesta.json<{
      campos?: Array<{ campo: string; mensaje: string }>;
    }>();
    expect(problema.campos?.[0]?.campo).toBe('email');
  });
});
