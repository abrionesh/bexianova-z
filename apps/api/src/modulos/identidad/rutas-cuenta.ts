// Endpoints de cuenta del anexo C.2: perfil (GET y PATCH /api/v1/me),
// sesiones propias (listar y revocar), consentimientos con evidencia y
// consulta de auditoría de administración. RN-10: una sesión solo toca
// recursos de su propio usuario.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PuertoClienteBaseDatos } from '@bexia/compartido';
import { normalizarEmail, validarEmail } from '@bexia/dominio';
import { enviarProblema, problemaCampos, problemaOperacion } from '../compartido/problemas.js';
import { auditar } from './auditoria.js';
import { csrfValido, listarSesiones, revocarSesion, type SesionListable } from './sesiones.js';
import { exigirSesion, vistaUsuario, type DependenciasIdentidad } from './comunes.js';

const CuerpoPerfil = z.object({
  nombre: z.string().trim().min(1, 'El nombre no puede estar vacío.').max(120).optional(),
  locale: z.string().min(2).max(10).optional(),
  email: z.string().min(1, 'El email es obligatorio.').optional(),
});

/** Catálogo cerrado de consentimientos del anexo C.1. */
const CATALOGO_CONSENTIMIENTOS = [
  'esencial_contrato',
  'mejora_tono',
  'emails_no_transaccionales',
] as const;

const DIAS_MAXIMO_CONSULTA_AUDITORIA = 90;
const LIMITE_DEFECTO_AUDITORIA = 50;
const LIMITE_MAXIMO_AUDITORIA = 200;

interface FilaAuditoria {
  id: string;
  actor_id: string | null;
  actor_tipo: string;
  accion: string;
  entidad_tipo: string | null;
  entidad_id: string | null;
  detalle: Record<string, unknown> | null;
  ip: string | null;
  correlation_id: string | null;
  created_at: Date;
}

/** Cursor opaco de paginación: momento e id del último registro entregado. */
function codificarCursor(creadoEn: Date, id: string): string {
  return Buffer.from(`${creadoEn.toISOString()}|${id}`, 'utf8').toString('base64');
}

function decodificarCursor(cursor: string): { creadoEn: Date; id: string } | null {
  try {
    const [iso, id] = Buffer.from(cursor, 'base64').toString('utf8').split('|');
    if (!iso || !id) return null;
    const creadoEn = new Date(iso);
    if (
      Number.isNaN(creadoEn.getTime()) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      return null;
    }
    return { creadoEn, id };
  } catch {
    return null;
  }
}

export function registrarRutasCuenta(app: FastifyInstance, dep: DependenciasIdentidad): void {
  app.get('/api/v1/me', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    return respuesta.code(200).send({ usuario: vistaUsuario(sesion.usuario) });
  });

  app.patch('/api/v1/me', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    if (!csrfValido(peticion, sesion)) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Falta el token CSRF o no es válido; recarga la página e inténtalo de nuevo.',
          peticion.url,
        ),
      );
    }
    // R6: acción sensible; exige cuenta verificada (403 en pendiente o borrado_pendiente).
    if (sesion.usuario.estado !== 'activo') {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Cuenta sin verificar',
          'Verifica tu email antes de cambiar tu perfil.',
          peticion.url,
        ),
      );
    }
    const entrada = CuerpoPerfil.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(
        respuesta,
        problemaCampos(
          entrada.error.issues.map((i) => ({
            campo: i.path.join('.') || 'entrada',
            mensaje: i.message,
          })),
          peticion.url,
        ),
      );
    }
    const datos = entrada.data;
    const ahora = dep.reloj.ahora();

    let requiereReverificacion = false;
    let avisoEmail: string | undefined;
    if (datos.email !== undefined) {
      const email = validarEmail(normalizarEmail(datos.email));
      if (!email.ok) {
        return enviarProblema(
          respuesta,
          problemaCampos([{ campo: 'email', mensaje: email.error.message }], peticion.url),
        );
      }
      if (email.valor !== sesion.usuario.email) {
        try {
          await dep.baseDatos.query(`UPDATE identity.users SET email = $1 WHERE id = $2`, [
            email.valor,
            sesion.usuario.id,
          ]);
          requiereReverificacion = true;
        } catch (error) {
          if (
            error instanceof Error &&
            'code' in error &&
            (error as { code?: unknown }).code === '23505'
          ) {
            return enviarProblema(
              respuesta,
              problemaOperacion(
                409,
                'Email en uso',
                'Ya existe una cuenta con ese email.',
                peticion.url,
              ),
            );
          }
          throw error;
        }
        // El cambio de email exige re-verificación (anexo C.2, regla R6).
        await dep.baseDatos.query(
          `UPDATE identity.users SET estado = 'pendiente', email_verificado_at = NULL WHERE id = $1`,
          [sesion.usuario.id],
        );
        const token = await dep.generadorTokens.generar();
        await enTransaccionCliente(dep, async (cliente) => {
          await cliente.query(
            `UPDATE identity.email_verifications SET expires_at = $1
             WHERE user_id = $2 AND used_at IS NULL AND expires_at > $1`,
            [ahora, sesion.usuario.id],
          );
          await cliente.query(
            `INSERT INTO identity.email_verifications (user_id, token_hash, expires_at)
             VALUES ($1, $2, $3)`,
            [sesion.usuario.id, token.hash, new Date(ahora.getTime() + 24 * 3_600_000)],
          );
        });
        try {
          await dep.enviadorEmails.enviar(
            email.valor,
            'Verifica tu nuevo email de BexIA',
            `Abre este enlace para verificar tu nuevo email (caduca en 24 horas):\n${dep.urlApp}/verificar?token=${token.claro}`,
          );
        } catch {
          avisoEmail =
            'Guardamos el email, pero no pudimos enviar la verificación; pide el reenvío en unos minutos.';
          await auditar(dep.baseDatos, dep.reloj, {
            accion: 'sistema.email_fallido',
            actorTipo: 'sistema',
            entidadTipo: 'usuario',
            entidadId: sesion.usuario.id,
            detalle: { flujo: 'cambio_email' },
          });
        }
      }
    }
    if (datos.nombre !== undefined || datos.locale !== undefined) {
      await dep.baseDatos.query(
        `UPDATE identity.users SET nombre = COALESCE($1, nombre), locale = COALESCE($2, locale) WHERE id = $3`,
        [datos.nombre ?? null, datos.locale ?? null, sesion.usuario.id],
      );
    }
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.perfil_actualizado',
      actorTipo: 'usuario',
      actorId: sesion.usuario.id,
      entidadTipo: 'usuario',
      entidadId: sesion.usuario.id,
      ip: peticion.ip,
    });
    const { rows } = await dep.baseDatos.query<{
      id: string;
      email: string;
      estado: string;
      nombre: string | null;
      locale: string;
      email_verificado_at: Date | null;
    }>(
      'SELECT id, email, estado, nombre, locale, email_verificado_at FROM identity.users WHERE id = $1',
      [sesion.usuario.id],
    );
    const usuario = rows[0]!;
    return respuesta.code(200).send({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        estado: usuario.estado,
        nombre: usuario.nombre,
        locale: usuario.locale,
        email_verificado_at: usuario.email_verificado_at,
      },
      aviso_email: avisoEmail,
      requiere_reverificacion: requiereReverificacion,
    });
  });

  app.get('/api/v1/me/sessions', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    const sesiones: SesionListable[] = await listarSesiones(dep.baseDatos, sesion.usuario.id);
    return respuesta.code(200).send({
      sesiones: sesiones.map((s) => ({ ...s, actual: s.id === sesion.id })),
    });
  });

  app.delete('/api/v1/me/sessions/:id', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    if (!csrfValido(peticion, sesion)) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Falta el token CSRF o no es válido; recarga la página e inténtalo de nuevo.',
          peticion.url,
        ),
      );
    }
    const { id } = peticion.params as { id: string };
    const { rows } = await dep.baseDatos.query<{ user_id: string }>(
      'SELECT user_id FROM identity.sessions WHERE id = $1',
      [id],
    );
    const objetivo = rows[0];
    if (!objetivo) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          404,
          'Sesión no encontrada',
          'Esa sesión no existe o ya fue revocada.',
          peticion.url,
        ),
      );
    }
    // RN-10: sesión ajena.
    if (objetivo.user_id !== sesion.usuario.id) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Esa sesión no pertenece a tu cuenta.',
          peticion.url,
        ),
      );
    }
    await revocarSesion(dep.baseDatos, dep.reloj, id);
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.sesion_revocada',
      actorTipo: 'usuario',
      actorId: sesion.usuario.id,
      entidadTipo: 'sesion',
      entidadId: id,
      ip: peticion.ip,
    });
    return respuesta.code(204).send();
  });

  app.get('/api/v1/me/consents', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    const { rows } = await dep.baseDatos.query<{
      consentimiento: string;
      version_texto: string;
      texto_sha256: string;
      accion: string;
      created_at: Date;
    }>(
      `SELECT consentimiento, version_texto, texto_sha256, accion, created_at
     FROM identity.consent_records WHERE user_id = $1 ORDER BY created_at ASC`,
      [sesion.usuario.id],
    );
    const lista = CATALOGO_CONSENTIMIENTOS.map((nombre) => {
      const ultima = rows.filter((r) => r.consentimiento === nombre).at(-1);
      return {
        consentimiento: nombre,
        concedido: ultima?.accion === 'concedido',
        evidencia: ultima
          ? {
              version_texto: ultima.version_texto,
              texto_sha256: ultima.texto_sha256,
              registrado_at: ultima.created_at,
            }
          : null,
      };
    });
    return respuesta.code(200).send({ consentimientos: lista });
  });

  app.get('/api/v1/admin/audit-logs', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    const consulta = peticion.query as { desde?: string; hasta?: string };
    const fechaDesde = Date.parse(consulta.desde ?? '');
    const fechaHasta = Date.parse(consulta.hasta ?? '');
    if (Number.isNaN(fechaDesde) || Number.isNaN(fechaHasta)) {
      return enviarProblema(
        respuesta,
        problemaCampos(
          [
            ...(Number.isNaN(fechaDesde)
              ? [{ campo: 'desde', mensaje: 'La fecha desde no es válida (formato ISO 8601).' }]
              : []),
            ...(Number.isNaN(fechaHasta)
              ? [{ campo: 'hasta', mensaje: 'La fecha hasta no es válida (formato ISO 8601).' }]
              : []),
          ],
          peticion.url,
          422,
        ),
      );
    }
    const rangoMs = fechaHasta - fechaDesde;
    if (rangoMs < 0 || rangoMs > DIAS_MAXIMO_CONSULTA_AUDITORIA * 24 * 3_600_000) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          400,
          'Rango no válido',
          'El rango de fechas no puede superar 90 días ni ser invertido.',
          peticion.url,
        ),
      );
    }
    // Sin rol, todo intento se audita y se deniega (PT-S1-I04/I06).
    if (sesion.usuario.rol !== 'admin') {
      await auditar(dep.baseDatos, dep.reloj, {
        accion: 'admin.consulta_auditoria',
        actorTipo: 'usuario',
        actorId: sesion.usuario.id,
        entidadTipo: 'consulta_auditoria',
        detalle: { resultado: 'denegada_sin_rol' },
        ip: peticion.ip,
      });
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Esta consulta exige el rol de administración; tu intento ha quedado registrado.',
          peticion.url,
        ),
      );
    }

    const consultaPaginada = peticion.query as { limite?: string; cursor?: string };
    let limite = LIMITE_DEFECTO_AUDITORIA;
    if (consultaPaginada.limite !== undefined) {
      const numero = Number(consultaPaginada.limite);
      if (!Number.isInteger(numero) || numero < 1 || numero > LIMITE_MAXIMO_AUDITORIA) {
        return enviarProblema(
          respuesta,
          problemaCampos(
            [
              {
                campo: 'limite',
                mensaje: `El límite debe ser un entero entre 1 y ${LIMITE_MAXIMO_AUDITORIA}.`,
              },
            ],
            peticion.url,
            422,
          ),
        );
      }
      limite = numero;
    }
    const cursor = consultaPaginada.cursor ? decodificarCursor(consultaPaginada.cursor) : null;
    if (consultaPaginada.cursor && !cursor) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          400,
          'Cursor no válido',
          'El cursor de paginación no es válido; vuelve a empezar la consulta.',
          peticion.url,
        ),
      );
    }

    // Paginación por conjunto de claves sobre (created_at, id): orden estable
    // y sin saltos aunque entren registros nuevos durante el recorrido.
    const { rows } = await dep.baseDatos.query<FilaAuditoria>(
      `SELECT id, actor_id, actor_tipo, accion, entidad_tipo, entidad_id,
              detalle, ip, correlation_id, created_at
         FROM audit.audit_logs
        WHERE created_at >= $1 AND created_at <= $2
          AND ($3::timestamptz IS NULL OR ROW(created_at, id) < ROW($3::timestamptz, $4::uuid))
        ORDER BY created_at DESC, id DESC
        LIMIT $5`,
      [
        new Date(fechaDesde),
        new Date(fechaHasta),
        cursor?.creadoEn ?? null,
        cursor?.id ?? null,
        limite + 1,
      ],
    );
    const haySiguiente = rows.length > limite;
    const pagina = rows.slice(0, limite);
    const ultimo = pagina.at(-1);
    const cursorSiguiente =
      haySiguiente && ultimo ? codificarCursor(ultimo.created_at, ultimo.id) : null;

    // La consulta se audita a sí misma, con el resultado concedido (anexo C.2);
    // al auditar después de leer, el registro queda para las consultas futuras.
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'admin.consulta_auditoria',
      actorTipo: 'usuario',
      actorId: sesion.usuario.id,
      entidadTipo: 'consulta_auditoria',
      detalle: {
        resultado: 'concedida',
        desde: new Date(fechaDesde).toISOString(),
        hasta: new Date(fechaHasta).toISOString(),
        limite,
      },
      ip: peticion.ip,
    });

    return respuesta.code(200).send({
      registros: pagina.map((fila) => ({
        id: fila.id,
        actorTipo: fila.actor_tipo,
        actorId: fila.actor_id,
        accion: fila.accion,
        entidadTipo: fila.entidad_tipo,
        entidadId: fila.entidad_id,
        detalle: fila.detalle,
        ip: fila.ip,
        correlationId: fila.correlation_id,
        creadoEn: fila.created_at,
      })),
      cursorSiguiente,
    });
  });
}

/** Transacción con rollback; igual que la de rutas-auth pero local a la cuenta. */
async function enTransaccionCliente<T>(
  dep: DependenciasIdentidad,
  trabajo: (cliente: PuertoClienteBaseDatos) => Promise<T>,
): Promise<T> {
  const cliente = await dep.baseDatos.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch {
      // La conexión ya estaba rota.
    }
    throw error;
  } finally {
    cliente.release();
  }
}
