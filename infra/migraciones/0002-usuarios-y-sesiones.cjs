// Migración 0002 · identity.users e identity.sessions (anexo C.1).
// users: el hash solo lo escriben los flujos de contraseña; el borrado lógico
// fija estado y deleted_at a la vez (trigger en su tarea del flujo).
// sessions: cookie opaca por hash; el valor en claro nunca se almacena.
exports.up = (pgm) => {
  pgm.createTable(
    { schema: 'identity', name: 'users' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      email: { type: 'citext', notNull: true, unique: true },
      password_hash: { type: 'text', notNull: true },
      estado: { type: 'text', notNull: true },
      email_verificado_at: { type: 'timestamptz' },
      password_changed_at: { type: 'timestamptz' },
      nombre: { type: 'text' },
      locale: { type: 'text', notNull: true, default: 'es-ES' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      deleted_at: { type: 'timestamptz' },
    },
    {
      constraints: ["CHECK (estado IN ('pendiente', 'activo', 'borrado_pendiente'))"],
    },
  );

  pgm.createTable(
    { schema: 'identity', name: 'sessions' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      user_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      token_hash: { type: 'text', notNull: true, unique: true },
      csrf_token_hash: { type: 'text', notNull: true },
      ip: { type: 'inet' },
      user_agent: { type: 'text' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      last_seen_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
      absolute_expires_at: { type: 'timestamptz', notNull: true },
      idle_expires_at: { type: 'timestamptz', notNull: true },
      revoked_at: { type: 'timestamptz' },
      estado: { type: 'text', notNull: true },
    },
    {
      constraints: ["CHECK (estado IN ('activa', 'revocada'))"],
    },
  );
  pgm.createIndex({ schema: 'identity', name: 'sessions' }, 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable({ schema: 'identity', name: 'sessions' });
  pgm.dropTable({ schema: 'identity', name: 'users' });
};
