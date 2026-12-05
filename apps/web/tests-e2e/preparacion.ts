// Preparación del recorrido E2E: PostgreSQL embebido nuevo, migraciones,
// la API en el 3000 (con CORS y bandeja del simulador) y la web en el 3001.
// Al terminar se desmonta todo el escenario.
import { spawn, type ChildProcess } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const AQUI = dirname(fileURLToPath(import.meta.url));
// tests-e2e → apps/web → apps → raíz del monorepo.
export const RAIZ = resolve(AQUI, '..', '..', '..');
export const API = 'http://localhost:3000';
export const WEB = 'http://localhost:3001';

const DIR_BASE = resolve(RAIZ, '.cache/pg-e2e');
const URL_BASE_DATOS = 'postgresql://bexia:bexia@localhost:54332/bexia_e2e';

interface PostgresEmbebido {
  initialise(): Promise<void>;
  start(): Promise<void>;
  createDatabase(nombre: string): Promise<void>;
  stop(): Promise<void>;
}

let pg: PostgresEmbebido | null = null;
let api: ChildProcess | null = null;
let web: ChildProcess | null = null;

async function esperarDisponible(url: string, intentos = 90): Promise<void> {
  for (let i = 0; i < intentos; i += 1) {
    try {
      const respuesta = await fetch(url);
      if (respuesta.ok) return;
    } catch {
      // todavía no escucha; reintentar
    }
    await new Promise((resolver) => setTimeout(resolver, 1000));
  }
  throw new Error(`el servicio no responde: ${url}`);
}

function parar(proceso: ChildProcess | null): void {
  if (!proceso || proceso.exitCode !== null) return;
  // Cada hijo nace detached y lidera su propio grupo: el SIGTERM al grupo
  // alcanza a npx, a next/tsx y a su servidor. Matar solo a npx deja al
  // next-server huérfano escuchando en el 3001 (la pasada siguiente reusa
  // un servidor viejo sin darse cuenta).
  try {
    if (proceso.pid) process.kill(-proceso.pid, 'SIGTERM');
  } catch {
    proceso.kill('SIGTERM');
  }
}

function rematar(proceso: ChildProcess | null): void {
  if (!proceso || proceso.exitCode !== null) return;
  try {
    if (proceso.pid) process.kill(-proceso.pid, 'SIGKILL');
  } catch {
    // ya se había muerto con el SIGTERM
  }
}

export default async function preparar(): Promise<() => Promise<void>> {
  await rm(DIR_BASE, { recursive: true, force: true });
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  pg = new EmbeddedPostgres({
    user: 'bexia',
    password: 'bexia',
    port: 54332,
    persistent: false,
    databaseDir: DIR_BASE,
    initdbFlags: ['--lc-messages=C'],
  });
  await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase('bexia_e2e');
  } catch {
    // ya existía de un arranque anterior del mismo directorio
  }
  await runner({
    databaseUrl: URL_BASE_DATOS,
    dir: resolve(RAIZ, 'infra/migraciones'),
    direction: 'up',
    migrationsTable: 'schema_migrations',
  });

  // Si algo falla a mitad del arranque, se desmonta lo ya levantado: el
  // teardown devuelto solo corre cuando el setup completa con éxito.
  try {
    const entornoApi: Record<string, string | undefined> = {
      ...process.env,
      NODE_ENV: 'desarrollo',
      PUERTO: '3000',
      DATABASE_URL: URL_BASE_DATOS,
      APP_URL: WEB,
      CORS_ORIGENES: WEB,
      LOG_LEVEL: 'warn',
      SESSION_SECRET: 'secreto-de-pruebas-e2e-de-32-caracteres-o-mas',
      CSRF_SECRET: 'otro-secreto-de-pruebas-e2e-de-32-caracteres',
    };
    api = spawn('npx', ['tsx', 'apps/api/src/servidor.ts'], {
      cwd: RAIZ,
      env: entornoApi as unknown as NodeJS.ProcessEnv,
      stdio: 'inherit',
      detached: true,
    });
    // /health y /ready van sin el prefijo /api/v1 (anexo C.2: exentas).
    await esperarDisponible(`${API}/health`);

    const entornoWeb: Record<string, string | undefined> = {
      ...process.env,
      NEXT_PUBLIC_API_URL: API,
    };
    web = spawn('npx', ['next', 'dev', '-p', '3001'], {
      cwd: resolve(AQUI, '..'),
      env: entornoWeb as unknown as NodeJS.ProcessEnv,
      stdio: 'inherit',
      detached: true,
    });
    await esperarDisponible(`${WEB}/`);
  } catch (error) {
    parar(api);
    parar(web);
    await new Promise((resolver) => setTimeout(resolver, 1500));
    if (pg) await pg.stop();
    await rm(DIR_BASE, { recursive: true, force: true });
    throw error;
  }

  return async () => {
    parar(api);
    parar(web);
    await new Promise((resolver) => setTimeout(resolver, 1500));
    rematar(api);
    rematar(web);
    if (pg) await pg.stop();
    await rm(DIR_BASE, { recursive: true, force: true });
  };
}
