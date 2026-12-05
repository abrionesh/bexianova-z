'use client';

// Portada del entorno de pruebas: entrada al alta y al acceso, con el estado
// de la API a la vista para recordar que no es producción.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EnlaceBoton, EnlaceBotonSecundario, Tarjeta } from '@/components/ui';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

interface EstadoApi {
  nombre: string;
  version: string;
  entorno: string;
}

export default function Inicio() {
  const [estado, setEstado] = useState<EstadoApi | null>(null);

  useEffect(() => {
    let vigente = true;
    // /estado va sin el prefijo /api/v1 (anexo C.2: exenta).
    fetch(`${API}/estado`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin respuesta'))))
      .then((datos: EstadoApi) => {
        if (vigente) setEstado(datos);
      })
      .catch(() => {
        if (vigente) setEstado(null);
      });
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>BexIA</h1>
        <p className="subtitulo">
          Entorno interno de pruebas: sin datos reales y sin disponibilidad garantizada.
        </p>
      </header>
      <Tarjeta>
        <div className="acciones">
          <EnlaceBoton href="/registro">Crear cuenta</EnlaceBoton>
          <EnlaceBotonSecundario href="/acceso">Iniciar sesión</EnlaceBotonSecundario>
        </div>
        <p className="ayuda">
          Estado de la API:{' '}
          {estado
            ? `${estado.nombre} ${estado.version} · entorno ${estado.entorno}`
            : 'sin conexión'}
        </p>
      </Tarjeta>
      <p className="pie-pantalla">
        Borradores legales en{' '}
        <Link href="/legal" prefetch={false}>
          condiciones y privacidad
        </Link>
        .
      </p>
    </main>
  );
}
