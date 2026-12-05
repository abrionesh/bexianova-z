'use client';

// Panel de cuenta (anexo C.2): perfil rectificable, sesiones propias
// revocables (RN-10), consentimientos con evidencia y cierre de sesión.
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Aviso, Boton, BotonSecundario, Cargando, Campo, Tarjeta } from '@/components/ui';
import {
  csrfDesdeCookie,
  esProblema,
  pedir,
  type ConsentimientoApi,
  type SesionApi,
  type UsuarioApi,
} from '@/lib/api';

const NOMBRES_CONSENTIMIENTOS: Record<string, string> = {
  esencial_contrato: 'Condiciones y privacidad (esencial)',
  mejora_tono: 'Mejora del tono con tus textos',
  emails_no_transaccionales: 'Emails no transaccionales',
};

function formatearFecha(valor: string): string {
  return new Date(valor).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function PaginaCuenta() {
  const router = useRouter();
  const [usuario, setUsuario] = useState<UsuarioApi | null>(null);
  const [sesiones, setSesiones] = useState<SesionApi[]>([]);
  const [consentimientos, setConsentimientos] = useState<ConsentimientoApi[]>([]);
  const [nombre, setNombre] = useState('');
  const [locale, setLocale] = useState('es-ES');
  const [emailNuevo, setEmailNuevo] = useState('');
  const [avisoPerfil, setAvisoPerfil] = useState<string | null>(null);
  const [errorPerfil, setErrorPerfil] = useState<string | null>(null);
  const [cargandoPerfil, setCargandoPerfil] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cerrarSesion = useCallback(async () => {
    await pedir('/api/v1/auth/logout', { metodo: 'POST', csrf: csrfDesdeCookie() });
    router.replace('/acceso');
  }, [router]);

  useEffect(() => {
    let vigente = true;
    async function cargar() {
      const me = await pedir<{ usuario: UsuarioApi }>('/api/v1/me');
      if (!vigente) return;
      if (me.estado !== 200) {
        router.replace('/acceso');
        return;
      }
      const { usuario: datosUsuario } = me.cuerpo as { usuario: UsuarioApi };
      setUsuario(datosUsuario);
      setNombre(datosUsuario.nombre ?? '');
      setLocale(datosUsuario.locale);
      const listaSesiones = await pedir<{ sesiones: SesionApi[] }>('/api/v1/me/sessions');
      if (vigente && listaSesiones.estado === 200) {
        setSesiones((listaSesiones.cuerpo as { sesiones: SesionApi[] }).sesiones);
      }
      const listaConsents = await pedir<{ consentimientos: ConsentimientoApi[] }>(
        '/api/v1/me/consents',
      );
      if (vigente && listaConsents.estado === 200) {
        setConsentimientos(
          (listaConsents.cuerpo as { consentimientos: ConsentimientoApi[] }).consentimientos,
        );
      }
      if (vigente) setCargando(false);
    }
    void cargar();
    return () => {
      vigente = false;
    };
  }, [router]);

  async function guardarPerfil(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setCargandoPerfil(true);
    setAvisoPerfil(null);
    setErrorPerfil(null);
    const cuerpo: Record<string, string> = { nombre: nombre.trim(), locale };
    if (emailNuevo.trim().length > 0) cuerpo.email = emailNuevo.trim();
    const respuesta = await pedir('/api/v1/me', {
      metodo: 'PATCH',
      cuerpo,
      csrf: csrfDesdeCookie(),
    });
    setCargandoPerfil(false);
    if (respuesta.estado === 200) {
      const datos = respuesta.cuerpo as {
        usuario: UsuarioApi;
        requiere_reverificacion: boolean;
      };
      setUsuario(datos.usuario);
      setEmailNuevo('');
      setAvisoPerfil(
        datos.requiere_reverificacion
          ? 'Guardamos tu nuevo email; revisa tu bandeja para verificarlo antes de seguir con los cambios sensibles.'
          : 'Perfil actualizado.',
      );
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      setErrorPerfil(respuesta.cuerpo.detail ?? 'No hemos podido guardar los cambios.');
      return;
    }
    setErrorPerfil('No hemos podido guardar los cambios.');
  }

  async function revocarSesion(id: string, esActual: boolean) {
    const respuesta = await pedir(`/api/v1/me/sessions/${id}`, {
      metodo: 'DELETE',
      csrf: csrfDesdeCookie(),
    });
    if (respuesta.estado === 204) {
      if (esActual) {
        router.replace('/acceso');
        return;
      }
      setSesiones((actuales) => actuales.filter((s) => s.id !== id));
    }
  }

  if (cargando || !usuario) {
    return (
      <main>
        <Cargando texto="Cargando tu cuenta…" />
      </main>
    );
  }

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Tu cuenta</h1>
        <p className="subtitulo">
          {usuario.email} ·{' '}
          <span className={`etiqueta-estado ${usuario.estado === 'activo' ? 'activa' : ''}`}>
            {usuario.estado}
          </span>
          {usuario.rol === 'admin' ? (
            <>
              {' '}
              · <span className="etiqueta-estado">administración</span>
            </>
          ) : null}
        </p>
      </header>

      <Tarjeta>
        <h2>Perfil</h2>
        <form onSubmit={(e) => void guardarPerfil(e)} noValidate className="acciones-columna">
          <Campo etiqueta="Nombre" htmlFor="nombre">
            <input
              id="nombre"
              className="entrada"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Idioma" htmlFor="locale" ayuda="Por ahora solo es-ES.">
            <select
              id="locale"
              className="entrada"
              value={locale}
              onChange={(e) => setLocale(e.target.value)}
            >
              <option value="es-ES">Español (España)</option>
            </select>
          </Campo>
          <Campo
            etiqueta="Cambiar el email"
            htmlFor="email-nuevo"
            ayuda="Al cambiarlo tendrás que verificar el nuevo y la sesión vuelve a pendiente."
          >
            <input
              id="email-nuevo"
              className="entrada"
              type="email"
              inputMode="email"
              placeholder={usuario.email}
              value={emailNuevo}
              onChange={(e) => setEmailNuevo(e.target.value)}
            />
          </Campo>
          <Boton type="submit" disabled={cargandoPerfil}>
            {cargandoPerfil ? 'Guardando…' : 'Guardar cambios'}
          </Boton>
        </form>
        {avisoPerfil ? (
          <Aviso tono="exito" titulo="Perfil">
            {avisoPerfil}
          </Aviso>
        ) : null}
        {errorPerfil ? (
          <Aviso tono="error" titulo="No hemos podido guardar los cambios">
            {errorPerfil}
          </Aviso>
        ) : null}
      </Tarjeta>

      <Tarjeta>
        <h2>Sesiones</h2>
        <ul className="lista-sesiones">
          {sesiones.map((sesion) => (
            <li key={sesion.id} className="elemento-sesion">
              <strong>{sesion.actual ? 'Esta sesión' : 'Otra sesión'}</strong>
              <span className="meta">
                Abierta el {formatearFecha(sesion.creadaAt)} · vista por última vez el{' '}
                {formatearFecha(sesion.ultimaVistaAt)}
              </span>
              <span className="meta">Desde {sesion.ip ?? 'ip desconocida'}</span>
              <BotonSecundario onClick={() => void revocarSesion(sesion.id, sesion.actual)}>
                Cerrar{sesion.actual ? ' esta sesión' : ''}
              </BotonSecundario>
            </li>
          ))}
        </ul>
      </Tarjeta>

      <Tarjeta>
        <h2>Consentimientos</h2>
        <ul className="lista-consentimientos">
          {consentimientos.map((c) => (
            <li key={c.consentimiento} className="elemento-sesion">
              <strong>{NOMBRES_CONSENTIMIENTOS[c.consentimiento] ?? c.consentimiento}</strong>
              {c.concedido && c.evidencia ? (
                <span className="meta">
                  Concedido el {formatearFecha(c.evidencia.registrado_at)} · versión{' '}
                  {c.evidencia.version_texto} · evidencia {c.evidencia.texto_sha256.slice(0, 12)}…
                </span>
              ) : (
                <span className="meta">No concedido (llega con su interfaz en el Sprint 8).</span>
              )}
            </li>
          ))}
        </ul>
      </Tarjeta>

      <div className="acciones">
        <BotonSecundario onClick={() => void cerrarSesion()}>Cerrar sesión</BotonSecundario>
      </div>
      <p className="pie-pantalla">
        Entorno de pruebas interno, sin datos reales. Consulta los{' '}
        <a href="/legal">borradores legales</a>.
      </p>
    </main>
  );
}
