// Punto de entrada del proceso: valida el entorno en el borde, conecta los
// adaptadores reales y arranca el servidor. Las pruebas nunca ejecutan esto.
import { Pool } from 'pg';
import { cargarEntorno, crearApp } from './index.js';
import { BaseDatosPg } from './modulos/compartido/baseDatos.js';

const resultado = cargarEntorno();
if (!resultado.ok) {
  // La salida por consola es deliberada: el registrador no existe todavía.
  // eslint-disable-next-line no-console
  console.error('El entorno no es válido. Corrige .env y reintenta:');
  for (const problema of resultado.problemas) {
    // eslint-disable-next-line no-console
    console.error(`  - ${problema}`);
  }
  process.exit(1);
}

const entorno = resultado.entorno;
const pool = new Pool({ connectionString: entorno.DATABASE_URL });
const baseDatos = new BaseDatosPg(pool);

const app = crearApp({
  entorno: entorno.NODE_ENV === 'produccion' ? 'produccion' : 'desarrollo',
  version: '0.1.0',
  urlApp: entorno.APP_URL,
  baseDatos,
  origenesWeb: entorno.CORS_ORIGENES
    ? entorno.CORS_ORIGENES.split(',')
        .map((origen) => origen.trim())
        .filter((origen) => origen.length > 0)
    : undefined,
  nivelRegistro: entorno.LOG_LEVEL,
});

app.listen({ port: entorno.PUERTO, host: '0.0.0.0' }, (error, direccion) => {
  if (error) {
    app.log.error(error);
    process.exit(1);
  }
  app.log.info(`BexIA API escuchando en ${direccion} (entorno: ${entorno.NODE_ENV})`);
});

for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => {
    void app.close().then(() => pool.end());
  });
}
