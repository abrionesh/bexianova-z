// Consulta de auditoría de administración (anexo C.2): sin rol responde 403 y
// el intento queda auditado; fechas inválidas 422; rango mayor de 90 días 400.
// Con rol (concedido fuera de banda por promoverAdmin): 200 paginada por
// cursor opaco, la consulta se audita a sí misma y la concesión queda
// auditada como 'admin.rol_concedido' (RN-11, PT-S1-I04/I06).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BaseDatosPg } from '../../src/modulos/compartido/baseDatos.js';
import { promoverAdmin } from '../../src/modulos/identidad/roles.js';
import {
  cabecerasAutenticadas,
  crearAppPrueba,
  registrarYVerificar,
  type AppPrueba,
  type SesionPrueba,
} from './utilidades.js';

let prueba: AppPrueba;

beforeAll(() => {
  prueba = crearAppPrueba();
});

afterAll(async () => {
  await prueba.app.close();
  await prueba.pool.end();
});

const RANGO_VALIDO = '?desde=2026-11-01T00:00:00Z&hasta=2026-12-01T00:00:00Z';

describe('GET /api/v1/admin/audit-logs', () => {
  it('sin sesión responde 401', async () => {
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs${RANGO_VALIDO}`,
    });
    expect(respuesta.statusCode).toBe(401);
  });

  it('sin rol de administración responde 403 y el intento queda auditado', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'admin@auditoria.prueba.test',
    );
    const antes = await prueba.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM audit.audit_logs WHERE accion = 'admin.consulta_auditoria'`,
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs${RANGO_VALIDO}`,
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(403);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
    const despues = await prueba.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM audit.audit_logs WHERE accion = 'admin.consulta_auditoria'`,
    );
    expect(Number(despues.rows[0]?.total)).toBeGreaterThan(Number(antes.rows[0]?.total));
  });

  it('las fechas que no son ISO 8601 responden 422 por campo', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'fechas@auditoria.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit-logs?desde=ayer&hasta=hoy',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(422);
    const problema = respuesta.json<{
      campos?: Array<{ campo: string }>;
    }>();
    const campos = new Set(problema.campos?.map((c) => c.campo));
    expect(campos.has('desde')).toBe(true);
    expect(campos.has('hasta')).toBe(true);
  });

  it('el rango mayor de 90 días responde 400', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'rango@auditoria.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit-logs?desde=2026-01-01T00:00:00Z&hasta=2026-12-01T00:00:00Z',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(400);
  });

  it('el rango invertido responde 400', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'invertido@auditoria.prueba.test',
    );
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit-logs?desde=2026-12-01T00:00:00Z&hasta=2026-11-01T00:00:00Z',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(400);
  });
});

describe('GET /api/v1/admin/audit-logs con rol de administración', () => {
  // Ventana limpia (el reloj falso va por 2026-12-04): solo entran las filas
  // sembradas por estas pruebas, así la paginación es determinista.
  const DESDE = '2026-02-01T00:00:00Z';
  const HASTA = '2026-02-28T00:00:00Z';
  const RANGO = `?desde=${DESDE}&hasta=${HASTA}`;

  interface RegistroAuditoria {
    id: string;
    accion: string;
    actorTipo: string;
    creadoEn: string;
  }

  interface RespuestaPaginada {
    registros: RegistroAuditoria[];
    cursorSiguiente: string | null;
  }

  /** Registra, verifica y concede el rol; devuelve la sesión ya con rol. */
  async function crearAdmin(email: string): Promise<SesionPrueba> {
    const sesion = await registrarYVerificar(prueba.app, prueba.enviador, email);
    const baseDatos = new BaseDatosPg(prueba.pool);
    const resultado = await promoverAdmin(baseDatos, { ahora: () => new Date() }, email);
    if (!resultado.ok) throw new Error(`la promoción falló: ${resultado.motivo}`);
    return sesion;
  }

  /** Siembra filas de auditoría con momentos crecientes y devuelve sus ids. */
  async function sembrarAuditoria(cuantas: number): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < cuantas; i += 1) {
      const momento = new Date(`2026-02-10T10:${String(i).padStart(2, '0')}:00.000Z`);
      const { rows } = await prueba.pool.query<{ id: string }>(
        `INSERT INTO audit.audit_logs
           (actor_tipo, accion, entidad_tipo, detalle, ip, created_at)
         VALUES ('sistema', 'auth.registro', 'usuario', $1::jsonb, '127.0.0.1', $2)
         RETURNING id`,
        [JSON.stringify({ siembra: i }), momento],
      );
      ids.push(rows[0]!.id);
    }
    return ids;
  }

  it('la concesión queda auditada, es idempotente y figura en el perfil', async () => {
    const sesion = await registrarYVerificar(
      prueba.app,
      prueba.enviador,
      'jefa@auditoria.prueba.test',
    );
    const baseDatos = new BaseDatosPg(prueba.pool);
    // La variante del email resuelve a la misma cuenta (citext, regla R1).
    const primera = await promoverAdmin(
      baseDatos,
      { ahora: () => new Date() },
      '  Jefa@Auditoria.prueba.test ',
    );
    expect(primera).toEqual({ ok: true, cambiado: true, usuarioId: sesion.usuario.id });

    const repetida = await promoverAdmin(
      baseDatos,
      { ahora: () => new Date() },
      'jefa@auditoria.prueba.test',
    );
    expect(repetida).toEqual({ ok: true, cambiado: false, usuarioId: sesion.usuario.id });

    const inexistente = await promoverAdmin(
      baseDatos,
      { ahora: () => new Date() },
      'nadie@auditoria.prueba.test',
    );
    expect(inexistente).toEqual({ ok: false, motivo: 'no_encontrado' });

    const auditoria = await prueba.pool.query<{ total: string }>(
      `SELECT count(*) AS total FROM audit.audit_logs
        WHERE accion = 'admin.rol_concedido' AND entidad_id = $1`,
      [sesion.usuario.id],
    );
    expect(Number(auditoria.rows[0]?.total)).toBe(1);

    const perfil = await prueba.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(perfil.statusCode).toBe(200);
    expect(perfil.json<{ usuario: { rol: string } }>().usuario.rol).toBe('admin');
  });

  it('responde 200 paginada por cursor sin repetir registros', async () => {
    const sesion = await crearAdmin('paginacion@auditoria.prueba.test');
    const sembradas = await sembrarAuditoria(5);

    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    for (;;) {
      const url: string = `/api/v1/admin/audit-logs${RANGO}&limite=2${
        cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      }`;
      const respuesta = await prueba.app.inject({
        method: 'GET',
        url,
        headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      });
      if (respuesta.statusCode !== 200) throw new Error(`la página falló: ${respuesta.body}`);
      const cuerpo = respuesta.json<RespuestaPaginada>();
      expect(cuerpo.registros.length).toBeLessThanOrEqual(2);
      for (const registro of cuerpo.registros) {
        expect(registro.accion).toBe('auth.registro');
        expect(registro.actorTipo).toBe('sistema');
        vistos.push(registro.id);
      }
      paginas += 1;
      cursor = cuerpo.cursorSiguiente;
      if (!cursor) break;
      if (paginas > 5) throw new Error('la paginación no termina');
    }

    expect(paginas).toBe(3);
    expect(new Set(vistos).size).toBe(5);
    expect(vistos.slice().sort()).toEqual(sembradas.slice().sort());

    // La primera página va del momento más reciente hacia atrás.
    const primeraPagina = await prueba.app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs${RANGO}&limite=2`,
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    const cuerpo = primeraPagina.json<RespuestaPaginada>();
    expect(cuerpo.registros.length).toBe(2);
    expect(cuerpo.registros[0]!.creadoEn >= cuerpo.registros[1]!.creadoEn).toBe(true);
  });

  it('la consulta concedida se audita a sí misma', async () => {
    const sesion = await crearAdmin('autoauditoria@auditoria.prueba.test');
    const contar = () =>
      prueba.pool
        .query<{ total: string }>(
          `SELECT count(*) AS total FROM audit.audit_logs
            WHERE accion = 'admin.consulta_auditoria' AND detalle->>'resultado' = 'concedida'`,
        )
        .then((r) => Number(r.rows[0]?.total));
    const antes = await contar();
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs${RANGO}`,
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(200);
    const despues = await contar();
    expect(despues).toBeGreaterThan(antes);
  });

  it('el límite fuera de 1..200 responde 422 por campo', async () => {
    const sesion = await crearAdmin('limite@auditoria.prueba.test');
    for (const limite of ['0', '201', 'abc']) {
      const respuesta = await prueba.app.inject({
        method: 'GET',
        url: `/api/v1/admin/audit-logs${RANGO}&limite=${limite}`,
        headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
      });
      expect(respuesta.statusCode).toBe(422);
      expect(respuesta.json<{ campos?: Array<{ campo: string }> }>().campos?.[0]?.campo).toBe(
        'limite',
      );
    }
  });

  it('el cursor que no es válido responde 400', async () => {
    const sesion = await crearAdmin('cursor@auditoria.prueba.test');
    const respuesta = await prueba.app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit-logs${RANGO}&cursor=esto-no-es-un-cursor`,
      headers: cabecerasAutenticadas(sesion.sesion, sesion.csrf),
    });
    expect(respuesta.statusCode).toBe(400);
    expect(respuesta.headers['content-type']).toContain('application/problem+json');
  });
});
