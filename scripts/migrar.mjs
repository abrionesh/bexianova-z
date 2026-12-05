// Aplica las migraciones pendientes con node-pg-migrate (política expandir-migrar-contraer).
// Uso: npm run migrar — lee DATABASE_URL del entorno o de .env.
import { join } from 'node:path';
import process from 'node:process';
import { runner } from 'node-pg-migrate';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    'Falta DATABASE_URL. Copia .env.example a .env (make instalar) o exporta la variable.',
  );
  process.exit(1);
}

await runner({
  databaseUrl: url,
  dir: join(import.meta.dirname, '..', 'infra', 'migraciones'),
  direction: 'up',
  migrationsTable: 'schema_migrations',
  verbose: true,
});
