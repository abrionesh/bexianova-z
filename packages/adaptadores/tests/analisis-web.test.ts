// Pruebas del descargador de fixtures y del analizador simulado, incluida la
// medida de calidad: acierto frente a los resultados esperados revisados a
// mano (umbral propuesto del 80 %, que no sustituye a la regla de no inventar).
import { describe, expect, it } from 'vitest';
import type { PerfilCandidato } from '@bexia/compartido';
import { descubrirPaginas, extraerDeHtml, calcularAcierto } from '@bexia/dominio';
import {
  AnalizadorWebSimulado,
  DescargadorWebFixtures,
  RESULTADOS_ESPERADOS,
  WEBS_PRUEBA,
} from '../src/index.js';

async function analizarWeb(host: string): Promise<PerfilCandidato> {
  const descargador = new DescargadorWebFixtures(WEBS_PRUEBA);
  const portadaUrl = `https://${host}/`;
  const descarga = await descargador.pagina(portadaUrl);
  if (descarga.html === null) throw new Error(`la portada de ${host} no descargó HTML`);
  const datos = extraerDeHtml(descarga.html, portadaUrl);
  const paginas = [{ url: portadaUrl, datos }];
  for (const destino of descubrirPaginas(datos.enlaces, portadaUrl)) {
    const pagina = await descargador.pagina(destino);
    if (pagina.html !== null) {
      paginas.push({ url: destino, datos: extraerDeHtml(pagina.html, destino) });
    }
  }
  return new AnalizadorWebSimulado().analizar(paginas);
}

describe('descargador de fixtures (sin red)', () => {
  const descargador = new DescargadorWebFixtures(WEBS_PRUEBA);

  it('sirve robots.txt y las páginas de la web normal', async () => {
    const robots = await descargador.robots('panaderia-dulce-hogar.test');
    expect(robots).toEqual({ tipo: 'cuerpo', estado: 200, cuerpo: 'User-agent: *\nDisallow: /privado/\n' });
    const portada = await descargador.pagina('https://panaderia-dulce-hogar.test/');
    expect(portada.estado).toBe(200);
    expect(portada.html).toContain('Panadería Dulce Hogar');
    expect(portada.tipoContenido).toContain('text/html');
  });

  it('devuelve 404 para páginas no declaradas', async () => {
    const pagina = await descargador.pagina('https://panaderia-dulce-hogar.test/no-existe');
    expect(pagina.estado).toBe(404);
    expect(pagina.html).toBeNull();
  });

  it('devuelve error de red para la web caída', async () => {
    const pagina = await descargador.pagina('https://web-caida.test/');
    expect(pagina.estado).toBe('error-red');
    expect(pagina.html).toBeNull();
  });

  it('simula la redirección sin seguirla aquí', async () => {
    const pagina = await descargador.pagina('https://redirige-interna.test/');
    expect(pagina.redirecciones).toBe(1);
    expect(pagina.urlFinal).toBe('http://192.168.1.5/interno');
    expect(pagina.html).toBeNull();
  });

  it('avanza el reloj con los retardos simulados, sin dormir', async () => {
    let avanzado = 0;
    const lento = new DescargadorWebFixtures(WEBS_PRUEBA, (ms) => {
      avanzado += ms;
    });
    await lento.pagina('https://web-lenta.test/');
    expect(avanzado).toBe(31_000);
  });

  it('informa robots.txt con 401, 429 e inalcanzable según el fixture', async () => {
    expect(await descargador.robots('robots-401.test')).toEqual({ tipo: 'estado', estado: 401 });
    expect(await descargador.robots('robots-429.test')).toEqual({ tipo: 'estado', estado: 429 });
    expect(await descargador.robots('robots-error.test')).toEqual({ tipo: 'error-red' });
    expect(await descargador.robots('host-desconocido.test')).toEqual({ tipo: 'estado', estado: 404 });
  });
});

describe('análisis de las webs de prueba frente a los resultados esperados', () => {
  it('la web normal alcanza al menos el 80 % de acierto sin intervención', async () => {
    const perfil = await analizarWeb('panaderia-dulce-hogar.test');
    const esperado = RESULTADOS_ESPERADOS['panaderia-dulce-hogar.test']!;
    const acierto = calcularAcierto(perfil, esperado);
    expect(acierto.porcentaje).toBeGreaterThanOrEqual(0.8);
  });

  it('la web normal acierta todos los campos obligatorios', async () => {
    const perfil = await analizarWeb('panaderia-dulce-hogar.test');
    expect(perfil.nombre?.valor).toBe('Panadería Dulce Hogar');
    expect(perfil.sector?.valor).toBe('panadería');
    expect(perfil.tono?.valor).toBe('cercano');
    expect(perfil.servicios.map((s) => s.valor)).toEqual([
      'Pan artesano de masa madre',
      'Empanadas y salados',
      'Repostería y encargos para eventos',
    ]);
  });

  it('cada dato de la web normal lleva su fuente y procedencia', async () => {
    const perfil = await analizarWeb('panaderia-dulce-hogar.test');
    expect(perfil.nombre?.procedencia).toBe('detectado');
    expect(perfil.nombre?.fuente).toBe('https://panaderia-dulce-hogar.test/');
    expect(perfil.sector?.procedencia).toBe('inferido');
    expect(perfil.tono?.procedencia).toBe('inferido');
    expect(perfil.servicios.every((s) => s.fuente === 'https://panaderia-dulce-hogar.test/servicios')).toBe(
      true,
    );
    expect(perfil.telefono?.valor).toBe('+34 910 123 456');
    expect(perfil.horario?.valor).toBe('Mo-Sa 07:00-20:30');
  });

  it('la web multilingüe marca que no hay versión en español', async () => {
    const perfil = await analizarWeb('multilingue.test');
    expect(perfil.idioma).toBe('en');
    expect(perfil.hayVersionEspanola).toBe(false);
    expect(perfil.nombre?.valor).toBe('Fresh Bread & Coffee');
    // Sin evidencia en español: el sector no se adivina.
    expect(perfil.sector).toBeNull();
  });

  it('el aparcamiento no inventa datos', async () => {
    const perfil = await analizarWeb('parking.test');
    expect(perfil.servicios).toEqual([]);
    expect(perfil.sector).toBeNull();
    expect(perfil.tono).toBeNull();
    expect(perfil.telefono).toBeNull();
    expect(perfil.horario).toBeNull();
  });
});
