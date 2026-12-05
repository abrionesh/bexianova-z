// Auditoría (anexo C.1): el actor no lleva clave foránea para sobrevivir a la
// purga de la cuenta; el detalle es jsonb sin datos personales. Catálogo
// cerrado RN-11: cada acción nueva exige tocar esta lista y su documentación.
import type { PuertoConsultaSql, PuertoReloj } from '@bexia/compartido';

export const ACCIONES_AUDIT = [
  'auth.registro',
  'auth.verificacion_email',
  'auth.login',
  'auth.login_fallido',
  'auth.logout',
  'auth.recuperacion_solicitada',
  'auth.contrasena_restablecida',
  'auth.sesion_revocada',
  'auth.perfil_actualizado',
  'sistema.email_fallido',
  'admin.consulta_auditoria',
  'admin.rol_concedido',
] as const;

export type AccionAuditoria = (typeof ACCIONES_AUDIT)[number];

export interface EventoAuditoria {
  accion: AccionAuditoria;
  actorTipo: 'usuario' | 'anonimo' | 'sistema';
  actorId?: string;
  entidadTipo?: string;
  entidadId?: string;
  /** Sin datos personales: identificadores y resultados, nunca emails ni textos. */
  detalle?: Record<string, unknown>;
  ip?: string;
}

export async function auditar(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  evento: EventoAuditoria,
): Promise<void> {
  await baseDatos.query(
    `INSERT INTO audit.audit_logs
       (actor_id, actor_tipo, accion, entidad_tipo, entidad_id, detalle, ip, created_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
    [
      evento.actorId ?? null,
      evento.actorTipo,
      evento.accion,
      evento.entidadTipo ?? null,
      evento.entidadId ?? null,
      evento.detalle ? JSON.stringify(evento.detalle) : null,
      evento.ip ?? null,
      reloj.ahora(),
    ],
  );
}
