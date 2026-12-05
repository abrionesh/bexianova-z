# Contrato: publicación en Instagram y Facebook y cuentas por cliente (simulado)

> Estado: **propuesta para revisión de Z**. Solo documentación: no añade ni modifica código.
> Origen: puerto `PublicadorContenido` del Plan de Fase 1 (fase F7).
> Alcance: publicador **simulado**. Sin cuentas reales, sin credenciales y sin datos de clientes.

## 1. Principios

1. **Aprobación humana explícita.** `publicar` solo acepta una `PropuestaAprobada` con `aprobadaEn` y `version`. Si falta, devuelve `SIN_APROBACION` sin hacer ninguna llamada. Es una segunda barrera: la primera es del dominio y de la base de datos (`approved_at`).
2. **Idempotencia.** Cada solicitud lleva `claveIdempotencia`. Antes de reintentar se comprueba si la publicación ya existe.
3. **Aislamiento por negocio.** Una cuenta solo se usa con el `negocioId` que la conectó.
4. **Las cuentas son del cliente.** BexIA no crea ni posee cuentas. El cliente conecta las que administra y puede revocarlas.
5. **Secretos fuera del dominio.** El dominio solo ve `tokenRef`, una referencia a un secreto cifrado. Nunca el token.
6. **Interruptor de emergencia** global y por negocio, comprobado antes de cada llamada.
7. **Errores en español de España**, con indicación de si se pueden reintentar.

## 2. Cuentas por cliente y modos

Cada negocio tiene sus propias conexiones. Lo que cambia entre desarrollo, prueba y producción es el **modo** de la cuenta, no el código.

```ts
interface CuentaSocial {
  id: string;
  negocioId: string;
  proveedor: 'instagram' | 'facebook';
  cuentaIdExterno: string;
  nombreVisible: string;
  modo: 'simulado' | 'prueba' | 'real';
  estado: 'conectada' | 'token_invalido' | 'desconectada';
  permisosConcedidos: string[];
  tokenRef: string; // referencia a secreto cifrado, nunca el token
  conectadaEn: string; // ISO 8601 UTC
}
```

| Modo | Qué permite | Condición |
|---|---|---|
| `simulado` | Publicador simulado, sin red | Por defecto en desarrollo y pruebas |
| `prueba` | Cuentas con rol de prueba en la app de Meta en modo desarrollo | Solo cuentas propias del equipo o de un tester con permiso |
| `real` | Cuenta de un cliente | Solo con revisión de la app aprobada, consentimiento del cliente y autorización explícita del propietario del producto |

- El cambio de modo queda auditado y nunca se hace por defecto.
- Un negocio no puede pasar a `real` mientras no exista autorización registrada. Intentarlo devuelve `MODO_NO_PERMITIDO`.
- Desconectar una cuenta borra el secreto referenciado y cancela las programaciones pendientes de esa cuenta.

## 3. Tipos (orientativos, TypeScript)

```ts
type Resultado<T> = { ok: true; valor: T } | { ok: false; error: ErrorPublicacion };

interface ErrorPublicacion {
  codigo: 'SIN_APROBACION' | 'TOKEN_CADUCADO' | 'PERMISO_FALTANTE' | 'LIMITE_PUBLICACION'
        | 'CONTENIDO_RECHAZADO' | 'MEDIO_NO_VALIDO' | 'TRANSITORIO' | 'DEFINITIVO'
        | 'INTERRUPTOR_ACTIVO' | 'MODO_NO_PERMITIDO' | 'NO_ENCONTRADO';
  mensajeUsuario: string;
  reintentable: boolean;
}

interface PropuestaAprobada {
  propuestaId: string;
  negocioId: string;
  version: number;
  aprobadaEn: string;
  aprobadaPor: string;
  texto: string;
  activos: Array<{ tipo: 'imagen'; url: string; formato: 'jpeg'; textoAlternativo: string }>;
}

interface SolicitudPublicacion {
  negocioId: string;
  cuentaId: string;
  propuesta: PropuestaAprobada;
  claveIdempotencia: string;
  programarPara?: string; // ISO 8601 UTC
}

interface IntentoPublicacion {
  numero: number;
  inicio: string;
  fin: string;
  estadoHttp?: number;
  codigoError?: string;
  mensajeUsuario?: string;
}

interface ResultadoPublicacion {
  estado: 'publicada' | 'programada' | 'fallida';
  idExterno?: string;
  urlPublica?: string;
  intentos: IntentoPublicacion[];
}
```

## 4. Puerto

```ts
interface PublicadorContenido {
  publicar(solicitud: SolicitudPublicacion): Promise<Resultado<ResultadoPublicacion>>;
  consultarEstado(negocioId: string, claveIdempotencia: string): Promise<Resultado<ResultadoPublicacion>>;
  capacidadRestante(negocioId: string, cuentaId: string): Promise<Resultado<{ usadas: number; techo: number }>>;
}
```

## 5. Reglas de plataforma (según el Plan de Fase 1; verificar con la documentación vigente)

- Instagram publica en dos pasos: crear el contenedor y publicarlo. El estado del contenedor se consulta una vez por minuto, hasta cinco.
- Los contenedores caducan a las 24 horas. Solo se admite JPEG. Los carruseles admiten hasta 20 elementos. Los medios deben estar en una URL accesible públicamente.
- Techo de trabajo prudente: 50 publicaciones por 24 horas por cuenta de Instagram, consultando el contador real antes de cada lote. La documentación de Meta es inconsistente en este punto.
- Facebook usa el token de la página con la tarea de crear contenido. Los Reels de página admiten 30 publicaciones por 24 horas.
- Solo se pueden editar publicaciones creadas por la propia aplicación.
- Los permisos exactos y la revisión de la app cambian con frecuencia: confirmarlos antes de implementar.
- Reintentos solo en errores transitorios, con espera exponencial y un máximo de tres. Los errores definitivos de cliente no se reintentan.

## 6. Escenarios del simulador

Se eligen por configuración del adaptador simulado.

| Escenario | Efecto |
|---|---|
| `ok` | Publicación correcta con `idExterno` simulado |
| `token_caducado` | `TOKEN_CADUCADO`; la cuenta pasa a `token_invalido` |
| `permiso_faltante` | `PERMISO_FALTANTE` |
| `limite` | `LIMITE_PUBLICACION`; la propuesta queda pendiente |
| `contenido_rechazado` | `CONTENIDO_RECHAZADO`, no reintentable |
| `transitorio_dos_veces` | Dos fallos transitorios y un éxito |
| `medio_no_valido` | La imagen no es JPEG: `MEDIO_NO_VALIDO` |
| `interruptor_activo` | `INTERRUPTOR_ACTIVO` sin ninguna llamada |

## 7. Pruebas de contrato

| ID | Qué comprueba |
|---|---|
| CT-PUB-01 | Sin aprobación devuelve `SIN_APROBACION` y no hace llamadas |
| CT-PUB-02 | La misma `claveIdempotencia` dos veces produce una sola publicación |
| CT-PUB-03 | Con `transitorio_dos_veces` se registran tres intentos y no se duplica |
| CT-PUB-04 | Un error definitivo no se reintenta y el mensaje está en español |
| CT-PUB-05 | Con `token_caducado` la cuenta pasa a `token_invalido` y la propuesta no se pierde |
| CT-PUB-06 | Una cuenta en modo `real` sin autorización devuelve `MODO_NO_PERMITIDO` |
| CT-PUB-07 | Una cuenta de otro negocio devuelve `NO_ENCONTRADO` |
| CT-PUB-08 | Con el interruptor activo no hay llamadas |
| CT-PUB-09 | Una imagen que no es JPEG devuelve `MEDIO_NO_VALIDO` |
| CT-PUB-10 | Con `limite` la propuesta queda pendiente y se informa al usuario |
| CT-PUB-11 | Desconectar borra el secreto referenciado y cancela las programaciones |
| CT-PUB-12 | Los intentos son un registro de solo añadir, nunca se modifican |

Criterio de la fase F7: aprobar una publicación y verla publicada en cuenta de prueba, o exportarla lista (plan B).

## 8. Plan B de exportación

Si la revisión de Meta se retrasa, la propuesta aprobada se exporta (texto, imagen y fecha propuesta) para que el negocio la publique él mismo. La exportación también exige aprobación y deja registro.

## 9. Fuera de alcance y decisiones pendientes

- **Lectura de comentarios o respuestas en redes:** no está en la Fase 1 y requeriría permisos adicionales y revisión. No hay contrato; decide el propietario del producto.
- Conexión real, OAuth, publicación en cuentas reales y programación en producción.
- Preguntas para Z: ¿la tabla de cuentas es `social.accounts` del informe técnico? ¿Dónde vive el interruptor de emergencia? ¿Cómo se enlaza `tokenRef` con el cifrado ya previsto?
