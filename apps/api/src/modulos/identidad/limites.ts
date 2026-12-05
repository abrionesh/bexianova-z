// Límites de tasa del anexo C.2. Hasta la centralización en Redis (T-S1-045),
// rige el modo de la regla R7: contador por instancia en memoria, suficiente
// para el entorno local de una sola instancia. Las sanciones (no los 429
// normales) se persisten en audit.rate_limits (tabla 24 del informe técnico).
import type { PuertoConsultaSql, PuertoReloj } from '@bexia/compartido';

/**
 * Umbrales vigentes elegidos el 04/12/2026 según el anexo C.2; todo cambio
 * exige tocar ADR-012 (su sección «Umbrales vigentes»).
 */
export const UMBRALES = {
  registroPorIp: { max: 20, ventanaMs: 15 * 60_000 },
  registroPorEmail: { max: 10, ventanaMs: 15 * 60_000 },
  loginPorCuenta: { max: 10, ventanaMs: 15 * 60_000 },
  loginPorIp: { max: 20, ventanaMs: 15 * 60_000 },
  recuperacionPorIp: { max: 20, ventanaMs: 15 * 60_000 },
  grupoAutenticacionPorIp: { max: 20, ventanaMs: 15 * 60_000 },
  reenvioPorEmail: { max: 1, ventanaMs: 60_000 },
  fallosHastaAviso: 3,
  fallosHastaVerificacion: 4,
  fallosHastaBloqueo: 5,
  minutosBloqueo: 15,
} as const;

export interface VeredictoLimite {
  permitido: boolean;
  /** Segundos hasta que la ventana se libere; null si se permite. */
  reintentoSegundos: number | null;
}

/** Ventana deslizante por clave (IP, email normalizado o cuenta). */
export class ContadorDeslizante {
  private readonly intentos = new Map<string, number[]>();

  constructor(private readonly reloj: PuertoReloj) {}

  comprobar(clave: string, max: number, ventanaMs: number): VeredictoLimite {
    const ahora = this.reloj.ahora().getTime();
    const recientes = (this.intentos.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
    if (recientes.length >= max) {
      this.intentos.set(clave, recientes);
      const reintentoSegundos = Math.ceil((recientes[0]! + ventanaMs - ahora) / 1000);
      return { permitido: false, reintentoSegundos };
    }
    recientes.push(ahora);
    this.intentos.set(clave, recientes);
    return { permitido: true, reintentoSegundos: null };
  }
}

export type TipoSancion = 'aviso' | 'verificacion' | 'bloqueo_temporal';

export interface Sancion {
  tipo: TipoSancion;
  motivo: string | null;
  expiraAt: Date;
}

/** Bloqueo temporal aún vigente para una clave y grupo (escala CL-05). */
export async function buscarBloqueoActivo(
  baseDatos: PuertoConsultaSql,
  clave: string,
  grupo: string,
  reloj: PuertoReloj,
): Promise<Sancion | null> {
  const { rows } = await baseDatos.query<{
    tipo: TipoSancion;
    motivo: string | null;
    expira_at: Date;
  }>(
    `SELECT tipo, motivo, expira_at FROM audit.rate_limits
     WHERE clave = $1 AND grupo = $2 AND tipo = 'bloqueo_temporal' AND expira_at > $3
     ORDER BY expira_at DESC LIMIT 1`,
    [clave, grupo, reloj.ahora()],
  );
  const fila = rows[0];
  return fila ? { tipo: fila.tipo, motivo: fila.motivo, expiraAt: fila.expira_at } : null;
}

/** Persiste una sanción (aviso, verificación o bloqueo temporal). */
export async function registrarSancion(
  baseDatos: PuertoConsultaSql,
  reloj: PuertoReloj,
  sancion: {
    clave: string;
    grupo: string;
    tipo: TipoSancion;
    motivo: string;
    expiraAt: Date;
  },
): Promise<void> {
  await baseDatos.query(
    `INSERT INTO audit.rate_limits
       (clave, grupo, tipo, motivo, iniciado_at, expira_at, creado_por)
     VALUES ($1, $2, $3, $4, $5, $6, 'sistema')`,
    [sancion.clave, sancion.grupo, sancion.tipo, sancion.motivo, reloj.ahora(), sancion.expiraAt],
  );
}
