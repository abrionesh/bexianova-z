'use client';

// Acceso con email y contraseña (anexo C.2): 401 genérico sin revelar si la
// cuenta existe; 403 con enlace a la verificación; 429 con espera.
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Aviso, Boton, Campo, Tarjeta } from '@/components/ui';
import { esProblema, pedir } from '@/lib/api';

export default function PaginaAcceso() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sinVerificar, setSinVerificar] = useState(false);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setCargando(true);
    setError(null);
    setSinVerificar(false);
    const respuesta = await pedir('/api/v1/auth/login', {
      metodo: 'POST',
      cuerpo: { email, contrasena },
    });
    setCargando(false);
    if (respuesta.estado === 200) {
      router.push('/cuenta');
      return;
    }
    if (respuesta.estado === 403 && esProblema(respuesta.cuerpo)) {
      setSinVerificar(true);
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      const problema = respuesta.cuerpo;
      setError(
        respuesta.estado === 429 && problema.reintento
          ? `${problema.detail} ${problema.reintento}`
          : (problema.detail ?? 'No hemos podido iniciar sesión.'),
      );
      return;
    }
    setError('No hemos podido iniciar sesión; inténtalo de nuevo en unos minutos.');
  }

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Iniciar sesión</h1>
        <p className="subtitulo">Con el email y la contraseña de tu cuenta.</p>
      </header>
      <Tarjeta>
        <form onSubmit={(e) => void enviar(e)} noValidate className="acciones-columna">
          <Campo etiqueta="Email" htmlFor="email">
            <input
              id="email"
              className="entrada"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Campo>
          <Campo etiqueta="Contraseña" htmlFor="contrasena">
            <input
              id="contrasena"
              className="entrada"
              type="password"
              autoComplete="current-password"
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              required
            />
          </Campo>
          <Boton type="submit" disabled={cargando}>
            {cargando ? 'Entrando…' : 'Entrar'}
          </Boton>
        </form>
        {error ? (
          <Aviso tono="error" titulo="No hemos podido iniciar sesión">
            {error}
          </Aviso>
        ) : null}
        {sinVerificar ? (
          <Aviso tono="info" titulo="Falta verificar tu email">
            Abre el enlace que te enviamos y vuelve a intentarlo.{' '}
            <a href={`/revisa-tu-email?email=${encodeURIComponent(email)}`}>Reenviar el email</a>
          </Aviso>
        ) : null}
        <p className="linea-enlaces">
          ¿Sin cuenta? <a href="/registro">Créate una</a>
        </p>
        <p className="linea-enlaces">
          ¿Olvidaste la contraseña? <a href="/recuperar">Recupérala</a>
        </p>
      </Tarjeta>
    </main>
  );
}
