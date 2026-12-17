// Adaptador simulado del análisis web (patrón del ADR-003: puerto con
// implementación simulada antes de cualquier dependencia externa). El
// AnalizadorWebSimulado aplica las reglas puras de @bexia/dominio —sin
// llamada a IA— y el DescargadorWebFixtures sirve las webs de prueba sin
// red: el adaptador de red real espera una autorización expresa.
import type {
  DatosExtraidos,
  PerfilCandidato,
  PuertoAnalizadorWeb,
  PuertoDescargadorWeb,
  ResultadoDescarga,
  ResultadoRobots,
} from '@bexia/compartido';
import { construirPerfilCandidato } from '@bexia/dominio';

export interface RobotsFixture {
  /** Estado HTTP de robots.txt; si falta cuerpo, solo se informa el estado. */
  estado?: number;
  /** La petición de robots.txt falló por red. */
  errorRed?: boolean;
  cuerpo?: string;
}

export interface PaginaFixture {
  estado?: number;
  /** La descarga de la página falló por red (CL-01). */
  errorRed?: boolean;
  html?: string;
  /** Retardo simulado de la respuesta; avanza el reloj sin dormir. */
  retrasoMs?: number;
  /** Redirección simulada: se devuelve como salto, no se sigue aquí. */
  redirigeA?: string;
  tipoContenido?: string;
}

export interface WebFixture {
  robots: RobotsFixture;
  paginas: Record<string, PaginaFixture>;
}

/** Analizador simulado: reglas deterministas sobre las extracciones. */
export class AnalizadorWebSimulado implements PuertoAnalizadorWeb {
  analizar(paginas: ReadonlyArray<{ url: string; datos: DatosExtraidos }>): Promise<PerfilCandidato> {
    return Promise.resolve(construirPerfilCandidato(paginas));
  }
}

/**
 * Descargador de fixtures: sirve robots.txt y páginas de las webs de prueba.
 * El avance del reloj por retardos se inyecta como función para que las
 * pruebas de tiempo agotado sean deterministas sin dormir.
 */
export class DescargadorWebFixtures implements PuertoDescargadorWeb {
  constructor(
    private readonly webs: Record<string, WebFixture>,
    private readonly avanzarReloj?: (milisegundos: number) => void,
  ) {}

  robots(nombreHost: string): Promise<ResultadoRobots> {
    const web = this.webs[nombreHost];
    if (!web) return Promise.resolve({ tipo: 'estado', estado: 404 });
    const r = web.robots;
    if (r.errorRed) return Promise.resolve({ tipo: 'error-red' });
    if (r.cuerpo !== undefined) {
      return Promise.resolve({ tipo: 'cuerpo', estado: r.estado ?? 200, cuerpo: r.cuerpo });
    }
    return Promise.resolve({ tipo: 'estado', estado: r.estado ?? 404 });
  }

  pagina(url: string): Promise<ResultadoDescarga> {
    let destino: URL;
    try {
      destino = new URL(url);
    } catch {
      return Promise.resolve({
        estado: 'error-red',
        html: null,
        tipoContenido: null,
        urlFinal: url,
        redirecciones: 0,
      });
    }
    const web = this.webs[destino.hostname];
    const pagina: PaginaFixture = web?.paginas[destino.pathname] ?? { estado: 404 };
    if (pagina.retrasoMs !== undefined) this.avanzarReloj?.(pagina.retrasoMs);
    if (pagina.redirigeA !== undefined) {
      const urlFinal = new URL(pagina.redirigeA, destino).toString();
      return Promise.resolve({
        estado: pagina.estado ?? 301,
        html: null,
        tipoContenido: null,
        urlFinal,
        redirecciones: 1,
      });
    }
    if (pagina.errorRed) {
      return Promise.resolve({
        estado: 'error-red',
        html: null,
        tipoContenido: null,
        urlFinal: url,
        redirecciones: 0,
      });
    }
    return Promise.resolve({
      estado: pagina.estado ?? 200,
      html: pagina.html ?? null,
      tipoContenido: pagina.tipoContenido ?? (pagina.html !== undefined ? 'text/html; charset=utf-8' : null),
      urlFinal: url,
      redirecciones: 0,
    });
  }
}
