// Entorno de la API: se valida una sola vez en el borde del proceso (Zod).
// El resto de la aplicación confía en sus tipos y no revalida (convención).
import { z } from 'zod';

const EsquemaEntorno = z.object({
  NODE_ENV: z.enum(['desarrollo', 'prueba', 'produccion']).default('desarrollo'),
  PUERTO: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .refine(
      (v) => v.startsWith('postgresql://') || v.startsWith('postgres://'),
      'DATABASE_URL debe ser una URL de PostgreSQL',
    ),
  REDIS_URL: z.string().optional(),
  /** Orígenes web autorizados para CORS con credenciales, separados por coma. */
  CORS_ORIGENES: z.string().optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET necesita al menos 32 caracteres'),
  CSRF_SECRET: z.string().min(32, 'CSRF_SECRET necesita al menos 32 caracteres'),
});

export type Entorno = z.infer<typeof EsquemaEntorno>;

/** Valida el entorno del proceso; devuelve el entorno o la lista de problemas. */
export function cargarEntorno(
  proceso: NodeJS.ProcessEnv = process.env,
): { ok: true; entorno: Entorno } | { ok: false; problemas: string[] } {
  const parsed = EsquemaEntorno.safeParse(proceso);
  if (!parsed.success) {
    return {
      ok: false,
      problemas: parsed.error.issues.map((i) => `${i.path.join('.') || 'entorno'}: ${i.message}`),
    };
  }
  return { ok: true, entorno: parsed.data };
}
