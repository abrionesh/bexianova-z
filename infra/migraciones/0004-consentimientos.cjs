// Migración 0004 · identity.consent_records (anexo C.1): evidencia de
// consentimiento append-only. Los permisos de UPDATE y DELETE se revocan
// (anexo C.1); el endurecimiento con trigger llega con su tarea. En el
// Sprint 1 solo se registra la concesión del esencial en el alta.
exports.up = (pgm) => {
  pgm.createTable(
    { schema: 'identity', name: 'consent_records' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      user_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      consentimiento: { type: 'text', notNull: true },
      version_texto: { type: 'text', notNull: true },
      texto_sha256: { type: 'char(64)', notNull: true },
      accion: { type: 'text', notNull: true },
      ip: { type: 'inet' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
    {
      constraints: [
        "CHECK (consentimiento IN ('esencial_contrato', 'mejora_tono', 'emails_no_transaccionales'))",
        "CHECK (accion IN ('concedido', 'retirado'))",
      ],
    },
  );
  pgm.createIndex({ schema: 'identity', name: 'consent_records' }, 'user_id');

  // Append-only: nadie actualiza ni borra evidencia de consentimiento.
  pgm.sql('REVOKE UPDATE, DELETE ON identity.consent_records FROM PUBLIC');
};

exports.down = (pgm) => {
  pgm.sql('GRANT UPDATE, DELETE ON identity.consent_records TO PUBLIC');
  pgm.dropTable({ schema: 'identity', name: 'consent_records' });
};
