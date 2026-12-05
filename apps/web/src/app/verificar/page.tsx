'use client';

// Landing del enlace de verificación: consume el token de un solo uso y
// muestra el resultado con la salida elegante para caducado o usado (410/404).
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Aviso, Cargando, Tarjeta } from '@/components/ui';
import { esProblema, pedir } from '@/lib/api';

function Contenido() {
  const parametros = useSearchParams();
  const token = parametros.get('token');
  const [resultado, setResultado] = useState<'verificando' | 'activo' | 'fallo'>('verificando');
  const [detalle, setDetalle] = useState<string>('');

  useEffect(() => {
    if (!token) {
      setResultado('fallo');
      setDetalle('El enlace no trae el token de verificación.');
      return;
    }
    let vigente = true;
    pedir<{ usuario: { email: string; estado: string } }>('/api/v1/auth/verify', {
      metodo: 'POST',
      cuerpo: { token },
    })
      .then((respuesta) => {
        if (!vigente) return;
        if (respuesta.estado === 200) {
          setResultado('activo');
          return;
        }
        setResultado('fallo');
        setDetalle(
          esProblema(respuesta.cuerpo)
            ? (respuesta.cuerpo.detail ?? 'El enlace no es válido.')
            : 'El enlace no es válido.',
        );
      })
      .catch(() => {
        if (vigente) {
          setResultado('fallo');
          setDetalle('No hemos podido verificar el enlace; inténtalo de nuevo en unos minutos.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [token]);

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Verificación de la cuenta</h1>
      </header>
      {resultado === 'verificando' ? <Cargando texto="Verificando el enlace…" /> : null}
      {resultado === 'activo' ? (
        <Tarjeta>
          <Aviso tono="exito" titulo="Cuenta verificada">
            Tu email ya está verificado y la cuenta queda activa.
          </Aviso>
          <div className="acciones">
            <Link className="boton" href="/acceso">
              Iniciar sesión
            </Link>
          </div>
        </Tarjeta>
      ) : null}
      {resultado === 'fallo' ? (
        <Tarjeta>
          <Aviso tono="error" titulo="El enlace no sirve">
            {detalle} Si ha caducado, pide uno nuevo desde el panel o vuelve a iniciar sesión.
          </Aviso>
          <p className="linea-enlaces">
            <Link href="/acceso">Ir a iniciar sesión</Link>
          </p>
        </Tarjeta>
      ) : null}
    </main>
  );
}

export default function PaginaVerificar() {
  return (
    <Suspense fallback={<Cargando texto="Cargando…" />}>
      <Contenido />
    </Suspense>
  );
}
