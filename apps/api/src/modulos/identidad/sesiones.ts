// Sesiones de servidor (ADR-005, PT-S1-U07): cookie opaca httpOnly cuyo
// valor en claro nunca se almacena ni se registra; el CSRF usa doble envío
// (cookie legible + cabecera) validado contra el hash persistido.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { crearHashSha256 } from '@bexia/adaptadores';
import type { PuertoConsultaSql, PuertoReloj } from '@bexia/compartido';

export const COOKIE_SESION = 'bexia_sesion';
export const COOKIE_CSRF = 'bexia_csrf';

export const DURACION_SESION_ABSOLUTA_MS = 7 * 24 * 3_600_000;
export const DURACION_SESION_INACTIVIDAD_MS = 24 * 3_600_000;

export interface UsuarioDeSesion {
  id: string;
  email: string;
  estado: string;
  rol: string;
  nombre: string | null;
  locale: string;
  emailVerificadoAt: Date | null;
}

export interface SesionVigente {
  id: string;
  csrfTokenHash: string;
  usuario: UsuarioDeSesion;
}

interface FilaSesion {
  id: string;
  csrf_token_hash: string;
  revoked_at: Date | null;
  sesion_estado: string;
  absolute_expires_at: Date;
  idle_expires_at: Date;
  user_id: string;
  email: string;
  estado: string;
  rol: string;
  nombre: string | null;
  locale: string;
  email_verificado_at: Date | null;
}

export async function crearSesion(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  sesion: {
    usuarioId: string;
    tokenClaro: string;
    csrfClaro: string;
    ip?: string;
    agente?: string;
  },
): Promise<void> {
  const ahora = reloj.ahora();
  await baseDatos.query(
    `INSERT INTO identity.sessions
       (user_id, token_hash, csrf_token_hash, ip, user_agent,
        absolute_expires_at, idle_expires_at, estado)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'activa')`,
    [
      sesion.usuarioId,
      crearHashSha256(sesion.tokenClaro),
      crearHashSha256(sesion.csrfClaro),
      sesion.ip ?? null,
      sesion.agente ?? null,
      new Date(ahora.getTime() + DURACION_SESION_ABSOLUTA_MS),
      new Date(ahora.getTime() + DURACION_SESION_INACTIVIDAD_MS),
    ],
  );
}

/**
 * Valida la sesión de la petición contra la base de datos: existencia,
 * revocación y caducidades absoluta (7 días) y de inactividad (24 horas).
 * Renueva la ventana de inactividad en cada uso.
 */
export async function sesionDesdePeticion(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  peticion: FastifyRequest,
): Promise<SesionVigente | null> {
  const claro = peticion.cookies[COOKIE_SESION];
  if (!claro) return null;
  const { rows } = await baseDatos.query<FilaSesion>(
    `SELECT s.id, s.csrf_token_hash, s.revoked_at, s.estado AS sesion_estado,
            s.absolute_expires_at, s.idle_expires_at, s.user_id,
            u.email, u.estado, u.rol, u.nombre, u.locale, u.email_verificado_at
     FROM identity.sessions s
     JOIN identity.users u ON u.id = s.user_id
     WHERE s.token_hash = $1`,
    [crearHashSha256(claro)],
  );
  const fila = rows[0];
  if (!fila) return null;
  if (fila.revoked_at !== null || fila.sesion_estado !== 'activa') return null;
  const ahora = reloj.ahora();
  if (fila.absolute_expires_at.getTime() <= ahora.getTime()) return null;
  if (fila.idle_expires_at.getTime() <= ahora.getTime()) return null;

  await baseDatos.query(
    `UPDATE identity.sessions SET last_seen_at = $1, idle_expires_at = $2 WHERE id = $3`,
    [ahora, new Date(ahora.getTime() + DURACION_SESION_INACTIVIDAD_MS), fila.id],
  );

  return {
    id: fila.id,
    csrfTokenHash: fila.csrf_token_hash,
    usuario: {
      id: fila.user_id,
      email: fila.email,
      estado: fila.estado,
      rol: fila.rol,
      nombre: fila.nombre,
      locale: fila.locale,
      emailVerificadoAt: fila.email_verificado_at,
    },
  };
}

export function fijarCookies(
  respuesta: FastifyReply,
  tokens: { sesionClaro: string; csrfClaro: string },
  entorno: 'desarrollo' | 'prueba' | 'produccion',
): void {
  const comunes = { path: '/', sameSite: 'lax', secure: entorno === 'produccion' } as const;
  respuesta.setCookie(COOKIE_SESION, tokens.sesionClaro, { ...comunes, httpOnly: true });
  respuesta.setCookie(COOKIE_CSRF, tokens.csrfClaro, { ...comunes, httpOnly: false });
}

export function limpiarCookies(respuesta: FastifyReply): void {
  respuesta.clearCookie(COOKIE_SESION, { path: '/' });
  respuesta.clearCookie(COOKIE_CSRF, { path: '/' });
}

/** CSRF de doble envío: la cabecera debe corresponder con el hash persistido. */
export function csrfValido(peticion: FastifyRequest, sesion: SesionVigente): boolean {
  const cabecera = peticion.headers['x-csrf-token'];
  const claro = Array.isArray(cabecera) ? cabecera[0] : cabecera;
  return typeof claro === 'string' && crearHashSha256(claro) === sesion.csrfTokenHash;
}

export async function revocarSesion(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  sesionId: string,
): Promise<boolean> {
  const { rows } = await baseDatos.query<{ id: string }>(
    `UPDATE identity.sessions SET revoked_at = $1, estado = 'revocada'
     WHERE id = $2 AND revoked_at IS NULL RETURNING id`,
    [reloj.ahora(), sesionId],
  );
  return rows.length === 1;
}

/** Revocación total: al restablecer la contraseña (regla R6). */
export async function revocarSesionesDeUsuario(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  usuarioId: string,
): Promise<void> {
  await baseDatos.query(
    `UPDATE identity.sessions SET revoked_at = $1, estado = 'revocada'
     WHERE user_id = $2 AND revoked_at IS NULL`,
    [reloj.ahora(), usuarioId],
  );
}

export interface SesionListable {
  id: string;
  creadaAt: Date;
  ultimaVistaAt: Date;
  expiraAt: Date;
  ip: string | null;
  agente: string | null;
  estado: string;
  actual: boolean;
}

export async function listarSesiones(
  baseDatos: PuertoConsultaSql,
  usuarioId: string,
): Promise<SesionListable[]> {
  const { rows } = await baseDatos.query<{
    id: string;
    created_at: Date;
    last_seen_at: Date;
    absolute_expires_at: Date;
    ip: string | null;
    user_agent: string | null;
    estado: string;
  }>(
    `SELECT id, created_at, last_seen_at, absolute_expires_at, ip, user_agent, estado
     FROM identity.sessions
     WHERE user_id = $1 AND estado = 'activa' AND revoked_at IS NULL
     ORDER BY created_at DESC`,
    [usuarioId],
  );
  return rows.map((f) => ({
    id: f.id,
    creadaAt: f.created_at,
    ultimaVistaAt: f.last_seen_at,
    expiraAt: f.absolute_expires_at,
    ip: f.ip,
    agente: f.user_agent,
    estado: f.estado,
    actual: false,
  }));
}
