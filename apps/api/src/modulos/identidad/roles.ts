// Concesión del rol de administración (tabla 24 del informe técnico): fuera de
// banda, sin endpoint — un script del repositorio la invoca. El cambio de rol
// exige auditoría (anexo C.1): cada concesión efectiva deja
// 'admin.rol_concedido' del catálogo RN-11.
import { normalizarEmail } from '@bexia/dominio';
import type { PuertoConsultaSql, PuertoReloj } from '@bexia/compartido';
import { auditar } from './auditoria.js';

export type ResultadoPromocion =
  | { ok: true; cambiado: boolean; usuarioId: string }
  | { ok: false; motivo: 'no_encontrado' | 'borrado_pendiente' };

/**
 * Concede el rol de administración al email indicado (citext: variantes del
 * email resuelven a la misma cuenta). Si ya lo tenía, no hay cambio ni
 * auditoría; el resultado siempre es informativo, nunca un error de dominio.
 */
export async function promoverAdmin(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  emailBruto: string,
): Promise<ResultadoPromocion> {
  const email = normalizarEmail(emailBruto);
  const { rows } = await baseDatos.query<{ id: string; estado: string }>(
    `UPDATE identity.users
        SET rol = 'admin'
      WHERE email = $1
        AND deleted_at IS NULL
        AND estado <> 'borrado_pendiente'
        AND rol = 'usuario'
      RETURNING id, estado`,
    [email],
  );
  const fila = rows[0];
  if (!fila) {
    // Distinguir «ya era admin» de «no existe» para dar el mensaje justo.
    const existente = await baseDatos.query<{ id: string; estado: string; rol: string }>(
      `SELECT id, estado, rol FROM identity.users WHERE email = $1`,
      [email],
    );
    const usuario = existente.rows[0];
    if (!usuario) return { ok: false, motivo: 'no_encontrado' };
    if (usuario.estado === 'borrado_pendiente') {
      return { ok: false, motivo: 'borrado_pendiente' };
    }
    return { ok: true, cambiado: false, usuarioId: usuario.id };
  }
  await auditar(baseDatos, reloj, {
    accion: 'admin.rol_concedido',
    actorTipo: 'sistema',
    entidadTipo: 'usuario',
    entidadId: fila.id,
    detalle: { resultado: 'concedido', origen: 'provisionamiento' },
  });
  return { ok: true, cambiado: true, usuarioId: fila.id };
}
