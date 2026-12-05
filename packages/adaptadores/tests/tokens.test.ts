// Generador de tokens (ADR-012, R3): valor en claro de 32 bytes, hash
// SHA-256 verificable y unicidad entre llamadas.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GeneradorTokensCrypto } from '../src/index.js';

describe('GeneradorTokensCrypto', () => {
  it('devuelve el hash SHA-256 del valor en claro', async () => {
    const generador = new GeneradorTokensCrypto();
    const { claro, hash } = await generador.generar();
    expect(hash).toBe(createHash('sha256').update(claro).digest('hex'));
    expect(claro).not.toContain(hash);
  });

  it('genera valores distintos en cada llamada', async () => {
    const generador = new GeneradorTokensCrypto();
    const primera = await generador.generar();
    const segunda = await generador.generar();
    expect(primera.claro).not.toBe(segunda.claro);
    expect(primera.hash).not.toBe(segunda.hash);
  });
});
