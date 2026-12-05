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
