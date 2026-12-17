// Migración 0007 · business.perfiles y business.analisis_trabajos (fase 2,
// BEX-010 a BEX-016). El esquema business nace aquí (ADR-011: cada sprint
// crea las tablas de su módulo) y todo se borra en cascada con la cuenta
// (ADR-009: los datos del negocio y de la web analizada se borran físicamente
// al borrar la cuenta). RN-12 (web única activa) se materializa en este hito
// como «un trabajo de análisis activo por usuario» mediante índice único
// parcial; la deduplicación por hash de URL (CL-14) se apoya en el índice
// (hash_url, created_at).
exports.up = (pgm) => {
  pgm.createSchema('business');

  pgm.createTable(
    { schema: 'business', name: 'perfiles' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      usuario_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      origen: { type: 'text', notNull: true },
      nombre: { type: 'text' },
      sector: { type: 'text' },
      servicios: { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
      tono: { type: 'text' },
      idioma: { type: 'text' },
      idioma_confirmado: { type: 'boolean', notNull: true, default: false },
      confirmado_at: { type: 'timestamptz' },
      detalles: { type: 'jsonb', notNull: true, default: pgm.func("'{}'::jsonb") },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
    {
      constraints: ["CHECK (origen IN ('analisis', 'manual'))"],
    },
  );
  pgm.createIndex({ schema: 'business', name: 'perfiles' }, 'usuario_id');

  pgm.createTable(
    { schema: 'business', name: 'analisis_trabajos' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      usuario_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      url: { type: 'text', notNull: true },
      url_normalizada: { type: 'text', notNull: true },
      hash_url: { type: 'text', notNull: true },
      estado: { type: 'text', notNull: true },
      tipo_fallo: { type: 'text' },
      detalle_fallo: { type: 'text' },
      perfil_id: {
        type: 'uuid',
        references: { schema: 'business', name: 'perfiles', onDelete: 'SET NULL' },
      },
      paginas: { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
      avisos: { type: 'jsonb', notNull: true, default: pgm.func("'[]'::jsonb") },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      terminado_at: { type: 'timestamptz' },
      duracion_ms: { type: 'integer' },
    },
    {
      constraints: [
        "CHECK (estado IN ('pendiente', 'ejecutando', 'completado', 'fallido'))",
        "CHECK (tipo_fallo IS NULL OR estado = 'fallido')",
      ],
    },
  );
  pgm.createIndex({ schema: 'business', name: 'analisis_trabajos' }, 'usuario_id');
  pgm.createIndex({ schema: 'business', name: 'analisis_trabajos' }, ['hash_url', 'created_at']);
  pgm.createIndex({ schema: 'business', name: 'analisis_trabajos' }, 'usuario_id', {
    name: 'uq_negocios_trabajo_activo_por_usuario',
    unique: true,
    where: "estado IN ('pendiente', 'ejecutando')",
  });
};

exports.down = (pgm) => {
  pgm.dropTable({ schema: 'business', name: 'analisis_trabajos' });
  pgm.dropTable({ schema: 'business', name: 'perfiles' });
  pgm.dropSchema('business');
};
