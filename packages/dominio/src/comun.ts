// Tipos comunes de dominio: identificadores con marca, Resultado y errores.
// Sin E/S, sin dependencias: todo lo que está aquí se puede probar fuera del proceso.
export type IdUsuario = string & { readonly __marca: 'IdUsuario' };
export type IdSesion = string & { readonly __marca: 'IdSesion' };
export type IdTokenVerificacion = string & { readonly __marca: 'IdTokenVerificacion' };
export type IdTokenRestablecimiento = string & { readonly __marca: 'IdTokenRestablecimiento' };

/** Constructor de identificadores con marca; valida que no esté vacío. */
export function comoId<T extends string>(valor: string): T {
  if (valor.trim().length === 0) {
    throw new ErrorDominio('identificador_invalido', 'El identificador no puede estar vacío');
  }
  return valor as T;
}

/** Resultado de una operación de dominio: éxito con valor o fallo con error tipado. */
export type Resultado<T, E> = { ok: true; valor: T } | { ok: false; error: E };

export function exito<T>(valor: T): Resultado<T, never> {
  return { ok: true, valor };
}

export function fallo<E>(error: E): Resultado<never, E> {
  return { ok: false, error };
}

/** Catálogo de códigos de error de dominio (cerrado y auditado por el catálogo HTTP). */
export type CodigoErrorDominio =
  'identificador_invalido' | 'email_invalido' | 'contrasena_invalida' | 'version_sin_aprobar';

/** Error de dominio con código estable; nunca filtra detalles de infraestructura. */
export class ErrorDominio extends Error {
  constructor(
    readonly codigo: CodigoErrorDominio,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDominio';
  }
}
