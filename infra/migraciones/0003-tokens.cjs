// Migración 0003 · tokens de un solo uso (anexo C.1, ADR-012): verificación
// (24 horas) y restablecimiento (60 minutos); solo por hash, máximo tres
// vivos por usuario (regla R3), consumo atómico (regla R4, PT-S1-U09).
exports.up = (pgm) => {
  pgm.createTable(
    { schema: 'identity', name: 'password_resets' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      user_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      token_hash: { type: 'text', notNull: true, unique: true },
      expires_at: { type: 'timestamptz', notNull: true },
      used_at: { type: 'timestamptz' },
      used_ip: { type: 'inet' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
  );
  pgm.createIndex({ schema: 'identity', name: 'password_resets' }, 'user_id');

  pgm.createTable(
    { schema: 'identity', name: 'email_verifications' },
    {
      id: { type: 'uuid', notNull: true, default: pgm.func('gen_random_uuid()'), primaryKey: true },
      user_id: {
        type: 'uuid',
        notNull: true,
        references: { schema: 'identity', name: 'users', onDelete: 'CASCADE' },
      },
      token_hash: { type: 'text', notNull: true, unique: true },
      expires_at: { type: 'timestamptz', notNull: true },
      used_at: { type: 'timestamptz' },
      used_ip: { type: 'inet' },
      created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    },
  );
  pgm.createIndex({ schema: 'identity', name: 'email_verifications' }, 'user_id');
};

exports.down = (pgm) => {
  pgm.dropTable({ schema: 'identity', name: 'email_verifications' });
  pgm.dropTable({ schema: 'identity', name: 'password_resets' });
};
