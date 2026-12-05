// Pruebas unitarias de vida y preparación: /health responde siempre 200,
// /ready identifica el componente caído y /estado expone la verificación
// del entorno local. Sin E/S real: dependencias falsas inyectadas.
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/index.js';
import { baseDatosFalsa, comoJson } from './utilidades.js';

interface CuerpoEstado {
  nombre: string;
  version: string;
  entorno: string;
  ahoraUtc: string;
}

interface CuerpoNoListo {
  caido: string;
}

const app = crearApp({
  entorno: 'prueba',
  version: '0.1.0-prueba',
  urlApp: 'http://bexia.test',
  baseDatos: baseDatosFalsa('sana'),
});

afterAll(() => app.close());

describe('GET /health', () => {
  it('responde 200 con la vida del proceso aunque todo lo demás caiga', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/health' });
    expect(respuesta.statusCode).toBe(200);
    expect(comoJson<{ estado: string }>(respuesta)).toEqual({ estado: 'ok' });
  });
});

describe('GET /ready', () => {
  it('responde 200 cuando la base de datos responde', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/ready' });
    expect(respuesta.statusCode).toBe(200);
    expect(comoJson<{ estado: string }>(respuesta)).toEqual({ estado: 'listo' });
  });

  it('responde 503 con el componente caído identificado', async () => {
    const appCaida = crearApp({
      entorno: 'prueba',
      version: '0.1.0-prueba',
      urlApp: 'http://bexia.test',
      baseDatos: baseDatosFalsa('caida'),
    });
    const respuesta = await appCaida.inject({ method: 'GET', url: '/ready' });
    expect(respuesta.statusCode).toBe(503);
    expect(comoJson<CuerpoNoListo>(respuesta).caido).toBe('base_datos');
    await appCaida.close();
  });
});

describe('GET /estado', () => {
  it('expone nombre, versión, entorno y hora UTC', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/estado' });
    expect(respuesta.statusCode).toBe(200);
    const cuerpo = comoJson<CuerpoEstado>(respuesta);
    expect(cuerpo).toMatchObject({
      nombre: 'BexIA API',
      version: '0.1.0-prueba',
      entorno: 'prueba',
    });
    expect(cuerpo.ahoraUtc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });
});

describe('rutas desconocidas (PT-S1-U08)', () => {
  it('responden 404 en problem+json en español, no el 404 por defecto', async () => {
    const respuesta = await app.inject({ method: 'GET', url: '/api/v1/no-existe' });
    expect(respuesta.statusCode).toBe(404);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const cuerpo = comoJson<{ title: string; detail: string }>(respuesta);
    expect(cuerpo.title).toBe('Dirección no encontrada');
    expect(cuerpo.detail).toContain('no existe');
  });
});
