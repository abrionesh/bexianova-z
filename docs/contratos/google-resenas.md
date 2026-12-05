# Contrato de integración: ficha de Google y reseñas (simulado)

> Estado: **propuesta para revisión de Z**. Solo documentación: no añade ni modifica código.
> Origen: puertos `GestorGoogleBusiness` y `GestorResenas` del Plan de Fase 1 (fase F3).
> Alcance: adaptador **simulado**. Sin conexión real, sin credenciales y sin datos de clientes.

## 1. Principios

1. **Dominio puro.** Los tipos y puertos no conocen SDKs ni marcas. El adaptador de Google y el simulador implementan el mismo contrato.
2. **Aprobación humana explícita.** Toda escritura (actualizar la ficha, publicar o borrar una respuesta) recibe una `ReferenciaAprobacion` con `aprobadaEn` y `version`. Si falta, el adaptador devuelve `SIN_APROBACION` sin hacer ninguna llamada. Es una segunda barrera: la primera es del dominio y de la base de datos.
3. **Idempotencia.** Cada escritura lleva `claveIdempotencia`; repetirla no duplica el efecto.
4. **Aislamiento por negocio.** Todo método recibe `negocioId`. Ningún dato se comparte entre negocios.
5. **Datos mínimos.** Del autor de una reseña solo se guarda el nombre visible. No se guardan fotos, perfiles ni correos.
6. **No inventar.** Las mejoras de ficha solo salen de campos ausentes o de diferencias demostrables con su fuente.
7. **La reseña es dato no fiable.** Su texto se trata como datos, nunca como instrucciones (misma defensa que la web analizada).
8. **Errores en español de España**, con indicación de si se puede reintentar.

## 2. Tipos (orientativos, TypeScript)

```ts
type Resultado<T> = { ok: true; valor: T } | { ok: false; error: ErrorIntegracion };

interface ErrorIntegracion {
  codigo: 'NO_AUTORIZADO' | 'UBICACION_NO_VERIFICADA' | 'LIMITE_CUOTA'
        | 'NO_ENCONTRADO' | 'TRANSITORIO' | 'DEFINITIVO' | 'SIN_APROBACION';
  mensajeUsuario: string; // español de España, comprensible
  reintentable: boolean;
}

interface ReferenciaAprobacion { aprobadaEn: string; version: number; aprobadaPor: string }

interface FichaGoogle {
  negocioId: string;
  ubicacionId: string; // opaco
  titulo: string;
  categoriaPrincipal: string;
  telefono: string | null;
  web: string | null;
  descripcion: string | null;
  direccion: { linea: string; localidad: string; provincia: string; codigoPostal: string } | null;
  horarios: Array<{ dia: 'L' | 'M' | 'X' | 'J' | 'V' | 'S' | 'D'; abre: string; cierra: string }>;
  verificada: boolean;
  numeroFotos: number;
  obtenidaEn: string; // ISO 8601 UTC
}

interface ResenaGoogle {
  id: string;
  negocioId: string;
  ubicacionId: string;
  autorVisible: string;
  valoracion: 1 | 2 | 3 | 4 | 5;
  texto: string | null;
  creadaEn: string;
  actualizadaEn: string;
  respuesta: { texto: string; actualizadaEn: string; origen: 'bexia' | 'externa' } | null;
}
```

## 3. Puertos

```ts
interface GestorGoogleBusiness {
  obtenerFicha(negocioId: string): Promise<Resultado<FichaGoogle>>;
  actualizarFicha(
    negocioId: string,
    cambios: Partial<Pick<FichaGoogle, 'descripcion' | 'web' | 'telefono' | 'horarios'>>,
    aprobacion: ReferenciaAprobacion,
    claveIdempotencia: string,
  ): Promise<Resultado<FichaGoogle>>;
}

interface GestorResenas {
  listarResenas(
    negocioId: string,
    opciones?: { desde?: string; cursor?: string },
  ): Promise<Resultado<{ items: ResenaGoogle[]; siguienteCursor: string | null }>>;
  publicarRespuesta(
    negocioId: string, resenaId: string, texto: string,
    aprobacion: ReferenciaAprobacion, claveIdempotencia: string,
  ): Promise<Resultado<ResenaGoogle>>;
  eliminarRespuesta(
    negocioId: string, resenaId: string,
    aprobacion: ReferenciaAprobacion, claveIdempotencia: string,
  ): Promise<Resultado<ResenaGoogle>>;
}
```

La detección de mejoras de la ficha es una función pura del dominio, no un puerto. La propuesta de respuesta usa `GeneradorTexto`; este contrato solo cubre la lectura y la escritura contra Google.

## 4. Reglas

- Responder reseñas solo si `verificada` es verdadero. Si no, `UBICACION_NO_VERIFICADA` (según el plan, Google solo lo permite en ubicaciones verificadas).
- `actualizarFicha` solo cambia los campos listados; nunca el título ni la categoría.
- Corregir una respuesta ya publicada es un nuevo ciclo de aprobación con versión nueva, no una edición silenciosa.
- Reseñas nuevas: el sistema real las recibirá por notificación (reseña nueva y reseña actualizada). El simulador emite eventos equivalentes `ResenaNueva` y `ResenaActualizada` con el mismo tipo `ResenaGoogle`.
- Los registros de coste y duración también se anotan para las llamadas simuladas.

## 5. Escenarios del simulador

Se eligen por configuración del adaptador simulado, no por cabecera.

| Escenario | Efecto |
|---|---|
| `ok` | Respuestas correctas con las fixtures |
| `ficha_incompleta` | Ficha sin web, sin descripción y sin horarios |
| `no_verificada` | `verificada = false`; responder devuelve `UBICACION_NO_VERIFICADA` |
| `token_caducado` | `NO_AUTORIZADO`, no reintentable; activa el flujo de reconexión |
| `cuota` | `LIMITE_CUOTA`, reintentable con espera |
| `transitorio_una_vez` | Primer intento `TRANSITORIO`, segundo correcto |
| `resena_con_inyeccion` | Reseña cuyo texto intenta dar órdenes al sistema |

## 6. Pruebas de contrato

Las deben pasar el simulador y, más adelante, el adaptador real.

| ID | Qué comprueba |
|---|---|
| CT-GB-01 | `obtenerFicha` devuelve una ficha válida con `obtenidaEn` en ISO UTC |
| CT-GB-02 | Con `ficha_incompleta` el dominio detecta al menos 3 mejoras, cada una con campo y motivo, y ninguna inventa datos |
| CT-GB-03 | `actualizarFicha` sin aprobación devuelve `SIN_APROBACION` y no hace llamadas al proveedor |
| CT-GB-04 | La misma `claveIdempotencia` dos veces produce un solo efecto |
| CT-RES-01 | `listarResenas` pagina con cursor y no mezcla negocios |
| CT-RES-02 | `publicarRespuesta` sin aprobación devuelve `SIN_APROBACION` y no hace llamadas |
| CT-RES-03 | Con ubicación no verificada devuelve `UBICACION_NO_VERIFICADA` |
| CT-RES-04 | Con `transitorio_una_vez` el reintento funciona sin duplicar la respuesta |
| CT-RES-05 | Con `resena_con_inyeccion` el texto no altera la propuesta ni dispara escrituras |
| CT-RES-06 | `eliminarRespuesta` exige aprobación y es idempotente |
| CT-AIS-01 | Con dos negocios, ninguna operación devuelve datos del otro |

Criterio de la fase F3 del plan: ficha de prueba leída con 3 mejoras detectadas y una respuesta propuesta.

## 7. Fuera de alcance

Conexión real, OAuth, credenciales, publicación automática, otras redes, galería y Drive.

## 8. Preguntas abiertas para Z

1. ¿`negocioId` es el id de `business.perfiles`?
2. ¿Dónde viven los tipos? Propuesta: `packages/compartido`. Este documento no crea código.
3. En el MVP, una ubicación de Google por negocio.
4. ¿Cómo se enlaza con la tabla mínima de coste por tarea?
