'use client';

// Alta de cuenta (anexo C.2): validación en el borde de la API con errores por
// campo en español; el alta registra el consentimiento esencial del borrador
// v0 y envía el email de verificación simulado.
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Aviso, Boton, Campo, Tarjeta } from '@/components/ui';
import { esProblema, pedir } from '@/lib/api';

export default function PaginaRegistro() {
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [acepto, setAcepto] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!acepto) {
      setErrores({ acepto: 'Necesitamos que aceptes las condiciones y la privacidad.' });
      return;
    }
    setCargando(true);
    setErrorGeneral(null);
    setErrores({});
    const respuesta = await pedir('/api/v1/auth/register', {
      metodo: 'POST',
      cuerpo: {
        email,
        contrasena,
        ...(nombre.trim().length > 0 ? { nombre: nombre.trim() } : {}),
      },
    });
    setCargando(false);
    if (respuesta.estado === 201) {
      router.push(`/revisa-tu-email?email=${encodeURIComponent(email)}`);
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      const problema = respuesta.cuerpo;
      const porCampo: Record<string, string> = {};
      for (const campo of problema.campos ?? []) porCampo[campo.campo] = campo.mensaje;
      setErrores(porCampo);
      setErrorGeneral(problema.detail ?? null);
    } else {
      setErrorGeneral('No hemos podido crear la cuenta; inténtalo de nuevo en unos minutos.');
    }
  }

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Crear cuenta</h1>
        <p className="subtitulo">Con tu email y una contraseña de al menos 12 caracteres.</p>
      </header>
      <Tarjeta>
        <form onSubmit={(e) => void enviar(e)} noValidate className="acciones-columna">
          <Campo etiqueta="Nombre (opcional)" htmlFor="nombre">
            <input
              id="nombre"
              className="entrada"
              autoComplete="name"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Email" htmlFor="email" error={errores.email}>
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
          <Campo
            etiqueta="Contraseña"
            htmlFor="contrasena"
            error={errores.contrasena}
            ayuda="Entre 12 y 128 caracteres, que no esté en la lista de filtraciones."
          >
            <input
              id="contrasena"
              className="entrada"
              type="password"
              autoComplete="new-password"
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              required
            />
          </Campo>
          <div className="campo">
            <label className="casilla" htmlFor="acepto">
              <input
                id="acepto"
                type="checkbox"
                checked={acepto}
                onChange={(e) => setAcepto(e.target.checked)}
              />
              <span>
                Acepto las condiciones de uso y la información de privacidad (borrador v0 de{' '}
                <a href="/legal">condiciones y privacidad</a>).
              </span>
            </label>
            {errores.acepto ? (
              <p className="error-campo" role="alert">
                {errores.acepto}
              </p>
            ) : null}
          </div>
          <Boton type="submit" disabled={cargando}>
            {cargando ? 'Creando cuenta…' : 'Crear cuenta'}
          </Boton>
        </form>
        {errorGeneral ? (
          <Aviso tono="error" titulo="No hemos podido crear la cuenta">
            {errorGeneral}
          </Aviso>
        ) : null}
        <p className="linea-enlaces">
          ¿Ya tienes cuenta? <a href="/acceso">Inicia sesión</a>
        </p>
      </Tarjeta>
    </main>
  );
}
