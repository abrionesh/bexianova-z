// Comunes de las pruebas de la API: reloj falso determinista compartido por
// los proyectos de unidad e integración.
import type { PuertoReloj } from '@bexia/compartido';

export class RelojFalso implements PuertoReloj {
  momento = new Date('2026-12-04T10:00:00.000Z');

  avanzarMilisegundos(milisegundos: number): void {
    this.momento = new Date(this.momento.getTime() + milisegundos);
  }

  avanzarMinutos(minutos: number): void {
    this.avanzarMilisegundos(minutos * 60_000);
  }

  avanzarDias(dias: number): void {
    this.avanzarMilisegundos(dias * 24 * 3_600_000);
  }

  ahora(): Date {
    return this.momento;
  }
}
