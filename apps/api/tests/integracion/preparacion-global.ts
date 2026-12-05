// Preparación global de integración: arranca un PostgreSQL 16 embebido
// (efímero, sin Docker y sin gasto), aplica las migraciones y lo deja
// listo. El teardown lo detiene y borra los datos.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { PUERTO_PG_PRUEBAS, URL_BASE_DATOS_PRUEBAS } from './constantes.js';

const raiz = join(fileURLToPath(import.meta.url), '..', '..', '..', '..', '..');
const migraciones = join(raiz, 'infra', 'migraciones');
const directorioDatos = join(raiz, '.cache', 'pg-integracion');

export default async function preparar() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  // Idempotente: una ejecución abortada no puede dejar el directorio sucio.
  await rm(directorioDatos, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    user: 'bexia',
    password: 'bexia',
    port: PUERTO_PG_PRUEBAS,
    persistent: false,
    databaseDir: directorioDatos,
    // El paquete fuerza --lc-messages=en_US.UTF-8, que no existe en todos
    // los entornos (p. ej. el sandbox); con C los mensajes de arranque son
    // en inglés y la detección de «ready» del paquete sigue funcionando.
    initdbFlags: ['--lc-messages=C'],
  });
  await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase('bexia_prueba');
  } catch {
    // Ya existía de una ejecución previa en la misma sesión.
  }

  await runner({
    databaseUrl: URL_BASE_DATOS_PRUEBAS,
    dir: migraciones,
    direction: 'up',
    migrationsTable: 'schema_migrations',
  });

  return async () => {
    await pg.stop();
  };
}
