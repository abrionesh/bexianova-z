import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BexIA · entorno de pruebas',
  description:
    'Entorno interno de pruebas de BexIA: sin datos reales y sin disponibilidad garantizada.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function Raiz({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
