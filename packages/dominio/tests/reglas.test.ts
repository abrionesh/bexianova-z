// PT-S1-U10 · regla pura de dominio RN-01 (aprobación por versión).
import { describe, expect, it } from 'vitest';
import { exigeNuevaAprobacion, puedeProgramarse } from '../src/index.js';

const APROBADA = { hashContenido: 'abc123', hashAprobado: 'abc123' };

describe('exigeNuevaAprobacion (RN-01)', () => {
  it('no exige nada si el contenido coincide con el aprobado', () => {
    expect(exigeNuevaAprobacion(APROBADA)).toBe(false);
  });

  it('exige nueva aprobación al editar (hash distinto)', () => {
    expect(exigeNuevaAprobacion({ hashContenido: 'editado', hashAprobado: 'abc123' })).toBe(true);
  });

  it('exige nueva aprobación al regenerar (hash distinto)', () => {
    expect(exigeNuevaAprobacion({ hashContenido: 'regenerado', hashAprobado: 'abc123' })).toBe(
      true,
    );
  });

  it('exige aprobación si nunca se aprobó', () => {
    expect(exigeNuevaAprobacion({ hashContenido: 'nuevo', hashAprobado: null })).toBe(true);
  });
});

describe('puedeProgramarse (RN-01)', () => {
  it('la programación solo acepta una versión aprobada tal cual', () => {
    expect(puedeProgramarse(APROBADA)).toBe(true);
    expect(puedeProgramarse({ hashContenido: 'editado', hashAprobado: 'abc123' })).toBe(false);
    expect(puedeProgramarse({ hashContenido: 'nuevo', hashAprobado: null })).toBe(false);
  });
});
