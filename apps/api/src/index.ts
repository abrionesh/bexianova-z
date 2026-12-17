// Fábrica de la API (monolito modular, ADR-001). Los módulos se registran
// aquí; nada fuera de este archivo construye la aplicación.
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  AnalizadorWebSimulado,
  DescargadorWebFixtures,
  EncriptadorContrasenasArgon2id,
  EnviadorEmailsSimulado,
  GeneradorTokensCrypto,
  WEBS_PRUEBA,
} from '@bexia/adaptadores';
import type {
  PuertoAnalizadorWeb,
  PuertoBaseDatos,
  PuertoDescargadorWeb,
  PuertoEncriptadorContrasenas,
  PuertoEnviadorEmails,
  PuertoGeneradorTokens,
  PuertoReloj,
  PuertoSalud,
} from '@bexia/compartido';
import { cargarEntorno } from './config/entorno.js';
import { enviarProblema, problemaOperacion } from './modulos/compartido/problemas.js';
import { registrarRutasEstado } from './modulos/compartido/estado.js';
import { registrarRutasEco } from './modulos/compartido/eco.js';
import { registrarRutasBandeja } from './modulos/compartido/bandeja.js';
import { type DependenciasIdentidad } from './modulos/identidad/comunes.js';
import { registrarRutasAuth } from './modulos/identidad/rutas-auth.js';
import { registrarRutasCuenta } from './modulos/identidad/rutas-cuenta.js';
import { type DependenciasNegocios } from './modulos/negocios/comunes.js';
import { registrarRutasNegocios } from './modulos/negocios/rutas-negocios.js';

export interface ConfiguracionApp {
  entorno: 'desarrollo' | 'prueba' | 'produccion';
  version: string;
  urlApp: string;
  /** PostgreSQL real (ADR-002); envuelto por BaseDatosPg en el servidor. */
  baseDatos: PuertoBaseDatos;
  /** Opcional en el Sprint 1; llega con los límites centralizados (R7). */
  redis?: PuertoSalud;
  /** Orígenes web autorizados para CORS con credenciales. */
  origenesWeb?: string[];
  /** Nivel del registrador; por defecto silencioso en pruebas e info fuera. */
  nivelRegistro?: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  reloj?: PuertoReloj;
  generadorTokens?: PuertoGeneradorTokens;
  /** Por defecto el simulado (ADR-012): el proveedor real es PD-04, Sprint 3. */
  enviadorEmails?: PuertoEnviadorEmails;
  encriptador?: PuertoEncriptadorContrasenas;
  /** Descargador del análisis web; por defecto fixtures de prueba. */
  descargadorWeb?: PuertoDescargadorWeb;
  /** Analizador del perfil; por defecto el simulado, sin llamada a IA. */
  analizadorWeb?: PuertoAnalizadorWeb;
}

interface ErrorConEstado {
  statusCode: number;
  message: string;
}

/** Estrechamiento de errores de Fastify: solo se leen campos conocidos. */
function esErrorConEstado(error: unknown): error is ErrorConEstado {
  return (
    error instanceof Error &&
    'statusCode' in error &&
    typeof (error as ErrorConEstado).statusCode === 'number'
  );
}

export function crearApp(config: ConfiguracionApp): FastifyInstance {
  const app = Fastify({
    logger: {
      level: config.nivelRegistro ?? (config.entorno === 'prueba' ? 'silent' : 'info'),
    },
  });
  app.register(cookie);
  // CORS con credenciales solo para los orígenes web autorizados; DELETE
  // se lista porque no va en el catálogo por defecto del plugin y la
  // revocación de sesiones desde el panel lo necesita.
  if (config.origenesWeb && config.origenesWeb.length > 0) {
    app.register(cors, {
      origin: config.origenesWeb,
      credentials: true,
      methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
    });
  }

  // Catálogo único de errores: cualquier fallo no controlado sale como
  // problem+json en español, sin detalles internos (PT-S1-U08).
  app.setErrorHandler((error: unknown, peticion, respuesta) => {
    if (esErrorConEstado(error) && error.statusCode < 500) {
      void respuesta.code(error.statusCode).type('application/problem+json').send({
        type: 'https://bexia.test/errors/http',
        title: 'La petición no se ha completado',
        status: error.statusCode,
        detail: error.message,
        instance: peticion.url,
      });
      return;
    }
    if (config.entorno === 'desarrollo') {
      app.log.error(error);
    }
    enviarProblema(
      respuesta,
      problemaOperacion(
        500,
        'Error interno',
        'Ha ocurrido un error inesperado. Estamos en ello.',
        peticion.url,
      ),
    );
  });

  // PT-S1-U08: todo error sale como problem+json en español, incluidas las
  // rutas que no existen (el 404 por defecto de Fastify no cumple el catálogo).
  app.setNotFoundHandler((peticion, respuesta) => {
    enviarProblema(
      respuesta,
      problemaOperacion(
        404,
        'Dirección no encontrada',
        'La dirección que pides no existe en esta API.',
        peticion.url,
      ),
    );
  });

  registrarRutasEstado(app, {
    nombre: 'BexIA API',
    version: config.version,
    entorno: config.entorno,
    dependencias: { baseDatos: config.baseDatos, redis: config.redis },
  });
  registrarRutasEco(app);

  const enviador = config.enviadorEmails ?? new EnviadorEmailsSimulado();
  const identidad: DependenciasIdentidad = {
    baseDatos: config.baseDatos,
    reloj: config.reloj ?? { ahora: () => new Date() },
    generadorTokens: config.generadorTokens ?? new GeneradorTokensCrypto(),
    enviadorEmails: enviador,
    encriptador: config.encriptador ?? new EncriptadorContrasenasArgon2id(),
    urlApp: config.urlApp,
    entorno: config.entorno,
  };
  registrarRutasAuth(app, identidad);
  registrarRutasCuenta(app, identidad);
  // Análisis web de la fase 2: descargador de fixtures y adaptador simulado
  // por defecto; el descargador de red real espera autorización expresa.
  const negocios: DependenciasNegocios = {
    baseDatos: config.baseDatos,
    reloj: config.reloj ?? { ahora: () => new Date() },
    descargadorWeb: config.descargadorWeb ?? new DescargadorWebFixtures(WEBS_PRUEBA),
    analizadorWeb: config.analizadorWeb ?? new AnalizadorWebSimulado(),
    entorno: config.entorno,
  };
  registrarRutasNegocios(app, negocios);
  // La bandeja del email simulado solo existe fuera de producción (ADR-012).
  if (config.entorno !== 'produccion') {
    registrarRutasBandeja(app, enviador);
  }

  return app;
}

export { cargarEntorno };
