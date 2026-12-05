'use client';

// Restablecimiento con el token de un solo uso: fija la contraseña nueva,
// revoca todas las sesiones y abre una nueva (anexo C.2, I03).
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Aviso, Boton, Campo, Cargando, Tarjeta } from '@/components/ui';
import { esProblema, pedir } from '@/lib/api';

function Contenido() {
  const router = useRouter();
  const parametros = useSearchParams();
  const token = parametros.get('token');
  const [contrasena, setContrasena] = useState('');
  const [repetida, setRepetida] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErrorGeneral(null);
    if (contrasena !== repetida) {
      setErrores({ repetida: 'Las dos contraseñas no coinciden.' });
      return;
    }
    setErrores({});
    setCargando(true);
    const respuesta = await pedir('/api/v1/auth/password/reset', {
      metodo: 'POST',
      cuerpo: { token, contrasena },
    });
    setCargando(false);
    if (respuesta.estado === 200) {
      router.push('/cuenta');
      return;
    }
    if (esProblema(respuesta.cuerpo)) {
      const problema = respuesta.cuerpo;
      const porCampo: Record<string, string> = {};
      for (const campo of problema.campos ?? []) porCampo[campo.campo] = campo.mensaje;
      setErrores(porCampo);
      setErrorGeneral(problema.detail ?? null);
      return;
    }
    setErrorGeneral('No hemos podido restablecer la contraseña.');
  }

  if (!token) {
    return (
      <Tarjeta>
        <Aviso tono="error" titulo="Falta el enlace">
          Este enlace no trae el token de restablecimiento.{' '}
          <Link href="/recuperar">Pide uno nuevo</Link>.
        </Aviso>
      </Tarjeta>
    );
  }

  return (
    <Tarjeta>
      <form onSubmit={(e) => void enviar(e)} noValidate className="acciones-columna">
        <Campo
          etiqueta="Contraseña nueva"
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
        <Campo etiqueta="Repite la contraseña" htmlFor="repetida" error={errores.repetida}>
          <input
            id="repetida"
            className="entrada"
            type="password"
            autoComplete="new-password"
            value={repetida}
            onChange={(e) => setRepetida(e.target.value)}
            required
          />
        </Campo>
        <Boton type="submit" disabled={cargando}>
          {cargando ? 'Guardando…' : 'Guardar la contraseña'}
        </Boton>
      </form>
      {errorGeneral ? (
        <Aviso tono="error" titulo="No hemos podido restablecerla">
          {errorGeneral} <Link href="/recuperar">Pide un enlace nuevo</Link> si ha caducado.
        </Aviso>
      ) : null}
    </Tarjeta>
  );
}

export default function PaginaRestablecer() {
  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Contraseña nueva</h1>
        <p className="subtitulo">
          Al guardarla se cierran todas tus sesiones y entras con la nueva.
        </p>
      </header>
      <Suspense fallback={<Cargando texto="Cargando…" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}
