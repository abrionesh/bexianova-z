// Migración 0005 · auditoría y sanciones (anexo C.1). audit_logs: el actor
// sin clave foránea sobrevive a la purga de la cuenta; el catálogo de
// acciones (RN-11) se concreta con su tarea. rate_limits: persiste solo
// sanciones, no los 429 normales (escalado CL-05, T-S1-045).
exports.up = (pgm) => {
  pgm.createTable(
    { schema: 'audit', name: 'audit_logs' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      actor_id: { type: 'uuid' },
      actor_tipo: { type: 'text', notNull: true },
      accion: { type: 'text', notNull: true },
      entidad_tipo: { type: 'text' },
      entidad_id: { type: 'uuid' },
      detalle: { type: 'jsonb' },
      ip: { type: 'inet' },
      correlation_id: { type: 'uuid' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
  );
  pgm.createIndex({ schema: 'audit', name: 'audit_logs' }, 'created_at');
  pgm.createIndex({ schema: 'audit', name: 'audit_logs' }, ['entidad_tipo', 'entidad_id']);

  pgm.createTable(
    { schema: 'audit', name: 'rate_limits' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      clave: { type: 'text', notNull: true },
      grupo: { type: 'text', notNull: true },
      tipo: { type: 'text', notNull: true },
      motivo: { type: 'text' },
      iniciado_at: { type: 'timestamptz', notNull: true },
      expira_at: { type: 'timestamptz', notNull: true },
      creado_por: { type: 'text' },
    },
    {
      constraints: ["CHECK (tipo IN ('aviso', 'verificacion', 'bloqueo_temporal'))"],
    },
  );
  pgm.createIndex({ schema: 'audit', name: 'rate_limits' }, ['clave', 'grupo']);
};

exports.down = (pgm) => {
  pgm.dropTable({ schema: 'audit', name: 'rate_limits' });
  pgm.dropTable({ schema: 'audit', name: 'audit_logs' });
};
