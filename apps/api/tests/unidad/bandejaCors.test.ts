// Bandeja del email simulado (solo fuera de producción) y CORS con
// credenciales para los orígenes web autorizados. Sin E/S de base de datos.
import { EnviadorEmailsSimulado } from '@bexia/adaptadores';
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/index.js';
import { baseDatosFalsa } from './utilidades.js';

const enviador = new EnviadorEmailsSimulado();

const app = crearApp({
  entorno: 'desarrollo',
  version: '0.1.0-prueba',
  urlApp: 'http://bexia.test',
  baseDatos: baseDatosFalsa('sana'),
  enviadorEmails: enviador,
  origenesWeb: ['http://localhost:3001'],
});

const appProduccion = crearApp({
  entorno: 'produccion',
  version: '0.1.0-prueba',
  urlApp: 'http://bexia.test',
  baseDatos: baseDatosFalsa('sana'),
  enviadorEmails: enviador,
});

afterAll(async () => {
  await app.close();
  await appProduccion.close();
});

describe('GET /api/v1/dev/bandeja', () => {
  it('devuelve el último email interceptado para ese email', async () => {
    await enviador.enviar(
      'alguien@prueba.test',
      'Verifica tu cuenta de BexIA',
      'Abre este enlace: http://bexia.test/verificar?token=el-token\nCaduca en 24 horas.',
    );
    const respuesta = await app.inject({
      method: 'GET',
      url: '/api/v1/dev/bandeja?email=alguien@prueba.test',
    });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = respuesta.json<{
      asunto: string;
      enlaces: string[];
    }>();
    expect(cuerpo.asunto).toContain('Verifica');
    expect(cuerpo.enlaces[0]).toContain('token=el-token');
  });

  it('normaliza el email consultado y responde 404 sin email interceptado', async () => {
    const conVariante = await app.inject({
      method: 'GET',
      url: '/api/v1/dev/bandeja?email=%20Alguien%40Prueba.Test%20',
    });
    expect(conVariante.statusCode).toBe(200);
    const sinEmail = await app.inject({
      method: 'GET',
      url: '/api/v1/dev/bandeja?email=desconocido@prueba.test',
    });
    expect(sinEmail.statusCode).toBe(404);
    const sinParametro = await app.inject({
      method: 'GET',
      url: '/api/v1/dev/bandeja',
    });
    expect(sinParametro.statusCode).toBe(400);
  });

  it('en producción la ruta no existe (404 de ruta)', async () => {
    const respuesta = await appProduccion.inject({
      method: 'GET',
      url: '/api/v1/dev/bandeja?email=alguien@prueba.test',
    });
    expect(respuesta.statusCode).toBe(404);
  });
});

describe('CORS con credenciales', () => {
  it('autoriza el preflight y la respuesta del origen web', async () => {
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: {
        origin: 'http://localhost:3001',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-csrf-token',
      },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:3001');
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const respuesta = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://localhost:3001' },
    });
    expect(respuesta.headers['access-control-allow-origin']).toBe('http://localhost:3001');
  });

  it('no autoriza orígenes ajenos a la lista', async () => {
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: {
        origin: 'http://malo.test',
        'access-control-request-method': 'POST',
      },
    });
    expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
  });
});
