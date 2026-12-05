// PT-S1-U08 · catálogo de errores: todo error de validación es problem+json
// en español con campo y acción de reintento, sobre el endpoint de ejemplo
// del patrón de validación en el borde (T-S1-008).
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../../src/index.js';
import { baseDatosFalsa, comoJson } from './utilidades.js';

interface Problema {
  title: string;
  status: number;
  campos?: Array<{ campo: string; mensaje: string }>;
  reintento?: string;
}

const app = crearApp({
  entorno: 'prueba',
  version: '0.1.0-prueba',
  urlApp: 'http://bexia.test',
  baseDatos: baseDatosFalsa('sana'),
});

afterAll(() => app.close());

describe('POST /api/v1/eco (patrón de validación en el borde)', () => {
  it('acepta una entrada válida', async () => {
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/v1/eco',
      payload: { nombre: 'María' },
    });
    expect(respuesta.statusCode).toBe(200);
    expect(comoJson<{ saludo: string }>(respuesta)).toEqual({ saludo: 'Hola, María.' });
  });

  it('rechaza una entrada inválida con problem+json, campo y reintento (PT-S1-U08)', async () => {
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/v1/eco',
      payload: { nombre: 'M' },
    });
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const cuerpo = comoJson<Problema>(respuesta);
    expect(cuerpo.title).toBe('La petición no es válida');
    expect(cuerpo.status).toBe(400);
    expect(cuerpo.campos).toEqual([
      { campo: 'nombre', mensaje: 'El nombre necesita al menos 2 caracteres.' },
    ]);
    expect(cuerpo.reintento).toContain('Revisa los campos');
  });

  it('rechaza tipos inesperados con el mismo formato por campo', async () => {
    const respuesta = await app.inject({
      method: 'POST',
      url: '/api/v1/eco',
      payload: { nombre: 42 },
    });
    expect(respuesta.statusCode).toBe(400);
    const cuerpo = comoJson<Problema>(respuesta);
    expect(cuerpo.campos?.[0]?.campo).toBe('nombre');
  });
});
