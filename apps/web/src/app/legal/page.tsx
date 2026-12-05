// Texto íntegro del borrador v0 de condiciones y privacidad. Fuente de
// verdad: apps/api/src/modulos/identidad/textos-v0.ts (versión v0-2026-12,
// con su SHA-256 registrado como evidencia en cada alta); mantener
// sincronizado hasta que los textos vivan centralizados en docs/legal.
import Link from 'next/link';

const CLAUSULAS: Array<[string, string]> = [
  [
    '1. Objeto',
    'Acceso a una versión interna de prueba de BexIA, sin disponibilidad garantizada y sin datos de producción.',
  ],
  [
    '2. Cuenta',
    'El usuario responde de la confidencialidad de sus credenciales y del uso que se haga de su cuenta.',
  ],
  [
    '3. Uso lícito',
    'Queda prohibido el uso automatizado abusivo, el intento de acceso a cuentas ajenas y la ingeniería inversa sobre las credenciales.',
  ],
  [
    '4. Estado del servicio',
    'Entorno de prueba: el servicio puede interrumpirse sin aviso para mantenimiento o actualización.',
  ],
  [
    '5. Suspensión',
    'BexIA puede suspender cuentas ante abuso o indicio de actividad ilícita, con comunicación posterior al interesado.',
  ],
  [
    '6. Cambios',
    'Las condiciones se publican versionadas; los cambios materiales se comunican antes de aplicarse.',
  ],
  [
    '7. Legislación y jurisdicción',
    'Derecho español; el fuero queda pendiente de fijar con la asesoría (PD-08).',
  ],
  ['8. Contacto', 'Dirección de contacto pendiente del dominio definitivo (PD-07).'],
];

const PRIVACIDAD: string[] = [
  'Responsable: BexIA; razón social y datos de contacto pendientes de la asesoría (PD-08).',
  'Datos tratados: email, nombre, hash de la contraseña, sesiones (IP y agente resumidos) y registros de auditoría y de consentimiento.',
  'Finalidades: gestionar la cuenta, garantizar la seguridad del servicio y prevenir abusos.',
  'Base: ejecución del contrato para la cuenta y la seguridad; consentimiento solo para los usos opcionales, que este entorno no activa.',
  'Conservación: mientras la cuenta exista; la auditoría y la evidencia de consentimiento se conservan y se anonimizan tras la purga.',
  'Destinatarios: proveedores de infraestructura en la UE, pendientes de contratar (PD-02); no hay transferencias previstas en el Sprint 1.',
  'Derechos: acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo al contacto pendiente (PD-07).',
  'Entrenamiento de modelos: este entorno no entrena modelos con los datos; cualquier uso futuro requerirá un consentimiento específico.',
  'Reclamación: ante la Agencia Española de Protección de Datos.',
];

export const metadata = {
  title: 'BexIA · condiciones y privacidad (borrador v0)',
};

export default function PaginaLegal() {
  return (
    <main>
      <header className="cabecera-pantalla">
        <h1>Condiciones y privacidad</h1>
        <p className="subtitulo">
          Borrador v0 (2026-12), sin validez jurídica: se graba como evidencia del alta.
        </p>
      </header>
      <section className="tarjeta">
        <h2>Condiciones de uso (borrador v0)</h2>
        <ul className="lista-sesiones">
          {CLAUSULAS.map(([titulo, texto]) => (
            <li key={titulo} className="elemento-sesion">
              <strong>{titulo}.</strong> {texto}
            </li>
          ))}
        </ul>
      </section>
      <section className="tarjeta">
        <h2>Información de privacidad (borrador v0)</h2>
        <ul className="lista-sesiones">
          {PRIVACIDAD.map((punto) => (
            <li key={punto} className="elemento-sesion">
              {punto}
            </li>
          ))}
        </ul>
      </section>
      <p className="pie-pantalla">
        <Link href="/">Volver al inicio</Link>
      </p>
    </main>
  );
}
