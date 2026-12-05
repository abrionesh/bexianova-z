// Concesión del rol de administración fuera de banda (tabla 24 del informe
// técnico): no hay endpoint; este script corre contra la base de datos del
// entorno, deja auditoría ('admin.rol_concedido', RN-11) y sale con mensaje
// claro. Uso (desde la raíz):
//   npm run promover-admin --workspace @bexia/api -- --email=jefa@bexia.test
import { Pool } from 'pg';
import { normalizarEmail, validarEmail } from '@bexia/dominio';
import { cargarEntorno } from '../src/config/entorno.js';
import { BaseDatosPg } from '../src/modulos/compartido/baseDatos.js';
import { promoverAdmin } from '../src/modulos/identidad/roles.js';

function leerEmail(): string | null {
  const args = process.argv.slice(2);
  const porIgual = args.find((a) => a.startsWith('--email='));
  if (porIgual) return porIgual.slice('--email='.length);
  const posicion = args.indexOf('--email');
  if (posicion >= 0) return args[posicion + 1] ?? null;
  return null;
}

const emailBruto = leerEmail();
if (!emailBruto) {
  // eslint-disable-next-line no-console
  console.error('Uso: npm run promover-admin --workspace @bexia/api -- --email=jefa@bexia.test');
  process.exit(1);
}
if (!validarEmail(emailBruto).ok) {
  // eslint-disable-next-line no-console
  console.error('El email no tiene un formato válido.');
  process.exit(1);
}

const resultadoEntorno = cargarEntorno();
if (!resultadoEntorno.ok) {
  // eslint-disable-next-line no-console
  console.error('El entorno no es válido. Corrige .env y reintenta:');
  for (const problema of resultadoEntorno.problemas) {
    // eslint-disable-next-line no-console
    console.error(`  - ${problema}`);
  }
  process.exit(1);
}

const pool = new Pool({ connectionString: resultadoEntorno.entorno.DATABASE_URL });
try {
  const baseDatos = new BaseDatosPg(pool);
  const resultado = await promoverAdmin(baseDatos, { ahora: () => new Date() }, emailBruto);
  if (!resultado.ok) {
    // eslint-disable-next-line no-console
    console.error(
      resultado.motivo === 'no_encontrado'
        ? 'No hay ninguna cuenta con ese email: créala primero y vuelve a promoverla.'
        : 'Esa cuenta está pendiente de borrado; no se le concede el rol.',
    );
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.log(
    resultado.cambiado
      ? `Rol de administración concedido a ${normalizarEmail(emailBruto)}; el cambio ha quedado auditado.`
      : `Esa cuenta ya tenía el rol de administración; no hay cambio que auditar.`,
  );
} finally {
  await pool.end();
}
