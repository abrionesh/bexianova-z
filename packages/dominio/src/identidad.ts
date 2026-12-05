// Dominio de identidad: email (regla R1) y política de contraseñas (PT-S1-U03).
// Funciones puras, sin E/S ni SDK: verificables fuera de la infraestructura.
import type { Resultado } from './comun.js';
import { ErrorDominio, exito, fallo } from './comun.js';

/** Email en formato normalizado (recortado y plegado a minúsculas). */
export type EmailNormalizado = string & { readonly __marca: 'EmailNormalizado' };

const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LONGITUD_MAX_EMAIL = 254;

/**
 * Regla R1 (anexo C.3): recorte de espacios y plegado a minúsculas antes de
 * comparar; la unicidad se garantiza con citext en la base de datos. La forma
 * original se conserva para su visualización.
 */
export function normalizarEmail(entrada: string): string {
  return entrada.trim().toLocaleLowerCase('es-ES');
}

/** Valida la forma del email ya normalizado. */
export function validarEmail(entrada: string): Resultado<EmailNormalizado, ErrorDominio> {
  const email = normalizarEmail(entrada);
  if (email.length === 0 || email.length > LONGITUD_MAX_EMAIL || !PATRON_EMAIL.test(email)) {
    return fallo(new ErrorDominio('email_invalido', 'El email no tiene un formato válido.'));
  }
  return exito(email as EmailNormalizado);
}

export interface PoliticaContrasena {
  /** Longitud mínima aceptada (PT-S1-U03: 11 caracteres se rechazan, 12 se aceptan). */
  minima: number;
  /** Longitud máxima aceptada. */
  maxima: number;
}

/** Política vigente del Sprint 1; todo cambio exige tocar ADR-012. */
export const POLITICA_CONTRASENA: PoliticaContrasena = { minima: 12, maxima: 128 };

/** Contraseña validada y lista para cifrar con Argon2id. */
export type ContrasenaValidada = string & { readonly __marca: 'ContrasenaValidada' };

/**
 * Política de contraseñas (PT-S1-U03): longitud entre 12 y 128; las
 * comprometidas se rechazan con la política explicada, no con un error opaco.
 */
export function validarContrasena(
  entrada: string,
  comprometidas: readonly string[] = [],
): Resultado<ContrasenaValidada, ErrorDominio> {
  const politica = POLITICA_CONTRASENA;
  if (entrada.length < politica.minima || entrada.length > politica.maxima) {
    return fallo(
      new ErrorDominio(
        'contrasena_invalida',
        `La contraseña debe tener entre ${String(politica.minima)} y ${String(
          politica.maxima,
        )} caracteres.`,
      ),
    );
  }
  if (comprometidas.includes(entrada)) {
    return fallo(
      new ErrorDominio(
        'contrasena_invalida',
        'Esa contraseña aparece en listas de filtraciones; elige otra. ' +
          `La política pide entre ${String(politica.minima)} y ${String(politica.maxima)} caracteres.`,
      ),
    );
  }
  return exito(entrada as ContrasenaValidada);
}
