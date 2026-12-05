// PT-S1-S03 · bloqueo progresivo del login (aviso, verificación, bloqueo
// temporal persistido en audit.rate_limits) y R2 · 401 genérico idéntico
// exista o no la cuenta. R6 · 403 en cuenta sin verificar.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  crearAppPrueba,
  iniciarSesion,
  registrarYVerificar,
  registrarUsuario,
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

describe('POST /api/v1/auth/login', () => {
  it('autentica con cookie httpOnly y CSRF, y /me responde con esa sesión', async () => {
    const email = 'feliz@login.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: 'contrasena-de-prueba-123' },
    });
    expect(respuesta.statusCode).toBe(200);
    const setCookie = respuesta.headers['set-cookie'];
    const crudas = Array.isArray(setCookie) ? setCookie : [setCookie];
    expect(crudas.some((c) => typeof c === 'string' && c.includes('HttpOnly'))).toBe(true);
    const cuerpo = respuesta.json<{
      usuario: { estado: string; email: string };
      csrf_token: string;
    }>();
    expect(cuerpo.usuario.estado).toBe('activo');
    expect(cuerpo.csrf_token).toBeDefined();
  });

  it('R2 · responde 401 genérico idéntico exista o no la cuenta', async () => {
    const email = 'enumerar@login.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const sinCuenta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'no-existo@login.prueba.test', contrasena: 'cualquiera-12345' },
    });
    const conCuenta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: 'contrasena-equivocada-123' },
    });
    expect(sinCuenta.statusCode).toBe(401);
    expect(conCuenta.statusCode).toBe(401);
    expect(conCuenta.body).toBe(sinCuenta.body);
  });

  it('R6 · la cuenta sin verificar no puede iniciar sesión (403)', async () => {
    const email = 'pendiente@login.prueba.test';
    await registrarUsuario(prueba.app, { email });
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: 'contrasena-de-prueba-123' },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it('R6 · rotación: cada login crea una sesión nueva y ambas figuran en la lista', async () => {
    const email = 'rotacion@login.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const primera = await iniciarSesion(prueba.app, email);
    const segunda = await iniciarSesion(prueba.app, email);
    const lista = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me/sessions',
      headers: { cookie: `bexia_sesion=${segunda.sesion}` },
    });
    expect(lista.statusCode).toBe(200);
    const cuerpo = lista.json<{ sesiones: Array<{ id: string }> }>();
    // La del registro más una por cada login (R6: rotación al autenticar).
    expect(cuerpo.sesiones).toHaveLength(3);
    void primera;
  });

  it('PT-S1-S03 · escala aviso, verificación y bloqueo temporal con 429 y Retry-After', async () => {
    const email = 'bloqueo@login.prueba.test';
    await registrarYVerificar(prueba.app, prueba.enviador, email);
    const fallar = async () =>
      prueba.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email, contrasena: 'contrasena-equivocada-123' },
      });

    // Fallos 1-2: 401 genérico; fallo 3: aviso; fallo 4: verificación.
    const primera = await fallar();
    expect(primera.statusCode).toBe(401);
    const segunda = await fallar();
    expect(segunda.statusCode).toBe(401);
    const tercera = await fallar();
    expect(tercera.statusCode).toBe(401);
    const cuerpoTercera = tercera.json<{ detail: string }>();
    expect(cuerpoTercera.detail).toContain('bloquea temporalmente');
    const cuarta = await fallar();
    expect(cuarta.statusCode).toBe(401);

    const sancionesIntermedias = await prueba.pool.query<{ tipo: string }>(
      `SELECT tipo FROM audit.rate_limits WHERE clave = $1 AND grupo = 'login'`,
      [email],
    );
    const tipos = sancionesIntermedias.rows.map((r) => r.tipo).sort();
    expect(tipos).toEqual(['aviso', 'verificacion']);

    // Quinto fallo: bloqueo temporal con 429 y Retry-After.
    const quinta = await fallar();
    expect(quinta.statusCode).toBe(429);
    expect(quinta.headers['retry-after']).toBeDefined();
    expect(Number(quinta.headers['retry-after'])).toBeGreaterThan(0);

    // Con la contraseña correcta también está bloqueado mientras expire.
    const bloqueado = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, contrasena: 'contrasena-de-prueba-123' },
    });
    expect(bloqueado.statusCode).toBe(429);

    const sanciones = await prueba.pool.query<{ tipo: string }>(
      `SELECT tipo FROM audit.rate_limits WHERE clave = $1 AND grupo = 'login' AND tipo = 'bloqueo_temporal'`,
      [email],
    );
    expect(sanciones.rows).toHaveLength(1);

    const fallosAuditados = await prueba.pool.query<{ accion: string }>(
      `SELECT accion FROM audit.audit_logs WHERE accion = 'auth.login_fallido' AND ip IS NOT NULL`,
    );
    expect(fallosAuditados.rows.length).toBeGreaterThanOrEqual(5);
  });
});
