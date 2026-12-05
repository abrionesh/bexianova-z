'use client';

// Solicitud de recuperación (anexo C.2, regla R2): la pantalla muestra el
// mismo mensaje exista o no la cuenta, sin indicios de enumeración.
import { useState, type FormEvent } from 'react';
import { Aviso, Boton, Campo, Tarjeta } from '@/components/ui';
import { esProblema, pedir } from '@/lib/api';

export default function PaginaRecuperar() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setCargando(true);
    setError(null);
    const respuesta = await pedir('/api/v1/auth/password/forgot', {
      metodo: 'POST',
      cuerpo: { email },
    });
    setCargando(false);
    if (respuesta.estado === 202) {
      setEnviado(true);
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      setError(respuesta.cuerpo.detail ?? 'Revisa el email e inténtalo otra vez.');
      return;
    }
    setError('No hemos podido procesar la solicitud; inténtalo de nuevo en unos minutos.');
  }

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Recuperar la contraseña</h1>
        <p className="subtitulo">
          Te enviamos un enlace para fijar una contraseña nueva; caduca en 60 minutos.
        </p>
      </header>
      <Tarjeta>
        <form onSubmit={(e) => void enviar(e)} noValidate className="acciones-columna">
          <Campo etiqueta="Email" htmlFor="email" error={error ?? undefined}>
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
          <Boton type="submit" disabled={cargando}>
            {cargando ? 'Enviando…' : 'Enviar el enlace'}
          </Boton>
        </form>
        {enviado ? (
          <Aviso tono="exito" titulo="Solicitud registrada">
            Si hay una cuenta con ese email, recibirás un enlace para restablecer la contraseña.
            Revisa también el correo no deseado.
          </Aviso>
        ) : null}
        <p className="linea-enlaces">
          ¿La recordaste? <a href="/acceso">Inicia sesión</a>
        </p>
      </Tarjeta>
    </main>
  );
}
