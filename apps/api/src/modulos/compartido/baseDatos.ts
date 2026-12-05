// Adaptador del Pool de pg al puerto de la aplicación; los tipos de pg son
// más genéricos que el puerto, así que la delegación se cierra aquí.
import type { Pool } from 'pg';
import type { PuertoBaseDatos, PuertoClienteBaseDatos } from '@bexia/compartido';

export class BaseDatosPg implements PuertoBaseDatos {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async query<T>(texto: string, valores?: unknown[]): Promise<{ rows: T[] }> {
    const resultado = await this.pool.query(texto, valores);
    return { rows: resultado.rows as T[] };
  }

  async connect(): Promise<PuertoClienteBaseDatos> {
    const cliente = await this.pool.connect();
    return {
      query: async <T>(texto: string, valores?: unknown[]) => {
        const resultado = await cliente.query(texto, valores);
        return { rows: resultado.rows as T[] };
      },
      release: () => {
        cliente.release();
      },
    };
  }
}
