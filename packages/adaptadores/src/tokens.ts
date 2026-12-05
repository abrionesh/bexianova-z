// Generador de tokens de un solo uso (verificación, restablecimiento, sesión y
// CSRF): el valor en claro se entrega una vez y de él solo se persiste el
// hash SHA-256 (ADR-012, regla R3).
import { createHash, randomBytes } from 'node:crypto';
import type { PuertoGeneradorTokens } from '@bexia/compartido';

export class GeneradorTokensCrypto implements PuertoGeneradorTokens {
  generar(): Promise<{ claro: string; hash: string }> {
    const claro = randomBytes(32).toString('base64url');
    return Promise.resolve({ claro, hash: crearHashSha256(claro) });
  }
}

/** Hash SHA-256 en hexadecimal, sin el valor original. */
export function crearHashSha256(valor: string): string {
  return createHash('sha256').update(valor).digest('hex');
}
