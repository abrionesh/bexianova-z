// Pruebas del paso 4 (descubrimiento de páginas), del paso 6 (extracción)
// y de las reglas del paso 8 (perfil candidato con procedencia y sin
// inventar: campo sin evidencia, campo vacío).
import { describe, expect, it } from 'vitest';
import { construirPerfilCandidato, descubrirPaginas, extraerDeHtml } from '../src/index.js';

const HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <title>Mi Negocio | Tienda de barrio</title>
  <meta name="description" content="Tienda de barrio con repostería casera">
  <script type="application/ld+json">
  {"@type":"LocalBusiness","name":"Mi Negocio","telephone":"600123456","openingHours":"Mo-Fr 09:00-18:00"}
  </script>
</head>
<body>
  <nav>
    <a href="/">Inicio</a>
    <a href="/servicios">Servicios</a>
    <a href="https://otro.test/algo">Externo</a>
    <a href="mailto:correo@ejemplo.test">Correo</a>
  </nav>
  <main>
    <h1>Mi Negocio</h1>
    <h2>Pan del día</h2>
    <p>Te atendemos de maravilla, ¡pásate cuando quieras!</p>
  </main>
</body>
</html>`;

describe('extracción (paso 6)', () => {
  it('extrae título, descripción, idioma y JSON-LD de LocalBusiness', () => {
    const datos = extraerDeHtml(HTML, 'https://mi-negocio.test/');
    expect(datos.titulo).toBe('Mi Negocio | Tienda de barrio');
    expect(datos.descripcion).toBe('Tienda de barrio con repostería casera');
    expect(datos.idioma).toBe('es');
    expect(datos.jsonLd?.nombre).toBe('Mi Negocio');
    expect(datos.jsonLd?.telefono).toBe('600123456');
    expect(datos.jsonLd?.horario).toBe('Mo-Fr 09:00-18:00');
  });

  it('extrae encabezados y solo los enlaces internos del menú', () => {
    const datos = extraerDeHtml(HTML, 'https://mi-negocio.test/');
    expect(datos.encabezados.map((e) => e.texto)).toEqual(['Mi Negocio', 'Pan del día']);
    expect(datos.enlaces.map((e) => e.href)).toEqual([
      'https://mi-negocio.test/',
      'https://mi-negocio.test/servicios',
    ]);
  });

  it('decodifica entidades HTML', () => {
    const datos = extraerDeHtml(
      '<html lang="es"><head><title>Caf&eacute; &amp; T&eacute;</title></head></html>',
      'https://ejemplo.test/',
    );
    expect(datos.titulo).toBe('Café & Té');
  });

  it('detecta idiomas alternativos con hreflang', () => {
    const html = '<html lang="en"><head><link rel="alternate" hreflang="en" href="/en/"><link rel="alternate" hreflang="fr" href="/fr/"></head></html>';
    const datos = extraerDeHtml(html, 'https://ejemplo.test/');
    expect(datos.idioma).toBe('en');
    expect(datos.alternativasIdioma).toEqual(['en', 'fr']);
  });

  it('ignora JSON-LD mal formado y sigue extrayendo', () => {
    const html = '<html lang="es"><head><script type="application/ld+json">{esto no es json}</script><title>Válido</title></head></html>';
    const datos = extraerDeHtml(html, 'https://ejemplo.test/');
    expect(datos.jsonLd).toBeNull();
    expect(datos.titulo).toBe('Válido');
  });
});

describe('descubrimiento de páginas (paso 4)', () => {
  it('prioriza servicios y contacto, y deduplica la portada', () => {
    const enlaces = [
      { href: 'https://ejemplo.test/' },
      { href: 'https://ejemplo.test/blog/articulo-1' },
      { href: 'https://ejemplo.test/contacto' },
      { href: 'https://ejemplo.test/servicios' },
      { href: 'https://ejemplo.test/servicios' },
    ];
    const descubiertas = descubrirPaginas(enlaces, 'https://ejemplo.test');
    expect(descubiertas).toEqual([
      'https://ejemplo.test/servicios',
      'https://ejemplo.test/contacto',
      'https://ejemplo.test/blog/articulo-1',
    ]);
  });
});

describe('perfil candidato (paso 8, reglas del análisis)', () => {
  it('cada dato lleva procedencia, fuente y razón', () => {
    const datos = extraerDeHtml(HTML, 'https://mi-negocio.test/');
    const perfil = construirPerfilCandidato([{ url: 'https://mi-negocio.test/', datos }]);
    expect(perfil.nombre?.valor).toBe('Mi Negocio');
    expect(perfil.nombre?.procedencia).toBe('detectado');
    expect(perfil.nombre?.fuente).toBe('https://mi-negocio.test/');
    expect(perfil.nombre?.razon).toContain('JSON-LD');
    expect(perfil.telefono?.valor).toBe('600123456');
    expect(perfil.telefono?.procedencia).toBe('detectado');
    expect(perfil.hayVersionEspanola).toBe(true);
  });

  it('el sector se infiere del texto cuando no hay tipo concreto en JSON-LD', () => {
    const datos = extraerDeHtml(HTML, 'https://mi-negocio.test/');
    const perfil = construirPerfilCandidato([{ url: 'https://mi-negocio.test/', datos }]);
    expect(perfil.sector?.valor).toBe('repostería');
    expect(perfil.sector?.procedencia).toBe('inferido');
  });

  it('el tono se infiere del tratamiento del texto', () => {
    const datos = extraerDeHtml(HTML, 'https://mi-negocio.test/');
    const perfil = construirPerfilCandidato([{ url: 'https://mi-negocio.test/', datos }]);
    expect(perfil.tono?.valor).toBe('cercano');
    expect(perfil.tono?.procedencia).toBe('inferido');
  });

  it('sin evidencia: campos vacíos, nada inventado', () => {
    const vacio = extraerDeHtml(
      '<html lang="es"><body><p>Dominio aparcado, sin contenido.</p></body></html>',
      'https://vacio.test/',
    );
    const perfil = construirPerfilCandidato([{ url: 'https://vacio.test/', datos: vacio }]);
    expect(perfil.nombre).toBeNull();
    expect(perfil.sector).toBeNull();
    expect(perfil.tono).toBeNull();
    expect(perfil.telefono).toBeNull();
    expect(perfil.horario).toBeNull();
    expect(perfil.servicios).toEqual([]);
  });

  it('sin páginas leídas: perfil vacío', () => {
    const perfil = construirPerfilCandidato([]);
    expect(perfil.nombre).toBeNull();
    expect(perfil.servicios).toEqual([]);
    expect(perfil.hayVersionEspanola).toBe(false);
  });

  it('idioma sin español: hayVersionEspanola en falso', () => {
    const html = '<html lang="en"><head><link rel="alternate" hreflang="fr" href="/fr/"></head><body><p>We bake bread.</p></body></html>';
    const datos = extraerDeHtml(html, 'https://ejemplo.test/');
    const perfil = construirPerfilCandidato([{ url: 'https://ejemplo.test/', datos }]);
    expect(perfil.idioma).toBe('en');
    expect(perfil.hayVersionEspanola).toBe(false);
  });
});
