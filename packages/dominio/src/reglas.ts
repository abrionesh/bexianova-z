// Regla de dominio RN-01 (aprobación por versión), materializada como regla
// pura desde el día 1 según ADR-011: editar o regenerar exige nueva aprobación
// y la programación solo acepta una versión aprobada. Sin módulo de
// publicaciones ni trigger prematuro (llega en su sprint con su prueba).

/** Estado de aprobación de una versión de contenido identificada por hash. */
export interface VersionContenido {
  /** Hash del contenido actual. Cambia al editar o regenerar. */
  hashContenido: string;
  /** Hash del contenido que fue aprobado; null si nunca se aprobó. */
  hashAprobado: string | null;
}

/** ¿La versión actual difiere de la aprobada (o nunca se aprobó)? */
export function exigeNuevaAprobacion(version: VersionContenido): boolean {
  return version.hashAprobado === null || version.hashContenido !== version.hashAprobado;
}

/** ¿Puede esta versión entrar en una programación? Solo si está aprobada tal cual. */
export function puedeProgramarse(version: VersionContenido): boolean {
  return !exigeNuevaAprobacion(version);
}
