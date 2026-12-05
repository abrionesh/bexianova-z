// Semilla de datos sintéticos (make sembrar). Nunca datos reales: solo
// cuentas de prueba con email del dominio ejemplo-prueba.com y contraseña
// aleatoria que se imprime por consola para el desarrollo local.
import process from 'node:process';
import { hash } from '@node-rs/argon2';
import { Pool } from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL (copia .env.example a .env o usa make instalar).');
  process.exit(1);
}

const pool = new Pool({ connectionString: url });
const email = 'maria@ejemplo-prueba.com';
const contrasena = 'sintetica-' + crypto.randomUUID();
const passwordHash = await hash(contrasena, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

await pool.query(
  `INSERT INTO identity.users (email, password_hash, estado, nombre)
   VALUES ($1, $2, 'pendiente', $3)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
  [email, passwordHash, 'María (sintética)'],
);

const { rows } =
  ((await pool.query) < { total: string }) > 'SELECT count(*) AS total FROM identity.users';
console.log(`Semilla lista: ${rows[0]?.total ?? '?'} usuarios sintéticos.`);
console.log(`Cuenta de prueba: ${email} / ${contrasena} (guárdala solo en local).`);
await pool.end();
