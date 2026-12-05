// GET y PATCH /api/v1/me: perfil con acciones sensibles protegidas por CSRF
// (PT-S1-S04) y por estado de cuenta (R6). El cambio de email exige
// re-verificación. GET /api/v1/me/consents: evidencia con versión y hash.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cabecerasAutenticadas,
  crearAppPrueba,
  registrarYVerificar,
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

describe('GET /api/v1/me', () => {
  it('devuelve el usuario de la sesión', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'consulta@perfil.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      usuario: { email: string; estado: string; email_verificado_at: string | null };
    }>();
    expect(cuerpo.usuario.email).toBe('consulta@perfil.prueba.test');
    expect(cuerpo.usuario.estado).toBe('activo');
    expect(cuerpo.usuario.email_verificado_at).not.toBeNull();
  });

  it('sin sesión responde 401 en problem+json', async () => {
    const respuesta = await prueba.app.inject({ method: 'GET', url: '/api/v1/me' });
    expect(respuesta.statusCode).toBe(401);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
  });
});

describe('PATCH /api/v1/me', () => {
  it('actualiza nombre y locale con sesión y CSRF válidos', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'datos@perfil.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      payload: { nombre: 'María Nueva', locale: 'es-ES' },
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{ usuario: { nombre: string | null } }>();
    expect(cuerpo.usuario.nombre).toBe('María Nueva');
  });

  it('PT-S1-S04 · mutación sin CSRF válido responde 403', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'csrf@perfil.prueba.test',
    );
    const sinCabecera = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${sesion.sesion}` },
      payload: { nombre: 'Sin CSRF' },
    });
    expect(sinCabecera.statusCode).toBe(403);
    const cabeceraErronea = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: { cookie: `bexia_sesion=${sesion.sesion}`, 'x-csrf-token': 'falso-token' },
      payload: { nombre: 'CSRF falso' },
    });
    expect(cabeceraErronea.statusCode).toBe(403);
  });

  it('R6 · la cuenta sin verificar no puede rectificar el perfil (403)', async () => {
    const sesion = await registrarUsuario(prueba.app, { email: 'pendiente@perfil.prueba.test' });
    const respuesta = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      payload: { nombre: 'Pendiente' },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it('el cambio de email exige re-verificación y vuelve a pendiente', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'viejo@perfil.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      payload: { email: 'nuevo@perfil.prueba.test' },
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      usuario: { email: string; estado: string };
      requiere_reverificacion: boolean;
    }>();
    expect(cuerpo.usuario.email).toBe('nuevo@perfil.prueba.test');
    expect(cuerpo.usuario.estado).toBe('pendiente');
    expect(cuerpo.requiere_reverificacion).toBe(true);
    // Email de verificación del nuevo email interceptado y funcional.
    const token = tokenDelUltimoEnlace(prueba.enviador);
    const verificar = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify',
      payload: { token },
    });
    expect(verificar.statusCode).toBe(200);
  });

  it('el email en uso por otra cuenta responde 409', async () => {
    await registrarYVerificar(prueba.app, prueba.enviador, 'ocupado@perfil.prueba.test');
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'libre@perfil.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      payload: { email: 'ocupado@perfil.prueba.test' },
    });
    expect(respuesta.statusCode).toBe(409);
  });
});

describe('GET /api/v1/me/consents', () => {
  it('muestra el esencial concedido con evidencia y los opcionales sin conceder', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'consents@perfil.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me/consents',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      consentimientos: Array<{
        consentimiento: string;
        concedido: boolean;
        evidencia: { version_texto: string; texto_sha256: string } | null;
      }>;
    }>();
    const porNombre = new Map(cuerpo.consentimientos.map((c) => [c.consentimiento, c]));
    expect(porNombre.size).toBe(3);
    const esencial = porNombre.get('esencial_contrato');
    expect(esencial?.concedido).toBe(true);
    expect(esencial?.evidencia?.version_texto).toBe('v0-2026-12');
    expect(esencial?.evidencia?.texto_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(porNombre.get('mejora_tono')?.concedido).toBe(false);
    expect(porNombre.get('emails_no_transaccionales')?.concedido).toBe(false);
  });

  it('sin sesión responde 401', async () => {
    const respuesta = await prueba.app.inject({ method: 'GET', url: '/api/v1/me/consents' });
    expect(respuesta.statusCode).toBe(401);
  });
});
