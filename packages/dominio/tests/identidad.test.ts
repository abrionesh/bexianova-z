// PT-S1-U03 · política de contraseñas, y regla R1 · normalización de email.
import { describe, expect, it } from 'vitest';
import {
  normalizarEmail,
  validarContrasena,
  validarEmail,
  POLITICA_CONTRASENA,
} from '../src/index.js';

describe('normalizarEmail (regla R1)', () => {
  it('recorta espacios y pliega a minúsculas antes de comparar', () => {
    expect(normalizarEmail('  Maria@Ejemplo.COM ')).toBe('maria@ejemplo.com');
  });

  it('convierte variantes del email en la misma forma normalizada', () => {
    expect(normalizarEmail('MARIA@Ejemplo.com')).toBe(normalizarEmail('maria@ejemplo.com'));
  });
});

describe('validarEmail', () => {
  it('acepta un email bien formado', () => {
    const resultado = validarEmail(' Maria@Ejemplo.com ');
    expect(resultado.ok).toBe(true);
  });

  it('rechaza formas inválidas con error de dominio estable', () => {
    for (const malo of ['sin-arroba', 'a@b', 'a b@c.com', '']) {
      const resultado = validarEmail(malo);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.error.codigo).toBe('email_invalido');
    }
  });
});

describe('validarContrasena (PT-S1-U03)', () => {
  it('rechaza una contraseña de 11 caracteres por longitud', () => {
    const resultado = validarContrasena('a'.repeat(11));
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.error.codigo).toBe('contrasena_invalida');
      expect(resultado.error.message).toContain('12');
    }
  });

  it('acepta 12 y 128 caracteres', () => {
    expect(validarContrasena('a'.repeat(12)).ok).toBe(true);
    expect(validarContrasena('a'.repeat(128)).ok).toBe(true);
  });

  it('rechaza más de 128 caracteres', () => {
    expect(validarContrasena('a'.repeat(129)).ok).toBe(false);
  });

  it('rechaza una contraseña comprometida con la política explicada', () => {
    const resultado = validarContrasena('contrasena-comprometida', ['contrasena-comprometida']);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.error.message).toContain('filtraciones');
      expect(resultado.error.message).toContain(String(POLITICA_CONTRASENA.minima));
    }
  });
});
