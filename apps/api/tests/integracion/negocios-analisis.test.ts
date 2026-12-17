// Pruebas de integración del análisis web (INT-01/INT-02 equivalentes del
// hito 2): recorrido completo URL → 202 → consulta de estado → perfil con
// fuentes → edición persistida → confirmación; deduplicación por hash y
// ventana de 24 h; un solo trabajo activo (409); web caída, aparcamiento,
// robots que prohíbe, robots 401/429/inalcanzable, multilingüe sin español,
// redirección interna y timeout de 30 s; camino manual de tres datos.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RESULTADOS_ESPERADOS } from '@bexia/adaptadores';
import {
  cabecerasAutenticadas,
  crearAppPrueba,
  iniciarSesion,
  registrarYVerificar,
  type AppPrueba,
  type SesionPrueba,
} from './utilidades.js';

let prueba: AppPrueba;
let n = 0;

beforeAll(() => {
  prueba = crearAppPrueba();
});

afterAll(async () => {
  await prueba.app.close();
  await prueba.pool.end();
});

async function nuevoUsuario(): Promise<SesionPrueba> {
  n += 1;
  return registrarYVerificar(prueba.app, prueba.enviador, `negocios-${n}@prueba.test`);
}

function solicitar(sesion: SesionPrueba, url: string) {
  return prueba.app.inject({
    method: 'POST',
    url: '/api/v1/negocios/webs/analisis',
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    payload: { url },
  });
}

function consultar(sesion: SesionPrueba, id: string) {
  return prueba.app.inject({
    method: 'GET',
    url: `/api/v1/negocios/webs/analisis/${id}`,
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
  });
}

function verPerfil(sesion: SesionPrueba, id: string) {
  return prueba.app.inject({
    method: 'GET',
    url: `/api/v1/negocios/perfiles/${id}`,
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
  });
}

function editarPerfil(sesion: SesionPrueba, id: string, cambios: Record<string, unknown>) {
  return prueba.app.inject({
    method: 'PATCH',
    url: `/api/v1/negocios/perfiles/${id}`,
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    payload: cambios,
  });
}

function confirmarPerfil(sesion: SesionPrueba, id: string, cuerpo: Record<string, unknown> = {}) {
  return prueba.app.inject({
    method: 'POST',
    url: `/api/v1/negocios/perfiles/${id}/confirmacion`,
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    payload: cuerpo,
  });
}

function crearManual(sesion: SesionPrueba, datos: Record<string, unknown>) {
  return prueba.app.inject({
    method: 'POST',
    url: '/api/v1/negocios/perfiles',
    headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    payload: datos,
  });
}

async function pedirYConsultar(sesion: SesionPrueba, url: string) {
  const alta = await solicitar(sesion, url);
  expect(alta.statusCode).toBe(202);
  const id = alta.json<{ id: string }>().id;
  const consulta = await consultar(sesion, id);
  expect(consulta.statusCode).toBe(200);
  return consulta.json<{
    id: string;
    estado: string;
    tipo_fallo: string | null;
    detalle_fallo: string | null;
    avisos: string[];
    paginas_leidas: string[];
    perfil_id: string | null;
    perfil: {
      id: string;
      origen: string;
      nombre: string | null;
      sector: string | null;
      servicios: string[];
      tono: string | null;
      telefono: string | null;
      idioma: string | null;
      confirmado_at: string | null;
      detalles: Record<string, { procedencia: string; fuente: string | null }>;
    } | null;
  }>();
}

describe('módulo de negocios: análisis web y perfil editable', () => {
  it('sin sesión responde 401 en problem+json', async () => {
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/negocios/webs/analisis',
      payload: { url: 'https://ejemplo.test/' },
    });
    expect(respuesta.statusCode).toBe(401);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
  });

  it('con sesión pero sin CSRF responde 403', async () => {
    const sesion = await nuevoUsuario();
    const respuesta = await prueba.app.inject({
      method: 'POST',
      url: '/api/v1/negocios/webs/analisis',
      headers: { cookie: `bexia_sesion=${sesion.sesion}` },
      payload: { url: 'https://ejemplo.test/' },
    });
    expect(respuesta.statusCode).toBe(403);
  });

  it('rechaza una URL privada con 422 antes de conectar (UNIT-06, A10)', async () => {
    const sesion = await nuevoUsuario();
    const respuesta = await solicitar(sesion, 'http://127.0.0.1/admin');
    expect(respuesta.statusCode).toBe(422);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const cuerpo = respuesta.json<{ campos: Array<{ campo: string; mensaje: string }> }>();
    expect(cuerpo.campos[0]?.campo).toBe('url');
    expect(cuerpo.campos[0]?.mensaje).toContain('no es público');
  });

  it('recorrido completo: 202, consulta de estado y perfil con fuentes (INT-01)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://panaderia-dulce-hogar.test/');
    expect(trabajo.estado).toBe('completado');
    expect(trabajo.avisos).toEqual([]);
    expect(trabajo.paginas_leidas).toContain('https://panaderia-dulce-hogar.test/servicios');
    expect(trabajo.paginas_leidas).toContain('https://panaderia-dulce-hogar.test/contacto');
    // robots.txt prohíbe /privado/: la página del pie no se lee.
    expect(trabajo.paginas_leidas.some((p) => p.includes('/privado/'))).toBe(false);
    const perfil = trabajo.perfil!;
    const esperado = RESULTADOS_ESPERADOS['panaderia-dulce-hogar.test']!;
    expect(perfil.nombre).toBe(esperado.nombre);
    expect(perfil.sector).toBe(esperado.sector);
    expect(perfil.tono).toBe(esperado.tono);
    expect(perfil.servicios).toEqual(esperado.servicios);
    expect(perfil.telefono).toBe('+34 910 123 456');
    expect(perfil.detalles.nombre?.procedencia).toBe('detectado');
    expect(perfil.detalles.nombre?.fuente).toBe('https://panaderia-dulce-hogar.test');
    expect(perfil.detalles.sector?.procedencia).toBe('inferido');
    expect(perfil.detalles.tono?.procedencia).toBe('inferido');
    expect(perfil.confirmado_at).toBeNull();
  });

  it('la edición persiste, marca «corregido» y deshace la confirmación', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://panaderia-dulce-hogar.test/');
    const perfilId = trabajo.perfil!.id;
    const confirmada = await confirmarPerfil(sesion, perfilId);
    expect(confirmada.statusCode).toBe(200);
    expect(confirmada.json<{ confirmado_at: string }>().confirmado_at).not.toBeNull();
    const editada = await editarPerfil(sesion, perfilId, { sector: 'repostería' });
    expect(editada.statusCode).toBe(200);
    // Recargar: el cambio quedó guardado (demo del 22/01).
    const recargado = await verPerfil(sesion, perfilId);
    expect(recargado.statusCode).toBe(200);
    const cuerpo = recargado.json<{ sector: string; confirmado_at: string | null; detalles: { sector: { procedencia: string } } }>();
    expect(cuerpo.sector).toBe('repostería');
    expect(cuerpo.confirmado_at).toBeNull();
    expect(cuerpo.detalles.sector.procedencia).toBe('corregido');
  });

  it('repetir el análisis no lanza un trabajo duplicado (CL-14, UNIT-07)', async () => {
    const sesion = await nuevoUsuario();
    const primera = await solicitar(sesion, 'https://panaderia-dulce-hogar.test/');
    const id = primera.json<{ id: string }>().id;
    const repetida = await solicitar(sesion, 'https://panaderia-dulce-hogar.test/');
    expect(repetida.statusCode).toBe(200);
    const cuerpo = repetida.json<{ id: string; reutilizado: boolean }>();
    expect(cuerpo.reutilizado).toBe(true);
    expect(cuerpo.id).toBe(id);
  });

  it('pasadas 24 horas se vuelve a analizar', async () => {
    const sesion = await nuevoUsuario();
    const primera = await solicitar(sesion, 'https://panaderia-dulce-hogar.test/');
    const idPrimera = primera.json<{ id: string }>().id;
    // Se consulta para ejecutar el trabajo antes de avanzar el reloj.
    const consulta = await consultar(sesion, idPrimera);
    expect(consulta.json<{ estado: string }>().estado).toBe('completado');
    prueba.reloj.avanzarDias(2);
    // La sesión caduca por inactividad: se vuelve a iniciar.
    const reSesion = await iniciarSesion(prueba.app, sesion.usuario.email);
    const segunda = await solicitar(reSesion, 'https://panaderia-dulce-hogar.test/');
    expect(segunda.statusCode).toBe(202);
    const cuerpo = segunda.json<{ id: string; reutilizado: boolean }>();
    expect(cuerpo.reutilizado).toBe(false);
    expect(cuerpo.id).not.toBe(idPrimera);
  });

  it('un segundo análisis mientras hay uno en curso responde 409', async () => {
    const sesion = await nuevoUsuario();
    const primera = await solicitar(sesion, 'https://multilingue.test/');
    expect(primera.statusCode).toBe(202);
    const segunda = await solicitar(sesion, 'https://parking.test/');
    expect(segunda.statusCode).toBe(409);
    expect(segunda.headers['content-type']).toContain('application/problem+json');
    const id = primera.json<{ id: string }>().id;
    const consulta = await consultar(sesion, id);
    expect(consulta.statusCode).toBe(200);
    expect(consulta.json<{ estado: string }>().estado).toBe('completado');
  });

  it('web caída: fallo específico y camino manual de tres datos (INT-02, CL-01)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://web-caida.test/');
    expect(trabajo.estado).toBe('fallido');
    expect(trabajo.tipo_fallo).toBe('web-no-disponible');
    expect(trabajo.detalle_fallo).toContain('no responde');
    const manual = await crearManual(sesion, {
      nombre: 'Mi Negocio',
      sector: 'limpieza',
      servicios: ['Limpieza de suelos', 'Cristales', 'Oficinas'],
    });
    expect(manual.statusCode).toBe(201);
    const cuerpo = manual.json<{ origen: string; servicios: string[]; nombre: string }>();
    expect(cuerpo.origen).toBe('manual');
    expect(cuerpo.nombre).toBe('Mi Negocio');
    expect(cuerpo.servicios).toHaveLength(3);
  });

  it('aparcamiento: contenido insuficiente y campos vacíos, sin inventar', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://parking.test/');
    expect(trabajo.estado).toBe('completado');
    expect(trabajo.avisos).toContain('contenido-insuficiente');
    const perfil = trabajo.perfil!;
    expect(perfil.servicios).toEqual([]);
    expect(perfil.sector).toBeNull();
    expect(perfil.tono).toBeNull();
    expect(perfil.telefono).toBeNull();
  });

  it('robots.txt que prohíbe: no se rastrea (CL-04)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://robots-prohibe.test/');
    expect(trabajo.estado).toBe('fallido');
    expect(trabajo.tipo_fallo).toBe('rastreo-prohibido');
    expect(trabajo.detalle_fallo).toContain('robots.txt');
  });

  it('robots.txt 401: política de BexIA, no se rastrea', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://robots-401.test/');
    expect(trabajo.estado).toBe('fallido');
    expect(trabajo.tipo_fallo).toBe('robots-no-accesible');
    expect(trabajo.detalle_fallo).toContain('401');
    expect(trabajo.detalle_fallo).toContain('política de BexIA');
  });

  it('robots.txt 429: no se rastrea ni se insiste', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://robots-429.test/');
    expect(trabajo.tipo_fallo).toBe('robots-no-accesible');
    expect(trabajo.detalle_fallo).toContain('429');
  });

  it('robots.txt inalcanzable: prohibición total (RFC 9309)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://robots-error.test/');
    expect(trabajo.tipo_fallo).toBe('robots-no-accesible');
    expect(trabajo.detalle_fallo).toContain('inalcanzable');
  });

  it('multilingüe sin español: la confirmación exige confirmar el idioma (CL-03)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://multilingue.test/');
    expect(trabajo.avisos).toContain('idioma-no-espanol');
    expect(trabajo.perfil!.idioma).toBe('en');
    const perfilId = trabajo.perfil!.id;
    const sinConfirmar = await confirmarPerfil(sesion, perfilId);
    expect(sinConfirmar.statusCode).toBe(400);
    expect(sinConfirmar.json<{ campos: Array<{ campo: string }> }>().campos[0]?.campo).toBe('idioma');
    const confirmada = await confirmarPerfil(sesion, perfilId, { idioma_confirmado: true });
    expect(confirmada.statusCode).toBe(200);
    expect(confirmada.json<{ confirmado_at: string }>().confirmado_at).not.toBeNull();
  });

  it('redirección a una IP interna: bloqueada (SSRF)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://redirige-interna.test/');
    expect(trabajo.estado).toBe('fallido');
    expect(trabajo.tipo_fallo).toBe('redireccion-bloqueada');
  });

  it('web lenta: marcaje fallido a los 30 s (CL-01)', async () => {
    const sesion = await nuevoUsuario();
    const trabajo = await pedirYConsultar(sesion, 'https://web-lenta.test/');
    expect(trabajo.estado).toBe('fallido');
    expect(trabajo.tipo_fallo).toBe('tiempo-agotado');
    expect(trabajo.detalle_fallo).toContain('30 segundos');
  });

  it('el análisis de otro usuario no es visible (404)', async () => {
    const dueno = await nuevoUsuario();
    const alta = await solicitar(dueno, 'https://panaderia-dulce-hogar.test/');
    const id = alta.json<{ id: string }>().id;
    const otro = await nuevoUsuario();
    const consulta = await consultar(otro, id);
    expect(consulta.statusCode).toBe(404);
  });
});
