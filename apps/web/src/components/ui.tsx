'use client';

// Componentes compartidos de las pantallas del Sprint 1: tarjeta, botones,
// avisos y etiquetas de campo. Móvil primero: objetivos táctiles de 48 px
// y foco visible en todo lo interactivo.
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

export function Tarjeta({ children }: { children: ReactNode }) {
  return <section className="tarjeta">{children}</section>;
}

export function Boton(props: ComponentProps<'button'>) {
  return <button {...props} className={`boton ${props.className ?? ''}`} />;
}

export function BotonSecundario(props: ComponentProps<'button'>) {
  return <button {...props} className={`boton boton-secundario ${props.className ?? ''}`} />;
}

export function EnlaceBoton(props: ComponentProps<typeof Link>) {
  return <Link {...props} className={`boton ${props.className ?? ''}`} />;
}

export function EnlaceBotonSecundario(props: ComponentProps<typeof Link>) {
  return <Link {...props} className={`boton boton-secundario ${props.className ?? ''}`} />;
}

export function Campo({
  etiqueta,
  htmlFor,
  error,
  ayuda,
  children,
}: {
  etiqueta: string;
  htmlFor: string;
  error?: string;
  ayuda?: string;
  children: ReactNode;
}) {
  return (
    <div className="campo">
      <label htmlFor={htmlFor}>{etiqueta}</label>
      {children}
      {ayuda && !error ? <p className="ayuda">{ayuda}</p> : null}
      {error ? (
        <p className="error-campo" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Aviso({
  tono,
  titulo,
  children,
}: {
  tono: 'exito' | 'error' | 'info';
  titulo: string;
  children?: ReactNode;
}) {
  return (
    <div className={`aviso-caja aviso-${tono}`} role={tono === 'error' ? 'alert' : 'status'}>
      <p className="aviso-titulo">{titulo}</p>
      {children ? <div className="aviso-cuerpo">{children}</div> : null}
    </div>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return <p className="cargando">{texto}</p>;
}
