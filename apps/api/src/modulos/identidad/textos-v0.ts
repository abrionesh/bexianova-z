// Textos legales v0 del anexo D del paquete de arranque: borradores con la
// única finalidad de grabar evidencia de consentimiento desde el primer día
// (no son válidos jurídicamente; la asesoría es la decisión D-5 / PD-08).
// Cada versión del texto tiene su hash y las dos cosas se registran en
// identity.consent_records al dar de alta la cuenta.
import { createHash } from 'node:crypto';

export const VERSION_TEXTOS_V0 = 'v0-2026-12';

const CONDICIONES: Array<[string, string]> = [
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

export const TEXTO_ESENCIAL_V0 = [
  'CONDICIONES DE USO (borrador v0, sin validez jurídica)',
  ...CONDICIONES.map(([titulo, cuerpo]) => `${titulo}. ${cuerpo}`),
  '',
  'INFORMACIÓN DE PRIVACIDAD (borrador v0, sin validez jurídica)',
  ...PRIVACIDAD,
].join('\n');

/** Evidencia inmutable del texto aceptado en el alta (anexo D). */
export const SHA256_ESENCIAL_V0 = createHash('sha256').update(TEXTO_ESENCIAL_V0).digest('hex');
