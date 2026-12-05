// Email simulado (ADR-012): en modo test intercepta el enlace sin proveedor
// contratado. La decisión del proveedor real es PD-04, en el Sprint 3.
import type { PuertoEnviadorEmails } from '@bexia/compartido';

export interface EmailEnviado {
  para: string;
  asunto: string;
  cuerpo: string;
  enviadoAt: Date;
}

const PATRON_ENLACE = /https?:\/\/\S+/;

export class EnviadorEmailsSimulado implements PuertoEnviadorEmails {
  private readonly enviados: EmailEnviado[] = [];

  enviar(para: string, asunto: string, cuerpo: string): Promise<void> {
    this.enviados.push({
      para,
      asunto,
      cuerpo,
      enviadoAt: new Date(),
    });
    return Promise.resolve();
  }

  /** Copia de solo lectura de lo enviado, para aserciones en pruebas. */
  enviadosSoloLectura(): readonly EmailEnviado[] {
    return [...this.enviados];
  }

  /** Último enlace de la última pieza enviada; null si no había enlace. */
  extraerUltimoEnlace(): string | null {
    const ultimo = this.enviados.at(-1);
    if (!ultimo) return null;
    return ultimo.cuerpo.match(PATRON_ENLACE)?.[0] ?? null;
  }

  /** Reinicia el buzón (útil entre pruebas). */
  vaciar(): void {
    this.enviados.length = 0;
  }
}
