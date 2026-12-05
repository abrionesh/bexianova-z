// Comunes del módulo de identidad: dependencias inyectables y helpers de
// sesión, CSRF y límites. Los endpoints viven en rutas-auth y rutas-cuenta.
import type { FastifyReply, FastifyRequest } from 'fastify';
import type {
  PuertoBaseDatos,
  PuertoEncriptadorContrasenas,
  PuertoEnviadorEmails,
  PuertoGeneradorTokens,
  PuertoReloj,
} from '@bexia/compartido';
import { enviarProblema, problemaOperacion } from '../compartido/problemas.js';
import type { SesionVigente } from './sesiones.js';
import { sesionDesdePeticion } from './sesiones.js';

export interface DependenciasIdentidad {
  baseDatos: PuertoBaseDatos;
  reloj: PuertoReloj;
  generadorTokens: PuertoGeneradorTokens;
  enviadorEmails: PuertoEnviadorEmails;
  encriptador: PuertoEncriptadorContrasenas;
  urlApp: string;
  entorno: 'desarrollo' | 'prueba' | 'produccion';
}

/** Sesión válida o 401 en problem+json; null corta el handler. */
export async function exigirSesion(
  dep: DependenciasIdentidad,
  peticion: FastifyRequest,
  respuesta: FastifyReply,
): Promise<SesionVigente | null> {
  const sesion = await sesionDesdePeticion(dep.baseDatos, dep.reloj, peticion);
  if (!sesion) {
    enviarProblema(
      respuesta,
      problemaOperacion(
        401,
        'Sesión no válida',
        'Inicia sesión de nuevo para continuar.',
        peticion.url,
      ),
    );
    return null;
  }
  return sesion;
}

/** 429 en problem+json con Retry-After (PT-S1-I04: los 429 lo llevan siempre). */
export function problema429(
  peticion: FastifyRequest,
  respuesta: FastifyReply,
  reintentoSegundos: number,
  detalle: string,
): void {
  void respuesta.header('Retry-After', String(reintentoSegundos));
  enviarProblema(respuesta, problemaOperacion(429, 'Demasiadas peticiones', detalle, peticion.url));
}

/** Vista pública del usuario; nunca incluye el hash ni marcas internas. */
export function vistaUsuario(usuario: {
  id: string;
  email: string;
  estado: string;
  rol: string;
  nombre: string | null;
  locale: string;
  emailVerificadoAt: Date | null;
}): {
  id: string;
  email: string;
  estado: string;
  rol: string;
  nombre: string | null;
  locale: string;
  email_verificado_at: Date | null;
} {
  return {
    id: usuario.id,
    email: usuario.email,
    estado: usuario.estado,
    rol: usuario.rol,
    nombre: usuario.nombre,
    locale: usuario.locale,
    email_verificado_at: usuario.emailVerificadoAt,
  };
}
