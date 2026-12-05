// Perfiles de negocio (brand_profiles en el plan): perfil candidato del
// análisis con procedencia por dato, edición que marca «corregido» y deshace
// la confirmación (mismo espíritu que RN-01: editar exige nueva aprobación),
// confirmación del dueño como puerta del contenido (BEX-012, ADR-004) con el
// gate de idioma (BEX-014, CL-03) y camino manual de tres datos (CL-02,
// BEX-013).
import type { DatoPerfil, PerfilCandidato } from '@bexia/compartido';
import type { DependenciasNegocios } from './comunes.js';

export interface DetalleCampo {
  procedencia: string;
  fuente: string | null;
  razon: string | null;
}

export interface DetalleDato extends DetalleCampo {
  valor: string;
}

export interface FilaPerfil {
  id: string;
  usuario_id: string;
  origen: 'analisis' | 'manual';
  nombre: string | null;
  sector: string | null;
  servicios: string[];
  tono: string | null;
  idioma: string | null;
  idioma_confirmado: boolean;
  confirmado_at: Date | null;
  detalles: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface VistaPerfil {
  id: string;
  origen: string;
  nombre: string | null;
  sector: string | null;
  servicios: string[];
  tono: string | null;
  telefono: string | null;
  horario: string | null;
  idioma: string | null;
  idioma_confirmado: boolean;
  confirmado_at: Date | null;
  detalles: Record<string, unknown>;
  creado_at: Date;
  actualizado_at: Date;
}

interface DetallesPerfil {
  nombre: DetalleCampo | null;
  sector: DetalleCampo | null;
  tono: DetalleCampo | null;
  telefono: DetalleDato | null;
  horario: DetalleDato | null;
  servicios: DetalleDato[];
  [campo: string]: unknown;
}

function detalle(dato: DatoPerfil<string>): DetalleCampo {
  return { procedencia: dato.procedencia, fuente: dato.fuente, razon: dato.razon };
}

function conValor(dato: DatoPerfil<string>): DetalleDato {
  return { valor: dato.valor, ...detalle(dato) };
}

/** Guarda el perfil candidato del análisis con la procedencia de cada dato. */
export async function insertarPerfilCandidato(
  dep: DependenciasNegocios,
  usuarioId: string,
  perfil: PerfilCandidato,
): Promise<string> {
  const detalles: DetallesPerfil = {
    nombre: perfil.nombre ? detalle(perfil.nombre) : null,
    sector: perfil.sector ? detalle(perfil.sector) : null,
    tono: perfil.tono ? detalle(perfil.tono) : null,
    telefono: perfil.telefono ? conValor(perfil.telefono) : null,
    horario: perfil.horario ? conValor(perfil.horario) : null,
    servicios: perfil.servicios.map((s) => conValor(s)),
  };
  const ahora = dep.reloj.ahora();
  const { rows } = await dep.baseDatos.query<{ id: string }>(
    `INSERT INTO business.perfiles
       (usuario_id, origen, nombre, sector, servicios, tono, idioma, detalles, created_at, updated_at)
     VALUES ($1, 'analisis', $2, $3, $4::jsonb, $5, $6, $7::jsonb, $8, $8)
     RETURNING id`,
    [
      usuarioId,
      perfil.nombre?.valor ?? null,
      perfil.sector?.valor ?? null,
      JSON.stringify(perfil.servicios.map((s) => s.valor)),
      perfil.tono?.valor ?? null,
      perfil.idioma,
      JSON.stringify(detalles),
      ahora,
    ],
  );
  return rows[0]!.id;
}

/** Camino manual: tres datos mínimos a mano cuando la web no se puede rastrear. */
export async function crearPerfilManual(
  dep: DependenciasNegocios,
  usuarioId: string,
  datos: { nombre: string; sector: string; servicios: string[]; tono?: string },
): Promise<string> {
  const razon = 'facilitado a mano por el dueño (camino manual, CL-02)';
  const detalles: DetallesPerfil = {
    nombre: { procedencia: 'detectado', fuente: null, razon },
    sector: { procedencia: 'detectado', fuente: null, razon },
    tono: datos.tono ? { procedencia: 'detectado', fuente: null, razon } : null,
    telefono: null,
    horario: null,
    servicios: datos.servicios.map((valor) => ({ valor, procedencia: 'detectado', fuente: null, razon })),
  };
  const ahora = dep.reloj.ahora();
  const { rows } = await dep.baseDatos.query<{ id: string }>(
    `INSERT INTO business.perfiles
       (usuario_id, origen, nombre, sector, servicios, tono, detalles, created_at, updated_at)
     VALUES ($1, 'manual', $2, $3, $4::jsonb, $5, $6::jsonb, $7, $7)
     RETURNING id`,
    [
      usuarioId,
      datos.nombre,
      datos.sector,
      JSON.stringify(datos.servicios),
      datos.tono ?? null,
      JSON.stringify(detalles),
      ahora,
    ],
  );
  return rows[0]!.id;
}

export async function obtenerPerfil(
  dep: DependenciasNegocios,
  usuarioId: string,
  id: string,
): Promise<FilaPerfil | null> {
  const { rows } = await dep.baseDatos.query<FilaPerfil>(
    `SELECT * FROM business.perfiles WHERE id = $1 AND usuario_id = $2`,
    [id, usuarioId],
  );
  return rows[0] ?? null;
}

export interface CambiosPerfil {
  nombre?: string;
  sector?: string;
  servicios?: string[];
  tono?: string | null;
}

/** Edita el perfil: los campos tocados quedan «corregido» y se deshace la confirmación. */
export async function editarPerfil(
  dep: DependenciasNegocios,
  usuarioId: string,
  id: string,
  cambios: CambiosPerfil,
): Promise<FilaPerfil | null> {
  const perfil = await obtenerPerfil(dep, usuarioId, id);
  if (!perfil) return null;
  const detalles: DetallesPerfil = {
    ...(perfil.detalles as DetallesPerfil),
  };
  const corregido: DetalleCampo = { procedencia: 'corregido', fuente: null, razon: 'corregido por el dueño' };
  if (cambios.nombre !== undefined) detalles.nombre = corregido;
  if (cambios.sector !== undefined) detalles.sector = corregido;
  if (cambios.tono !== undefined) {
    detalles.tono = cambios.tono === null ? null : corregido;
  }
  if (cambios.servicios !== undefined) {
    detalles.servicios = cambios.servicios.map((valor) => ({ valor, ...corregido }));
  }
  const ahora = dep.reloj.ahora();
  const { rows } = await dep.baseDatos.query<FilaPerfil>(
    `UPDATE business.perfiles
     SET nombre = $3, sector = $4, servicios = $5::jsonb, tono = $6, detalles = $7::jsonb,
         confirmado_at = NULL, updated_at = $8
     WHERE id = $1 AND usuario_id = $2
     RETURNING *`,
    [
      id,
      usuarioId,
      cambios.nombre ?? perfil.nombre,
      cambios.sector ?? perfil.sector,
      JSON.stringify(cambios.servicios ?? perfil.servicios),
      cambios.tono !== undefined ? cambios.tono : perfil.tono,
      JSON.stringify(detalles),
      ahora,
    ],
  );
  return rows[0] ?? null;
}

export type ResultadoConfirmacion =
  | { tipo: 'confirmado'; perfil: FilaPerfil }
  | { tipo: 'idioma-pendiente'; detalle: string }
  | { tipo: 'no-encontrado' };

/** Confirma el perfil; sin confirmación no se genera contenido (BEX-012). */
export async function confirmarPerfil(
  dep: DependenciasNegocios,
  usuarioId: string,
  id: string,
  confirmarIdioma: boolean,
): Promise<ResultadoConfirmacion> {
  const perfil = await obtenerPerfil(dep, usuarioId, id);
  if (!perfil) return { tipo: 'no-encontrado' };
  const idiomaNoEspanol = perfil.idioma !== null && !perfil.idioma.startsWith('es');
  if (idiomaNoEspanol && !perfil.idioma_confirmado && !confirmarIdioma) {
    return {
      tipo: 'idioma-pendiente',
      detalle: 'La web no está en español: confirma el idioma antes de confirmar el perfil (CL-03).',
    };
  }
  const ahora = dep.reloj.ahora();
  const { rows } = await dep.baseDatos.query<FilaPerfil>(
    `UPDATE business.perfiles
     SET idioma_confirmado = true, confirmado_at = $3, updated_at = $3
     WHERE id = $1 AND usuario_id = $2
     RETURNING *`,
    [id, usuarioId, ahora],
  );
  return rows[0] ? { tipo: 'confirmado', perfil: rows[0] } : { tipo: 'no-encontrado' };
}

export function vistaPerfil(perfil: FilaPerfil): VistaPerfil {
  const detalles = perfil.detalles as DetallesPerfil;
  return {
    id: perfil.id,
    origen: perfil.origen,
    nombre: perfil.nombre,
    sector: perfil.sector,
    servicios: perfil.servicios,
    tono: perfil.tono,
    telefono: detalles.telefono?.valor ?? null,
    horario: detalles.horario?.valor ?? null,
    idioma: perfil.idioma,
    idioma_confirmado: perfil.idioma_confirmado,
    confirmado_at: perfil.confirmado_at,
    detalles: perfil.detalles,
    creado_at: perfil.created_at,
    actualizado_at: perfil.updated_at,
  };
}
