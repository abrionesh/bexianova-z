// Pruebas del paso 1 (validación de URL, UNIT-06: rechaza privadas,
// localhost y metadatos de nube antes de conectar), del paso 2
// (normalización) y del paso 3 (robots.txt: semántica RFC 9309 y política
// de BexIA, más estricta en 401, 403 y 429).
import { describe, expect, it } from 'vitest';
import {
  cacheRobotsVigente,
  decisionRastreoRobots,
  normalizarUrl,
  permiteRastrear,
  validarYNormalizarUrl,
} from '../src/index.js';

describe('validación de URL (UNIT-06, A10/SSRF)', () => {
  const rechazadas: Array<[string, string]> = [
    ['http://localhost:8080/admin', 'localhost por nombre'],
    ['http://127.0.0.1/admin', 'loopback IPv4'],
    ['http://10.0.0.5/', 'privada 10/8'],
    ['http://172.16.0.1/', 'privada 172.16/12'],
    ['http://192.168.1.5/interno', 'privada 192.168/16'],
    ['http://169.254.169.254/meta', 'metadatos de nube'],
    ['http://100.64.0.1/', 'CGNAT'],
    ['http://0.0.0.0/', 'dirección no especificada'],
    ['http://224.0.0.1/', 'multicast'],
    ['http://240.0.0.1/', 'reservada'],
    ['http://[::1]/', 'loopback IPv6'],
    ['http://[::]/', 'no especificada IPv6'],
    ['http://[::ffff:127.0.0.1]/', 'IPv4 mapeada en IPv6'],
    ['http://[::ffff:192.168.1.5]/', 'IPv4 privada mapeada en IPv6'],
    ['http://[fc00::1]/', 'IPv6 ULA'],
    ['http://[fd12:3456::1]/', 'IPv6 ULA (fd)'],
    ['http://[fe80::1]/', 'enlace local IPv6'],
    ['http://[64:ff9b::127.0.0.1]/', 'NAT64 hacia loopback'],
    ['http://[ff02::1]/', 'multicast IPv6'],
    ['http://metadata.google.internal/', 'metadatos de GCP por nombre'],
    ['http://sub.localhost/', 'subdominio de localhost'],
    ['ftp://ejemplo.test/', 'esquema no permitido'],
    ['http://usuario:clave@ejemplo.test/', 'usuario en la URL'],
    ['https://ejemplo.test/' + 'a'.repeat(2100), 'longitud excesiva'],
  ];

  it.each(rechazadas)('rechaza %s (%s) antes de conectar', (url) => {
    const resultado = validarYNormalizarUrl(url);
    expect(resultado.ok).toBe(false);
  });

  it('acepta dominios públicos e IP literales públicas', () => {
    expect(validarYNormalizarUrl('https://panaderia-dulce-hogar.test/servicios').ok).toBe(true);
    expect(validarYNormalizarUrl('http://8.8.8.8/dns').ok).toBe(true);
    expect(validarYNormalizarUrl('http://[2001:db8::1]/').ok).toBe(true);
  });

  it('normaliza: minúsculas, sin parámetros de seguimiento y sin fragmento', () => {
    const url = new URL(
      'https://Panaderia-Dulce-Hogar.test/servicios?utm_source=google&gclid=abc&id=7#seccion',
    );
    expect(normalizarUrl(url)).toBe('https://panaderia-dulce-hogar.test/servicios?id=7');
  });

  it('la raíz queda sin barra final para que el hash sea estable', () => {
    const url = new URL('https://ejemplo.test/');
    expect(normalizarUrl(url)).toBe('https://ejemplo.test');
  });
});

describe('robots.txt: reglas (RFC 9309)', () => {
  it('aplica la regla más específica por longitud de ruta', () => {
    const robots = 'User-agent: *\nDisallow: /privado/\nAllow: /privado/publico\n';
    expect(permiteRastrear(robots, '/servicios')).toBe(true);
    expect(permiteRastrear(robots, '/privado/notas')).toBe(false);
    expect(permiteRastrear(robots, '/privado/publico/ver')).toBe(true);
  });

  it('Disallow vacío permite todo el sitio', () => {
    const robots = 'User-agent: *\nDisallow:\n';
    expect(permiteRastrear(robots, '/')).toBe(true);
    expect(permiteRastrear(robots, '/cualquier/ruta')).toBe(true);
  });

  it('usa las líneas analizables e ignora comentarios y líneas rotas', () => {
    const robots = '# cabecera\nUser-agent: *\nlínea sin dos puntos\nDisallow: /privado/\n';
    expect(permiteRastrear(robots, '/privado/x')).toBe(false);
    expect(permiteRastrear(robots, '/publico')).toBe(true);
  });

  it('prefiere el grupo del agente propio sobre el genérico', () => {
    const robots = 'User-agent: BexIA-Analizador\nDisallow: /\nUser-agent: *\nDisallow: /nada\n';
    expect(permiteRastrear(robots, '/')).toBe(false);
  });

  it('sin reglas aplicables se permite rastrear', () => {
    expect(permiteRastrear('', '/')).toBe(true);
    expect(permiteRastrear('User-agent: otro\nDisallow: /\n', '/')).toBe(true);
  });
});

describe('robots.txt: decisión de rastrear (política BexIA + RFC 9309)', () => {
  it('2xx: se aplican las reglas página a página', () => {
    const decision = decisionRastreoRobots({ tipo: 'cuerpo', estado: 200, cuerpo: 'User-agent: *\n' });
    expect(decision.rastrear).toBe(true);
  });

  it('4xx distinto de 401/403/429: el archivo no existe y se puede rastrear', () => {
    const decision = decisionRastreoRobots({ tipo: 'estado', estado: 404 });
    expect(decision.rastrear).toBe(true);
    expect(decision.motivo).toContain('RFC 9309');
  });

  it('401 y 403: política de BexIA, no se rastrea (no es una regla de Google)', () => {
    for (const estado of [401, 403]) {
      const decision = decisionRastreoRobots({ tipo: 'estado', estado });
      expect(decision.rastrear).toBe(false);
      expect(decision.motivo).toContain('política de BexIA');
      expect(decision.motivo).not.toContain('Google');
    }
  });

  it('429: política de BexIA, no se rastrea ni se insiste', () => {
    const decision = decisionRastreoRobots({ tipo: 'estado', estado: 429 });
    expect(decision.rastrear).toBe(false);
    expect(decision.motivo).toContain('429');
  });

  it('5xx y fallo de red: prohibición total según la RFC 9309', () => {
    const servidor = decisionRastreoRobots({ tipo: 'estado', estado: 500 });
    expect(servidor.rastrear).toBe(false);
    expect(servidor.motivo).toContain('RFC 9309');
    const red = decisionRastreoRobots({ tipo: 'error-red' });
    expect(red.rastrear).toBe(false);
    expect(red.motivo).toContain('inalcanzable');
  });
});

describe('caché de robots.txt (24 h, RFC 9309)', () => {
  const consultado = new Date('2026-12-04T10:00:00.000Z');

  it('caduca a las 24 horas', () => {
    expect(cacheRobotsVigente(consultado, new Date('2026-12-05T09:00:00.000Z'), false)).toBe(true);
    expect(cacheRobotsVigente(consultado, new Date('2026-12-05T11:00:00.000Z'), false)).toBe(false);
  });

  it('el estado inalcanzable no caduca a las 24 horas', () => {
    expect(cacheRobotsVigente(consultado, new Date('2026-12-10T10:00:00.000Z'), true)).toBe(true);
  });
});
