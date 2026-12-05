// Migración 0006 · rol de administración (tabla 24 del informe técnico).
// Expandir: el rol nace en 'usuario' para todos; el cambio de rol exige
// auditoría (anexo C.1), así que la concesión pasa por el helper promoverAdmin
// y su acción 'admin.rol_concedido' del catálogo RN-11.
exports.up = (pgm) => {
  pgm.addColumn(
    { schema: 'identity', name: 'users' },
    {
      rol: {
        type: 'text',
        notNull: true,
        default: 'usuario',
        constraints: ["CHECK (rol IN ('usuario', 'admin'))"],
      },
    },
  );
};

exports.down = (pgm) => {
  pgm.dropColumn({ schema: 'identity', name: 'users' }, 'rol');
};
