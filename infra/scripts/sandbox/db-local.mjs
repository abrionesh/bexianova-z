// PostgreSQL embebido para desarrollo y pruebas en entornos sin Docker
// (por ejemplo, el sandbox). Arranca un PostgreSQL real en el puerto 5432,
// aplica las migraciones y lo deja corriendo hasta Ctrl+C. Sin gasto y sin
// nube: todo local.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import { runner } from 'node-pg-migrate';

// fileURLToPath devuelve la ruta del ARCHIVO: sin dirname, cada '..' baja
// desde el propio archivo y raiz acababa siendo infra/, no la raíz del repo.
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const migraciones = join(raiz, 'infra', 'migraciones');
const url = process.env.DATABASE_URL ?? 'postgresql://bexia:bexia@localhost:5432/bexia';

const { default: EmbeddedPostgres } = await import('embedded-postgres');
const pg = new EmbeddedPostgres({
  user: 'bexia',
  password: 'bexia',
  port: 5432,
  persistent: true,
  databaseDir: join(raiz, '.cache', 'pg'),
  // Ver preparacion-global.ts: entornos sin el locale en_US.UTF-8.
  initdbFlags: ['--lc-messages=C'],
});

await pg.initialise();
await pg.start();
try {
  await pg.createDatabase('bexia');
} catch {
  // La base ya existía de una ejecución anterior.
}

await runner({
  databaseUrl: url,
  dir: migraciones,
  direction: 'up',
  migrationsTable: 'schema_migrations',
  verbose: true,
});

console.log(`PostgreSQL listo en ${url} (Ctrl+C para detener)`);

const apagar = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', () => void apagar());
process.on('SIGTERM', () => void apagar());
