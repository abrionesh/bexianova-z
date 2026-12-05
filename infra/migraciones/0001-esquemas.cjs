// Migración 0001 · esquemas y extensión citext (anexo C.1).
// Política expandir-migrar-contraer: los esquemas nacen vacíos y las tablas
// llegan con su módulo en migraciones posteriores.
exports.up = (pgm) => {
  pgm.createExtension('citext');
  pgm.createSchema('identity');
  pgm.createSchema('audit');
};

exports.down = (pgm) => {
  pgm.dropSchema('audit');
  pgm.dropSchema('identity');
  pgm.dropExtension('citext');
};
