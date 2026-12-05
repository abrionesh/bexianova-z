'use client';

// Estado pendiente tras el alta: explica la verificación y permite el reenvío
// (202 uniforme) con la sesión restringida creada en el registro. En este
// entorno de pruebas, la bandeja del simulador se muestra aquí misma para que
// el recorrido completo (alta → verificación → cuenta) se pueda hacer de verdad.
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Aviso, BotonSecundario, Cargando, Tarjeta } from '@/components/ui';
import { BASE, csrfDesdeCookie, esProblema, pedir } from '@/lib/api';

function Contenido() {
  const parametros = useSearchParams();
  const email = parametros.get('email') ?? 'tu email';
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [enlaces, setEnlaces] = useState<string[]>([]);

  useEffect(() => {
    if (email === 'tu email') return;
    let vigente = true;
    fetch(`${BASE}/api/v1/dev/bandeja?email=${encodeURIComponent(email)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin bandeja'))))
      .then((datos: { enlaces?: string[] }) => {
        if (vigente) setEnlaces(datos.enlaces ?? []);
      })
      .catch(() => {
        if (vigente) setEnlaces([]);
      });
    return () => {
      vigente = false;
    };
  }, [email]);

  async function reenviar() {
    setCargando(true);
    setError(null);
    setAviso(null);
    const respuesta = await pedir<{ mensaje: string; aviso_email?: string }>(
      '/api/v1/auth/verify/resend',
      {
        metodo: 'POST',
        csrf: csrfDesdeCookie(),
      },
    );
    setCargando(false);
    if (respuesta.estado === 202 && !esProblema(respuesta.cuerpo)) {
      setAviso(respuesta.cuerpo.aviso_email ?? respuesta.cuerpo.mensaje);
      window.location.reload();
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      const problema = respuesta.cuerpo;
      setError(
        respuesta.estado === 429
          ? `${problema.detail} ${problema.reintento ?? ''}`.trim()
          : (problema.detail ?? 'No hemos podido reenviar el email.'),
      );
      return;
    }
    setError('No hemos podido reenviar el email; inténtalo de nuevo en unos minutos.');
  }

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Revisa tu email</h1>
        <p className="subtitulo">
          Hemos enviado un enlace de verificación a <strong>{email}</strong>. Caduca en 24 horas.
        </p>
      </header>
      <Tarjeta>
        <p>
          En este entorno de pruebas no hay email real: el enlace queda interceptado por el
          simulador del backend. Ábrelo para activar la cuenta.
        </p>
        {enlaces.length > 0 ? (
          <Aviso tono="info" titulo="Bandeja de pruebas">
            <p>Últimos enlaces interceptados por el simulador:</p>
            <ul className="lista-sin-estilo">
              {enlaces
                .slice(-3)
                .reverse()
                .map((enlace) => (
                  <li key={enlace}>
                    <a href={enlace}>Abrir el enlace de verificación</a>
                  </li>
                ))}
            </ul>
          </Aviso>
        ) : (
          <p className="ayuda">La bandeja de pruebas aún no tiene enlaces; pulsa reenviar.</p>
        )}
        <p className="ayuda">
          Sin sesión iniciada no podemos reenviar: si cerraste la pestaña tras el alta,{' '}
          <Link href="/acceso">entra de nuevo</Link> y sigue el aviso de verificación.
        </p>
        <BotonSecundario onClick={() => void reenviar()} disabled={cargando}>
          {cargando ? 'Enviando…' : 'Reenviar el email'}
        </BotonSecundario>
        {aviso ? (
          <Aviso tono="exito" titulo="Email reenviado">
            {aviso}
          </Aviso>
        ) : null}
        {error ? (
          <Aviso tono="error" titulo="No hemos podido reenviarlo">
            {error}
          </Aviso>
        ) : null}
        <p className="linea-enlaces">
          ¿Ya verificaste? <Link href="/acceso">Inicia sesión</Link>
        </p>
      </Tarjeta>
    </main>
  );
}

export default function PaginaRevisaTuEmail() {
  return (
    <Suspense fallback={<Cargando texto="Cargando…" />}>
      <Contenido />
    </Suspense>
  );
}
