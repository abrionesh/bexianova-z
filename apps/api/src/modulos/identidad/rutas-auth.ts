// Endpoints de autenticación del anexo C.2, en el orden prescrito por el
// paso 8 del día 1: registro, verificación con reenvío, login, logout,
// recuperación y restablecimiento. Las reglas R1-R8 del anexo C.3 rigen
// cada flujo y sus pruebas viven en tests/integracion.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { crearHashSha256 } from '@bexia/adaptadores';
import type { PuertoClienteBaseDatos } from '@bexia/compartido';
import { normalizarEmail, validarContrasena, validarEmail } from '@bexia/dominio';
import {
  enviarProblema,
  problemaCampos,
  problemaOperacion,
  problemaValidacion,
} from '../compartido/problemas.js';
import { auditar } from './auditoria.js';
import { buscarBloqueoActivo, ContadorDeslizante, registrarSancion, UMBRALES } from './limites.js';
import {
  crearSesion,
  csrfValido,
  fijarCookies,
  limpiarCookies,
  revocarSesion,
} from './sesiones.js';
import { problema429, type DependenciasIdentidad, exigirSesion } from './comunes.js';
import { SHA256_ESENCIAL_V0, VERSION_TEXTOS_V0 } from './textos-v0.js';

const CuerpoRegistro = z.object({
  email: z.string().min(1, 'El email es obligatorio.'),
  contrasena: z.string().min(1, 'La contraseña es obligatoria.'),
  nombre: z.string().trim().min(1, 'El nombre no puede estar vacío.').max(120).optional(),
  locale: z.string().default('es-ES'),
});

const CuerpoToken = z.object({
  token: z.string().min(1, 'El token es obligatorio.'),
});

const CuerpoLogin = z.object({
  email: z.string().min(1, 'El email es obligatorio.'),
  contrasena: z.string().min(1, 'La contraseña es obligatoria.'),
});

const CuerpoRecuperacion = z.object({
  email: z.string().min(1, 'El email es obligatorio.'),
});

const CuerpoRestablecimiento = z.object({
  token: z.string().min(1, 'El token es obligatorio.'),
  contrasena: z.string().min(1, 'La contraseña es obligatoria.'),
});

// Semilla de filtraciones mientras llega la lista completa con su tarea;
// con más de 12 caracteres para que el rechazo sea por comprometida y no
// por longitud (PT-S1-U03).
const COMPROMETIDAS = [
  'contrasena123',
  'password12345',
  'qwerty123456',
  '123456789012',
  'iloveyou12345',
];

const DURACION_TOKEN_VERIFICACION_MS = 24 * 3_600_000;
const DURACION_TOKEN_RESTABLECIMIENTO_MS = 60 * 60_000;

function agenteDe(peticion: FastifyRequest): string | undefined {
  const agente = peticion.headers['user-agent'];
  return typeof agente === 'string' ? agente : undefined;
}

function esDuplicado(error: unknown): boolean {
  return (
    error instanceof Error && 'code' in error && (error as { code?: unknown }).code === '23505'
  );
}

/** Transacción con rollback ante fallo (regla R4 y política expandir-migrar-contraer). */
async function enTransaccion<T>(
  dep: DependenciasIdentidad,
  trabajo: (cliente: PuertoClienteBaseDatos) => Promise<T>,
): Promise<T> {
  const cliente = await dep.baseDatos.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch {
      // La conexión ya estaba rota: no hay nada que deshacer.
    }
    throw error;
  } finally {
    cliente.release();
  }
}

async function enviarVerificacion(
  dep: DependenciasIdentidad,
  email: string,
  tokenClaro: string,
): Promise<void> {
  await dep.enviadorEmails.enviar(
    email,
    'Verifica tu cuenta de BexIA',
    `Abre este enlace para verificar tu cuenta (caduca en 24 horas):\n${dep.urlApp}/verificar?token=${tokenClaro}`,
  );
}

async function enviarRestablecimiento(
  dep: DependenciasIdentidad,
  email: string,
  tokenClaro: string,
): Promise<void> {
  await dep.enviadorEmails.enviar(
    email,
    'Restablece tu contraseña de BexIA',
    `Abre este enlace para fijar una contraseña nueva (caduca en 60 minutos):\n${dep.urlApp}/restablecer?token=${tokenClaro}`,
  );
}

/** Iguala el tiempo de respuesta del email inexistente (regla R2, PT-S1-U06). */
let hashFicticio: string | null = null;
async function retardoFicticio(dep: DependenciasIdentidad): Promise<void> {
  hashFicticio ??= await dep.encriptador.cifrar('ficticia-para-igualar-el-reto-123');
  await dep.encriptador.verificar('otra-contrasena-ficticia-123', hashFicticio);
}

export function registrarRutasAuth(app: FastifyInstance, dep: DependenciasIdentidad): void {
  // R7: hasta la centralización en Redis (T-S1-045), límites por instancia.
  const limites = new ContadorDeslizante(dep.reloj);
  const fallosLogin = new Map<string, number>();

  app.post('/api/v1/auth/register', async (peticion, respuesta) => {
    const ip = peticion.ip;
    const entrada = CuerpoRegistro.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    const limiteIp = limites.comprobar(
      `registro:ip:${ip}`,
      UMBRALES.registroPorIp.max,
      UMBRALES.registroPorIp.ventanaMs,
    );
    if (!limiteIp.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteIp.reintentoSegundos ?? 60,
        'Has creado demasiadas cuentas desde esta red; espera un poco.',
      );
      return;
    }
    const emailNorm = normalizarEmail(entrada.data.email);
    const limiteEmail = limites.comprobar(
      `registro:email:${emailNorm}`,
      UMBRALES.registroPorEmail.max,
      UMBRALES.registroPorEmail.ventanaMs,
    );
    if (!limiteEmail.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteEmail.reintentoSegundos ?? 60,
        'Ese email ya ha solicitado varios registros; espera un poco.',
      );
      return;
    }
    const email = validarEmail(emailNorm);
    if (!email.ok) {
      return enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'email', mensaje: email.error.message }], peticion.url),
      );
    }
    const contrasena = validarContrasena(entrada.data.contrasena, COMPROMETIDAS);
    if (!contrasena.ok) {
      return enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'contrasena', mensaje: contrasena.error.message }], peticion.url),
      );
    }
    const passwordHash = await dep.encriptador.cifrar(entrada.data.contrasena);

    let usuarioId: string;
    let tokenVerificacion: string;
    try {
      const resultado = await enTransaccion(dep, async (cliente) => {
        const { rows } = await cliente.query<{ id: string }>(
          `INSERT INTO identity.users (email, password_hash, estado, nombre, locale)
           VALUES ($1, $2, 'pendiente', $3, $4) RETURNING id`,
          [email.valor, passwordHash, entrada.data.nombre ?? null, entrada.data.locale],
        );
        const id = rows[0]!.id;
        await cliente.query(
          `INSERT INTO identity.consent_records
             (user_id, consentimiento, version_texto, texto_sha256, accion, ip)
           VALUES ($1, 'esencial_contrato', $2, $3, 'concedido', $4)`,
          [id, VERSION_TEXTOS_V0, SHA256_ESENCIAL_V0, ip],
        );
        const token = await dep.generadorTokens.generar();
        await cliente.query(
          `INSERT INTO identity.email_verifications (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [id, token.hash, new Date(dep.reloj.ahora().getTime() + DURACION_TOKEN_VERIFICACION_MS)],
        );
        return { id, tokenClaro: token.claro };
      });
      usuarioId = resultado.id;
      tokenVerificacion = resultado.tokenClaro;
    } catch (error) {
      if (esDuplicado(error)) {
        // R2: 409 sin datos de la cuenta existente.
        return enviarProblema(
          respuesta,
          problemaOperacion(
            409,
            'Cuenta ya existente',
            'Ya existe una cuenta con ese email. Si es tuya, inicia sesión o recupera la contraseña.',
            peticion.url,
          ),
        );
      }
      throw error;
    }

    const tokenSesion = await dep.generadorTokens.generar();
    const tokenCsrf = await dep.generadorTokens.generar();
    await crearSesion(dep.baseDatos, dep.reloj, {
      usuarioId,
      tokenClaro: tokenSesion.claro,
      csrfClaro: tokenCsrf.claro,
      ip,
      agente: agenteDe(peticion),
    });

    // R8: el alta nunca se revierte por un fallo del email.
    let avisoEmail: string | undefined;
    try {
      await enviarVerificacion(dep, email.valor, tokenVerificacion);
    } catch {
      avisoEmail =
        'No hemos podido enviar el email de verificación; pide el reenvío en unos minutos.';
      await auditar(dep.baseDatos, dep.reloj, {
        accion: 'sistema.email_fallido',
        actorTipo: 'sistema',
        entidadTipo: 'usuario',
        entidadId: usuarioId,
        detalle: { flujo: 'verificacion' },
      });
    }
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.registro',
      actorTipo: 'usuario',
      actorId: usuarioId,
      entidadTipo: 'usuario',
      entidadId: usuarioId,
      ip,
    });
    fijarCookies(
      respuesta,
      { sesionClaro: tokenSesion.claro, csrfClaro: tokenCsrf.claro },
      dep.entorno,
    );
    return respuesta.code(201).send({
      usuario: {
        id: usuarioId,
        email: email.valor,
        estado: 'pendiente',
        nombre: entrada.data.nombre ?? null,
        locale: entrada.data.locale,
        email_verificado_at: null,
      },
      csrf_token: tokenCsrf.claro,
      aviso_email: avisoEmail,
    });
  });

  app.post('/api/v1/auth/verify', async (peticion, respuesta) => {
    const entrada = CuerpoToken.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    const limiteIp = limites.comprobar(
      `autenticacion:ip:${peticion.ip}`,
      UMBRALES.grupoAutenticacionPorIp.max,
      UMBRALES.grupoAutenticacionPorIp.ventanaMs,
    );
    if (!limiteIp.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteIp.reintentoSegundos ?? 60,
        'Demasiados intentos desde esta red; espera un poco.',
      );
      return;
    }
    const tokenHash = crearHashSha256(entrada.data.token);
    const ahora = dep.reloj.ahora();
    const usuarioId = await enTransaccion(dep, async (cliente) => {
      // R4: consumo atómico; sin fila afectada no hay ganador.
      const { rows } = await cliente.query<{ user_id: string }>(
        `UPDATE identity.email_verifications
         SET used_at = $1, used_ip = $2
         WHERE token_hash = $3 AND used_at IS NULL AND expires_at > $1
         RETURNING user_id`,
        [ahora, peticion.ip, tokenHash],
      );
      const fila = rows[0];
      if (!fila) return null;
      await cliente.query(
        `UPDATE identity.users
         SET estado = 'activo', email_verificado_at = COALESCE(email_verificado_at, $1)
         WHERE id = $2`,
        [ahora, fila.user_id],
      );
      return fila.user_id;
    });
    if (!usuarioId) {
      const { rows } = await dep.baseDatos.query(
        'SELECT 1 FROM identity.email_verifications WHERE token_hash = $1',
        [tokenHash],
      );
      if (rows.length === 0) {
        return enviarProblema(
          respuesta,
          problemaOperacion(
            404,
            'Enlace desconocido',
            'El enlace de verificación no es válido.',
            peticion.url,
          ),
        );
      }
      return enviarProblema(
        respuesta,
        problemaOperacion(
          410,
          'Enlace no válido',
          'El enlace ha caducado o ya se ha usado. Solicita uno nuevo con el reenvío.',
          peticion.url,
        ),
      );
    }
    const { rows: usuarios } = await dep.baseDatos.query<{
      id: string;
      email: string;
      estado: string;
      nombre: string | null;
      locale: string;
      email_verificado_at: Date | null;
    }>(
      'SELECT id, email, estado, nombre, locale, email_verificado_at FROM identity.users WHERE id = $1',
      [usuarioId],
    );
    const usuario = usuarios[0]!;
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.verificacion_email',
      actorTipo: 'usuario',
      actorId: usuario.id,
      entidadTipo: 'usuario',
      entidadId: usuario.id,
      ip: peticion.ip,
    });
    return respuesta.code(200).send({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        estado: usuario.estado,
        nombre: usuario.nombre,
        locale: usuario.locale,
        email_verificado_at: usuario.email_verificado_at,
      },
    });
  });

  app.post('/api/v1/auth/verify/resend', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    if (!csrfValido(peticion, sesion)) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Falta el token CSRF o no es válido; recarga la página e inténtalo de nuevo.',
          peticion.url,
        ),
      );
    }
    const emailNorm = normalizarEmail(sesion.usuario.email);
    const limite = limites.comprobar(
      `reenvio:email:${emailNorm}`,
      UMBRALES.reenvioPorEmail.max,
      UMBRALES.reenvioPorEmail.ventanaMs,
    );
    if (!limite.permitido) {
      problema429(
        peticion,
        respuesta,
        limite.reintentoSegundos ?? 60,
        'Has pedido el reenvío hace un momento; espera un minuto.',
      );
      return;
    }
    let avisoEmail: string | undefined;
    if (sesion.usuario.estado !== 'activo') {
      // R5: token nuevo e invalidación de los vivos anteriores.
      const ahora = dep.reloj.ahora();
      const token = await dep.generadorTokens.generar();
      await enTransaccion(dep, async (cliente) => {
        await cliente.query(
          `UPDATE identity.email_verifications SET expires_at = $1
           WHERE user_id = $2 AND used_at IS NULL AND expires_at > $1`,
          [ahora, sesion.usuario.id],
        );
        await cliente.query(
          `INSERT INTO identity.email_verifications (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [
            sesion.usuario.id,
            token.hash,
            new Date(ahora.getTime() + DURACION_TOKEN_VERIFICACION_MS),
          ],
        );
      });
      try {
        await enviarVerificacion(dep, sesion.usuario.email, token.claro);
      } catch {
        avisoEmail = 'No hemos podido enviar el email; inténtalo de nuevo en unos minutos.';
        await auditar(dep.baseDatos, dep.reloj, {
          accion: 'sistema.email_fallido',
          actorTipo: 'sistema',
          entidadTipo: 'usuario',
          entidadId: sesion.usuario.id,
          detalle: { flujo: 'reenvio_verificacion' },
        });
      }
    }
    return respuesta.code(202).send({
      mensaje: 'Revisa tu email: te hemos enviado un enlace nuevo.',
      aviso_email: avisoEmail,
    });
  });

  app.post('/api/v1/auth/login', async (peticion, respuesta) => {
    const entrada = CuerpoLogin.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    const limiteIp = limites.comprobar(
      `login:ip:${peticion.ip}`,
      UMBRALES.loginPorIp.max,
      UMBRALES.loginPorIp.ventanaMs,
    );
    if (!limiteIp.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteIp.reintentoSegundos ?? 60,
        'Demasiados intentos desde esta red; espera un poco.',
      );
      return;
    }
    const emailNorm = normalizarEmail(entrada.data.email);
    const limiteCuenta = limites.comprobar(
      `login:email:${emailNorm}`,
      UMBRALES.loginPorCuenta.max,
      UMBRALES.loginPorCuenta.ventanaMs,
    );
    if (!limiteCuenta.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteCuenta.reintentoSegundos ?? 60,
        'Demasiados intentos de inicio de sesión; espera un poco.',
      );
      return;
    }
    const bloqueo = await buscarBloqueoActivo(dep.baseDatos, emailNorm, 'login', dep.reloj);
    if (bloqueo) {
      const reintento = Math.ceil(
        (bloqueo.expiraAt.getTime() - dep.reloj.ahora().getTime()) / 1000,
      );
      problema429(
        peticion,
        respuesta,
        Math.max(reintento, 1),
        'La cuenta está bloqueada temporalmente por intentos fallidos; espera antes de reintentar.',
      );
      return;
    }

    // R2: 401 genérico idéntico exista o no la cuenta.
    const rechazar = async (): Promise<void> => {
      await auditar(dep.baseDatos, dep.reloj, {
        accion: 'auth.login_fallido',
        actorTipo: 'anonimo',
        ip: peticion.ip,
      });
      const fallos = (fallosLogin.get(emailNorm) ?? 0) + 1;
      fallosLogin.set(emailNorm, fallos);
      const ahora = dep.reloj.ahora();
      // Escalado CL-05: aviso (3), verificación (4), bloqueo temporal (5).
      if (fallos === UMBRALES.fallosHastaBloqueo) {
        await registrarSancion(dep.baseDatos, dep.reloj, {
          clave: emailNorm,
          grupo: 'login',
          tipo: 'bloqueo_temporal',
          motivo: 'Cinco intentos fallidos',
          expiraAt: new Date(ahora.getTime() + UMBRALES.minutosBloqueo * 60_000),
        });
        problema429(
          peticion,
          respuesta,
          UMBRALES.minutosBloqueo * 60,
          'Demasiados intentos fallidos: la cuenta se bloquea temporalmente.',
        );
        return;
      }
      if (fallos === UMBRALES.fallosHastaVerificacion) {
        await registrarSancion(dep.baseDatos, dep.reloj, {
          clave: emailNorm,
          grupo: 'login',
          tipo: 'verificacion',
          motivo: 'Cuarto intento fallido',
          expiraAt: new Date(ahora.getTime() + UMBRALES.minutosBloqueo * 60_000),
        });
      } else if (fallos === UMBRALES.fallosHastaAviso) {
        await registrarSancion(dep.baseDatos, dep.reloj, {
          clave: emailNorm,
          grupo: 'login',
          tipo: 'aviso',
          motivo: 'Tercer intento fallido',
          expiraAt: new Date(ahora.getTime() + UMBRALES.minutosBloqueo * 60_000),
        });
      }
      const aviso =
        fallos >= UMBRALES.fallosHastaAviso
          ? ' Tras varios intentos fallidos, la cuenta se bloquea temporalmente.'
          : '';
      enviarProblema(
        respuesta,
        problemaOperacion(
          401,
          'Credenciales no válidas',
          `El email o la contraseña no son correctos.${aviso}`,
          peticion.url,
        ),
      );
    };

    const { rows } = await dep.baseDatos.query<{
      id: string;
      email: string;
      estado: string;
      nombre: string | null;
      locale: string;
      email_verificado_at: Date | null;
      password_hash: string;
    }>(
      'SELECT id, email, estado, nombre, locale, email_verificado_at, password_hash FROM identity.users WHERE email = $1',
      [emailNorm],
    );
    const usuario = rows[0];
    if (!usuario) {
      await rechazar();
      return;
    }
    if (!(await dep.encriptador.verificar(entrada.data.contrasena, usuario.password_hash))) {
      await rechazar();
      return;
    }
    if (usuario.estado === 'pendiente') {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Cuenta sin verificar',
          'Verifica tu email antes de iniciar sesión; revisa tu bandeja o pide el reenvío.',
          peticion.url,
        ),
      );
    }
    if (usuario.estado === 'borrado_pendiente') {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Cuenta no disponible',
          'La cuenta no está disponible. Escribe a soporte si crees que es un error.',
          peticion.url,
        ),
      );
    }
    fallosLogin.delete(emailNorm);
    // R6: rotación al autenticar; cada login crea una sesión nueva.
    const tokenSesion = await dep.generadorTokens.generar();
    const tokenCsrf = await dep.generadorTokens.generar();
    await crearSesion(dep.baseDatos, dep.reloj, {
      usuarioId: usuario.id,
      tokenClaro: tokenSesion.claro,
      csrfClaro: tokenCsrf.claro,
      ip: peticion.ip,
      agente: agenteDe(peticion),
    });
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.login',
      actorTipo: 'usuario',
      actorId: usuario.id,
      entidadTipo: 'sesion',
      ip: peticion.ip,
    });
    fijarCookies(
      respuesta,
      { sesionClaro: tokenSesion.claro, csrfClaro: tokenCsrf.claro },
      dep.entorno,
    );
    return respuesta.code(200).send({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        estado: usuario.estado,
        nombre: usuario.nombre,
        locale: usuario.locale,
        email_verificado_at: usuario.email_verificado_at,
      },
      csrf_token: tokenCsrf.claro,
    });
  });

  app.post('/api/v1/auth/logout', async (peticion, respuesta) => {
    const sesion = await exigirSesion(dep, peticion, respuesta);
    if (!sesion) return;
    if (!csrfValido(peticion, sesion)) {
      return enviarProblema(
        respuesta,
        problemaOperacion(
          403,
          'Acción no permitida',
          'Falta el token CSRF o no es válido; recarga la página e inténtalo de nuevo.',
          peticion.url,
        ),
      );
    }
    await revocarSesion(dep.baseDatos, dep.reloj, sesion.id);
    await auditar(dep.baseDatos, dep.reloj, {
      accion: 'auth.logout',
      actorTipo: 'usuario',
      actorId: sesion.usuario.id,
      entidadTipo: 'sesion',
      entidadId: sesion.id,
      ip: peticion.ip,
    });
    limpiarCookies(respuesta);
    return respuesta.code(204).send();
  });

  app.post('/api/v1/auth/password/forgot', async (peticion, respuesta) => {
    const entrada = CuerpoRecuperacion.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    const limiteIp = limites.comprobar(
      `recuperacion:ip:${peticion.ip}`,
      UMBRALES.recuperacionPorIp.max,
      UMBRALES.recuperacionPorIp.ventanaMs,
    );
    if (!limiteIp.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteIp.reintentoSegundos ?? 60,
        'Demasiadas solicitudes desde esta red; espera un poco.',
      );
      return;
    }
    const email = validarEmail(normalizarEmail(entrada.data.email));
    if (!email.ok) {
      return enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'email', mensaje: email.error.message }], peticion.url),
      );
    }
    const { rows } = await dep.baseDatos.query<{ id: string }>(
      `SELECT id FROM identity.users WHERE email = $1 AND estado <> 'borrado_pendiente'`,
      [email.valor],
    );
    const usuario = rows[0];
    if (usuario) {
      const ahora = dep.reloj.ahora();
      const token = await dep.generadorTokens.generar();
      await enTransaccion(dep, async (cliente) => {
        // R3: máximo tres tokens vivos; los más antiguos quedan invalidados.
        await cliente.query(
          `UPDATE identity.password_resets SET expires_at = $1
           WHERE user_id = $2 AND used_at IS NULL AND expires_at > $1
             AND id NOT IN (
               SELECT id FROM identity.password_resets
               WHERE user_id = $2 AND used_at IS NULL AND expires_at > $1
               ORDER BY created_at DESC LIMIT 2
             )`,
          [ahora, usuario.id],
        );
        await cliente.query(
          `INSERT INTO identity.password_resets (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [usuario.id, token.hash, new Date(ahora.getTime() + DURACION_TOKEN_RESTABLECIMIENTO_MS)],
        );
      });
      try {
        await enviarRestablecimiento(dep, email.valor, token.claro);
      } catch {
        await auditar(dep.baseDatos, dep.reloj, {
          accion: 'sistema.email_fallido',
          actorTipo: 'sistema',
          entidadTipo: 'usuario',
          entidadId: usuario.id,
          detalle: { flujo: 'restablecimiento' },
        });
      }
      await auditar(dep.baseDatos, dep.reloj, {
        accion: 'auth.recuperacion_solicitada',
        actorTipo: 'anonimo',
        ip: peticion.ip,
      });
    } else {
      // R2: mismo cuerpo y retardo comparable exista o no la cuenta.
      await retardoFicticio(dep);
    }
    return respuesta.code(202).send({
      mensaje:
        'Si hay una cuenta con ese email, recibirás un enlace para restablecer la contraseña.',
    });
  });

  app.post('/api/v1/auth/password/reset', async (peticion, respuesta) => {
    const entrada = CuerpoRestablecimiento.safeParse(peticion.body);
    if (!entrada.success) {
      return enviarProblema(respuesta, problemaValidacion(entrada.error, peticion.url));
    }
    const limiteIp = limites.comprobar(
      `autenticacion:ip:${peticion.ip}`,
      UMBRALES.grupoAutenticacionPorIp.max,
      UMBRALES.grupoAutenticacionPorIp.ventanaMs,
    );
    if (!limiteIp.permitido) {
      problema429(
        peticion,
        respuesta,
        limiteIp.reintentoSegundos ?? 60,
        'Demasiados intentos desde esta red; espera un poco.',
      );
      return;
    }
    const contrasena = validarContrasena(entrada.data.contrasena, COMPROMETIDAS);
    if (!contrasena.ok) {
      return enviarProblema(
        respuesta,
        problemaCampos([{ campo: 'contrasena', mensaje: contrasena.error.message }], peticion.url),
      );
    }
    const tokenHash = crearHashSha256(entrada.data.token);
    const ahora = dep.reloj.ahora();
    const usuarioId = await enTransaccion(dep, async (cliente) => {
      // R4: consumo atómico del token de restablecimiento.
      const { rows } = await cliente.query<{ user_id: string }>(
        `UPDATE identity.password_resets
         SET used_at = $1, used_ip = $2
         WHERE token_hash = $3 AND used_at IS NULL AND expires_at > $1
         RETURNING user_id`,
        [ahora, peticion.ip, tokenHash],
      );
      const fila = rows[0];
      if (!fila) return null;
      const passwordHash = await dep.encriptador.cifrar(entrada.data.contrasena);
      await cliente.query(
        `UPDATE identity.users SET password_hash = $1, password_changed_at = $2 WHERE id = $3`,
        [passwordHash, ahora, fila.user_id],
      );
      // R6: revocación total de sesiones al restablecer.
      await cliente.query(
        `UPDATE identity.sessions SET revoked_at = $1, estado = 'revocada'
         WHERE user_id = $2 AND revoked_at IS NULL`,
        [ahora, fila.user_id],
      );
      await auditar(cliente, dep.reloj, {
        accion: 'auth.contrasena_restablecida',
        actorTipo: 'usuario',
        actorId: fila.user_id,
        entidadTipo: 'usuario',
        entidadId: fila.user_id,
        ip: peticion.ip,
      });
      return fila.user_id;
    });
    if (!usuarioId) {
      const { rows } = await dep.baseDatos.query(
        'SELECT 1 FROM identity.password_resets WHERE token_hash = $1',
        [tokenHash],
      );
      if (rows.length === 0) {
        return enviarProblema(
          respuesta,
          problemaOperacion(
            404,
            'Enlace desconocido',
            'El enlace de restablecimiento no es válido.',
            peticion.url,
          ),
        );
      }
      return enviarProblema(
        respuesta,
        problemaOperacion(
          410,
          'Enlace no válido',
          'El enlace ha caducado o ya se ha usado. Solicita uno nuevo.',
          peticion.url,
        ),
      );
    }
    const tokenSesion = await dep.generadorTokens.generar();
    const tokenCsrf = await dep.generadorTokens.generar();
    await crearSesion(dep.baseDatos, dep.reloj, {
      usuarioId,
      tokenClaro: tokenSesion.claro,
      csrfClaro: tokenCsrf.claro,
      ip: peticion.ip,
      agente: agenteDe(peticion),
    });
    const { rows: usuarios } = await dep.baseDatos.query<{
      id: string;
      email: string;
      estado: string;
      nombre: string | null;
      locale: string;
      email_verificado_at: Date | null;
    }>(
      'SELECT id, email, estado, nombre, locale, email_verificado_at FROM identity.users WHERE id = $1',
      [usuarioId],
    );
    const usuario = usuarios[0]!;
    // Email de aviso (anexo C.2); su fallo no revierte el restablecimiento (R8).
    try {
      await dep.enviadorEmails.enviar(
        usuario.email,
        'Tu contraseña de BexIA fue cambiada',
        'Tu contraseña fue cambiada y se cerraron todas tus sesiones. Si no fuiste tú, restablece la contraseña de inmediato.',
      );
    } catch {
      await auditar(dep.baseDatos, dep.reloj, {
        accion: 'sistema.email_fallido',
        actorTipo: 'sistema',
        entidadTipo: 'usuario',
        entidadId: usuario.id,
        detalle: { flujo: 'aviso_restablecimiento' },
      });
    }
    fijarCookies(
      respuesta,
      { sesionClaro: tokenSesion.claro, csrfClaro: tokenCsrf.claro },
      dep.entorno,
    );
    return respuesta.code(200).send({
      usuario: {
        id: usuario.id,
        email: usuario.email,
        estado: usuario.estado,
        nombre: usuario.nombre,
        locale: usuario.locale,
        email_verificado_at: usuario.email_verificado_at,
      },
      csrf_token: tokenCsrf.claro,
    });
  });
}
