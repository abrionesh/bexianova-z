// Prueba de integración con PostgreSQL real: la API arranca, /ready responde
// 200, /estado informa y las siete tablas del anexo C.1 existen tras las
// migraciones (identidad y auditoría, ADR-011).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { crearApp } from '../../src/index.js';
import { BaseDatosPg } from '../../src/modulos/compartido/baseDatos.js';
import { URL_BASE_DATOS_PRUEBAS } from './constantes.js';

const pool = new Pool({ connectionString: URL_BASE_DATOS_PRUEBAS });
const app = crearApp({
  entorno: 'prueba',
  version: '0.1.0-prueba',
  urlApp: 'http://bexia.test',
  baseDatos: new BaseDatosPg(pool),
});

beforeAll(() => app.ready());
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('arranque con base de datos real', () => {
  it('/ready responde 200 con la base de datos migrada', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/ready' });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toEqual({ estado: 'listo' });
  });

  it('/estado expone la verificación del entorno', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/estado' });
    expect(respuesta.statusCode).toBe(200);
    expect(respuesta.json()).toMatchObject({ nombre: 'BexIA API', entorno: 'prueba' });
  });

  it('las migraciones crean las siete tablas del anexo C.1', async () => {
    const tablasEsperadas = [
      ['identity', 'users'],
      ['identity', 'sessions'],
      ['identity', 'password_resets'],
      ['identity', 'email_verifications'],
      ['identity', 'consent_records'],
      ['audit', 'audit_logs'],
      ['audit', 'rate_limits'],
    ];
    const { rows } = await pool.query<{ esquema: string; tabla: string }>(
      `SELECT table_schema AS esquema, table_name AS tabla
       FROM information_schema.tables
       WHERE table_schema IN ('identity', 'audit')
         AND table_type = 'BASE TABLE'`,
    );
    const presentes = new Set(rows.map((r) => `${r.esquema}.${r.tabla}`));
    for (const [esquema, tabla] of tablasEsperadas) {
      expect(presentes.has(`${esquema}.${tabla}`), `falta ${esquema}.${tabla}`).toBe(true);
    }
    expect(presentes.size).toBe(7);
  });

  it('el catálogo de errores también responde en integración (PT-S1-U08)', async () => {
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/v1/eco',
      payload: { nombre: '' },
    });
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
  });
});
