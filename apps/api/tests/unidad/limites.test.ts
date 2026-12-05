// Ventana deslizante de límites (R7, modo por instancia hasta T-S1-045):
// dentro de la ventana se alcanza el máximo, expira con el reloj y las
// claves son independientes.
import { describe, expect, it } from 'vitest';
import { ContadorDeslizante } from '../../src/modulos/identidad/limites.js';
import { RelojFalso } from '../comunes.js';

describe('ContadorDeslizante', () => {
  it('permite hasta el máximo y luego deniega con reintento en segundos', () => {
    const reloj = new RelojFalso();
    const contador = new ContadorDeslizante(reloj);
    for (let i = 0; i < 3; i += 1) {
      expect(contador.comprobar('clave', 3, 60_000).permitido).toBe(true);
    }
    const cuarto = contador.comprobar('clave', 3, 60_000);
    expect(cuarto.permitido).toBe(false);
    expect(cuarto.reintentoSegundos).toBeGreaterThan(0);
    expect(cuarto.reintentoSegundos).toBeLessThanOrEqual(60);
  });

  it('la ventana caduca y vuelve a permitir', () => {
    const reloj = new RelojFalso();
    const contador = new ContadorDeslizante(reloj);
    expect(contador.comprobar('clave', 1, 60_000).permitido).toBe(true);
    expect(contador.comprobar('clave', 1, 60_000).permitido).toBe(false);
    reloj.avanzarMinutos(1);
    expect(contador.comprobar('clave', 1, 60_000).permitido).toBe(true);
  });

  it('las claves son independientes', () => {
    const reloj = new RelojFalso();
    const contador = new ContadorDeslizante(reloj);
    expect(contador.comprobar('a', 1, 60_000).permitido).toBe(true);
    expect(contador.comprobar('b', 1, 60_000).permitido).toBe(true);
    expect(contador.comprobar('a', 1, 60_000).permitido).toBe(false);
  });
});
