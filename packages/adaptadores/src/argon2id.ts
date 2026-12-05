// Adaptador Argon2id (T-S1-050 · PT-S1-U04). Los parámetros son por entorno:
// los de desarrollo/test son los mínimos de OWASP ajustados para velocidad
// local; producción los sube y el re-hash automático llega con el login.
import { hash, verify } from '@node-rs/argon2';

export interface ParametrosArgon2id {
  /** Memoria en KiB. */
  memoriaKib: number;
  /** Iteraciones (coste temporal). */
  iteraciones: number;
  /** Paralelismo. */
  paralelismo: number;
}

/** Mínimos de OWASP para Argon2id (19 MiB, t=2, p=1). */
export const PARAMETROS_MINIMOS_OWASP: ParametrosArgon2id = {
  memoriaKib: 19456,
  iteraciones: 2,
  paralelismo: 1,
};

export class EncriptadorContrasenasArgon2id {
  constructor(private readonly parametros: ParametrosArgon2id = PARAMETROS_MINIMOS_OWASP) {}

  async cifrar(contrasena: string): Promise<string> {
    return hash(contrasena, {
      memoryCost: this.parametros.memoriaKib,
      timeCost: this.parametros.iteraciones,
      parallelism: this.parametros.paralelismo,
    });
  }

  async verificar(contrasena: string, hashAlmacenado: string): Promise<boolean> {
    return verify(hashAlmacenado, contrasena);
  }
}
