// Webs de prueba del análisis web (línea de calidad del hito 2): fixtures con
// los casos de la tabla de aceptación —normal, caída, parking, multilingüe,
// robots que prohíbe, robots 401/429/inalcanzable, web lenta y redirección a
// una IP interna— y los resultados esperados, revisados a mano, que miden el
// acierto del análisis. El umbral propuesto es del 80 % (no sustituye a la
// regla de no inventar: campo sin evidencia, campo vacío).
import type { ResultadoEsperadoPerfil } from '@bexia/dominio';
import type { WebFixture } from './analisisWebSimulado.js';

const HTML_PORTADA_NORMAL = `<!DOCTYPE html>
<html lang="es">
<head>
  <title>Panadería Dulce Hogar | Pan artesano y repostería en Madrid</title>
  <meta name="description" content="Panadería artesana en Chamberí: pan de masa madre, empanadas y repostería para encargar. ¡Te esperamos!">
  <link rel="alternate" hreflang="es" href="https://panaderia-dulce-hogar.test/">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "name": "Panadería Dulce Hogar",
    "telephone": "+34 910 123 456",
    "openingHours": "Mo-Sa 07:00-20:30",
    "address": { "streetAddress": "Calle del Pan 12", "addressLocality": "Madrid", "postalCode": "28010", "addressCountry": "ES" }
  }
  </script>
</head>
<body>
  <header><nav>
    <a href="/">Inicio</a>
    <a href="/servicios">Servicios</a>
    <a href="/contacto">Contacto</a>
  </nav></header>
  <main>
    <h1>Panadería Dulce Hogar</h1>
    <p>Somos una panadería artesana de Chamberí. ¿Te apeteza un pan de masa madre recién hecho? Pásate por la mañana, que huele a gloria.</p>
    <p>Horneamos cada día con masa madre propia y llevamos veinte años en el barrio.</p>
  </main>
  <footer><a href="/privado/gestor">Gestor</a></footer>
</body>
</html>`;

const HTML_SERVICIOS_NORMAL = `<!DOCTYPE html>
<html lang="es">
<head><title>Servicios | Panadería Dulce Hogar</title></head>
<body>
  <main>
    <h1>Nuestros servicios</h1>
    <h2>Pan artesano de masa madre</h2>
    <p>Barras, hogazas y panes especiales, horneados cada mañana.</p>
    <h2>Empanadas y salados</h2>
    <p>Empanadas caseras por encargo para comedores y celebraciones.</p>
    <h2>Repostería y encargos para eventos</h2>
    <p>Tartas y mesas dulces encargadas con dos días de antelación.</p>
  </main>
</body>
</html>`;

const HTML_CONTACTO_NORMAL = `<!DOCTYPE html>
<html lang="es">
<head><title>Contacto | Panadería Dulce Hogar</title></head>
<body>
  <main>
    <h1>Contacto</h1>
    <p>Calle del Pan 12, Madrid. Teléfono +34 910 123 456. Horario: lunes a sábado de 7:00 a 20:30.</p>
  </main>
</body>
</html>`;

const HTML_PORTADA_PARKING = `<!DOCTYPE html>
<html lang="es">
<head><title>Dominio aparcado — hosting.example</title></head>
<body>
  <main>
    <p>Este dominio está aparcado. Si eres el propietario, contacta con tu proveedor de hosting.</p>
  </main>
</body>
</html>`;

const HTML_PORTADA_MULTILINGUE = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Fresh Bread &amp; Coffee</title>
  <meta name="description" content="Artisan bakery and coffee shop.">
  <link rel="alternate" hreflang="en" href="https://multilingue.test/">
  <link rel="alternate" hreflang="fr" href="https://multilingue.test/fr/">
  <script type="application/ld+json">
  { "@type": "LocalBusiness", "name": "Fresh Bread & Coffee", "telephone": "+44 20 1234 5678" }
  </script>
</head>
<body>
  <main>
    <h1>Fresh Bread &amp; Coffee</h1>
    <p>We bake sourdough bread every morning and serve single-origin coffee.</p>
  </main>
</body>
</html>`;

const HTML_PORTADA_SIMPLE = `<!DOCTYPE html>
<html lang="es">
<head><title>Web de prueba</title></head>
<body><main><h1>Web de prueba</h1><p>Contenido de la web de prueba.</p></main></body>
</html>`;

export const WEBS_PRUEBA: Record<string, WebFixture> = {
  // Caso feliz: web normal en español con JSON-LD y página de servicios.
  'panaderia-dulce-hogar.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow: /privado/\n' },
    paginas: {
      '/': { estado: 200, html: HTML_PORTADA_NORMAL },
      '/servicios': { estado: 200, html: HTML_SERVICIOS_NORMAL },
      '/contacto': { estado: 200, html: HTML_CONTACTO_NORMAL },
    },
  },
  // CL-01: web caída (fallo de red al pedir la portada).
  'web-caida.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow:\n' },
    paginas: { '/': { errorRed: true } },
  },
  // CL-02: aparcamiento de dominio sin contenido útil.
  'parking.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow:\n' },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_PARKING } },
  },
  // CL-03: varios idiomas sin versión en español.
  'multilingue.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow:\n' },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_MULTILINGUE } },
  },
  // CL-04: robots.txt prohíbe el rastreo completo.
  'robots-prohibe.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow: /\n' },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_SIMPLE } },
  },
  // Política BexIA: 401 en robots.txt, no se rastrea.
  'robots-401.test': {
    robots: { estado: 401 },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_SIMPLE } },
  },
  // Política BexIA: 429 en robots.txt, no se rastrea ni se insiste.
  'robots-429.test': {
    robots: { estado: 429 },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_SIMPLE } },
  },
  // RFC 9309: robots.txt inalcanzable, prohibición total asumida.
  'robots-error.test': {
    robots: { errorRed: true },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_SIMPLE } },
  },
  // CL-01: la respuesta tarda más de 30 s y el análisis se marca fallido.
  'web-lenta.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow:\n' },
    paginas: { '/': { estado: 200, html: HTML_PORTADA_SIMPLE, retrasoMs: 31_000 } },
  },
  // Redirección a una IP interna: bloqueada (SSRF, revalidación por salto).
  'redirige-interna.test': {
    robots: { estado: 200, cuerpo: 'User-agent: *\nDisallow:\n' },
    paginas: { '/': { estado: 301, redirigeA: 'http://192.168.1.5/interno' } },
  },
};

/** Resultados esperados, revisados a mano, para medir el acierto del análisis. */
export const RESULTADOS_ESPERADOS: Record<string, ResultadoEsperadoPerfil> = {
  'panaderia-dulce-hogar.test': {
    nombre: 'Panadería Dulce Hogar',
    sector: 'panadería',
    servicios: [
      'Pan artesano de masa madre',
      'Empanadas y salados',
      'Repostería y encargos para eventos',
    ],
    tono: 'cercano',
  },
  'parking.test': { nombre: null, sector: null, servicios: [], tono: null },
  'multilingue.test': { nombre: 'Fresh Bread & Coffee', sector: null, servicios: [], tono: null },
};
