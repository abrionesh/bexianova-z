// Puertos comunes: interfaces que la aplicación consume y los adaptadores
// implementan (ADR-003 para la IA; el mismo patrón para reloj, tokens y email).
// Aquí solo tipos e interfaces: sin E/S, sin implementaciones.

/** Reloj del sistema, inyectable para pruebas deterministas. */
export interface PuertoReloj {
  ahora(): Date;
}

/** Generador de tokens aleatorios (verificación, restablecimiento, CSRF). */
export interface PuertoGeneradorTokens {
  /** Devuelve el token en claro y su hash para persistir (nunca se guarda el claro). */
  generar(): Promise<{ claro: string; hash: string }>;
}

/** Envío de email por puerto intercambiable (ADR-012: modo test sin proveedor). */
export interface PuertoEnviadorEmails {
  enviar(para: string, asunto: string, cuerpo: string): Promise<void>;
}

/** Comprobación de vida de una dependencia (base de datos, Redis…). */
export interface PuertoSalud {
  /** Resuelve si está viva o rechaza con el error original (identificable). */
  ping(): Promise<void>;
}

/**
 * Consulta a la base de datos con filas tipadas. pg.Pool cumple esta
 * interfaz estructuralmente; las pruebas la falsifican sin PostgreSQL.
 */
export interface PuertoConsultaSql {
  query<T>(texto: string, valores?: unknown[]): Promise<{ rows: T[] }>;
}

/** Cliente en transacción obtenido de la base de datos. */
export interface PuertoClienteBaseDatos extends PuertoConsultaSql {
  release(): void;
}

/** Base de datos relacional: consultas, transacciones y vida (ADR-002). */
export interface PuertoBaseDatos extends PuertoSalud, PuertoConsultaSql {
  connect(): Promise<PuertoClienteBaseDatos>;
}

/** Cifrado de contraseñas por el algoritmo del entorno (Argon2id, PT-S1-U04). */
export interface PuertoEncriptadorContrasenas {
  cifrar(contrasena: string): Promise<string>;
  verificar(contrasena: string, hashAlmacenado: string): Promise<boolean>;
}

/** Identificador de correlación de una petición, para trazas y auditoría. */
export type CorrelationId = string & { readonly __marca: 'CorrelationId' };

// ── Análisis web de la fase 2 (BEX-010 a BEX-016, pipeline de diez pasos) ──
// El contrato vive aquí (ADR-003: puertos en compartido, adaptadores fuera)
// y las reglas puras en @bexia/dominio/analisisWeb.ts.

/** Resultado de pedir robots.txt al host de la web a analizar. */
export type ResultadoRobots =
  | { tipo: 'cuerpo'; estado: number; cuerpo: string }
  | { tipo: 'estado'; estado: number }
  | { tipo: 'error-red' };

/** Resultado de descargar una página: estado, contenido y saltos seguidos. */
export interface ResultadoDescarga {
  estado: number | 'error-red';
  html: string | null;
  tipoContenido: string | null;
  urlFinal: string;
  redirecciones: number;
}

/**
 * Descarga de robots.txt y páginas de la web a analizar. El adaptador real
 * (red externa) exige autorización expresa: hasta entonces, fixtures.
 */
export interface PuertoDescargadorWeb {
  robots(nombreHost: string): Promise<ResultadoRobots>;
  pagina(url: string): Promise<ResultadoDescarga>;
}

/** Datos estructurados JSON-LD de LocalBusiness presentes en una página. */
export interface JsonLdNegocio {
  nombre: string | null;
  telefono: string | null;
  horario: string | null;
  direccion: string | null;
  tipo: string | null;
}

/** Datos extraídos de una página: lo que el analizador consume. */
export interface DatosExtraidos {
  titulo: string | null;
  descripcion: string | null;
  encabezados: ReadonlyArray<{ nivel: number; texto: string }>;
  jsonLd: JsonLdNegocio | null;
  enlaces: ReadonlyArray<{ href: string; texto: string }>;
  idioma: string | null;
  alternativasIdioma: ReadonlyArray<string>;
  textoPrincipal: string;
}

/** Cómo se obtuvo cada dato: detectado, inferido o corregido por el usuario. */
export type ProcedenciaDato = 'detectado' | 'inferido' | 'corregido';

/** Un campo del perfil con su evidencia: procedencia, página fuente y razón. */
export interface DatoPerfil<T> {
  valor: T;
  procedencia: ProcedenciaDato;
  fuente: string | null;
  razon: string | null;
}

/** Perfil candidato de negocio: cada dato enlazado a su fuente o ausente. */
export interface PerfilCandidato {
  nombre: DatoPerfil<string> | null;
  sector: DatoPerfil<string> | null;
  servicios: ReadonlyArray<DatoPerfil<string>>;
  tono: DatoPerfil<string> | null;
  telefono: DatoPerfil<string> | null;
  horario: DatoPerfil<string> | null;
  idioma: string | null;
  hayVersionEspanola: boolean;
}

/** Analizador de la web: extracciones de páginas → perfil candidato. */
export interface PuertoAnalizadorWeb {
  analizar(
    paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>,
  ): Promise<PerfilCandidato>;
}
