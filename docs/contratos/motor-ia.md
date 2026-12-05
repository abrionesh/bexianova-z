# Contrato: motor de IA, registro de coste y guarda de gasto (simulado)

> Estado: **propuesta para revisión de Z**. Solo documentación: no añade ni modifica código.
> Origen: puerto `GeneradorTexto`, enrutado por tarea y reglas de coste del Plan de Fase 1, y registro de tareas de IA del informe técnico.
> Alcance: adaptador **simulado**. No fija proveedores, precios ni topes: son configuración privada y nunca se guardan en este repositorio.

## 1. Principios

1. **Simulado por defecto, coste cero.** Ningún proveedor real se conecta sin autorización expresa. Sin ella, cualquier intento devuelve `SIN_PROVEEDOR_AUTORIZADO` sin tocar la red.
2. **Sin llamada a IA no es sin coste operativo.** Toda tarea se registra, haya o no llamada: duración, resultado, si se reutilizó y el coste si lo hubo.
3. **Guarda de gasto.** Antes de cada llamada se comprueba el tope por negocio y el tope global. Si se supera, no se llama y se registra `rechazada_por_tope`. Aviso al 80 %. Los importes vienen de configuración privada.
4. **Datos mínimos.** Al proveedor solo va el contexto necesario, en fragmentos con su fuente. Nunca el volcado de una cuenta ni datos de otro negocio.
5. **La fuente es dato no fiable.** El texto de webs, reseñas y documentos se delimita como datos. El modelo no tiene acceso a herramientas y su salida se valida contra un esquema estricto antes de usarse.
6. **No inventar.** Sin evidencia en las fuentes, el campo queda vacío. Precios, plazos, garantías y horarios solo si figuran en ellas.
7. **Reutilizar no cuesta.** La misma entrada (mismo hash) devuelve el resultado guardado sin nueva llamada.
8. **Intercambiable por configuración.** Cambiar de proveedor no toca el dominio.

## 2. Tipos (orientativos, TypeScript)

```ts
type Resultado<T> = { ok: true; valor: T } | { ok: false; error: ErrorIA };

interface ErrorIA {
  codigo: 'SIN_PROVEEDOR_AUTORIZADO' | 'TOPE_SUPERADO' | 'CUOTA_PROVEEDOR' | 'TRANSITORIO'
        | 'SALIDA_INVALIDA' | 'CONTENIDO_RECHAZADO' | 'ENTRADA_EXCESIVA';
  mensajeUsuario: string; // español de España
  reintentable: boolean;
}

type TipoTarea = 'analizar_web' | 'redactar_post' | 'responder_resena' | 'resumir_documento' | 'mejorar_tono';
type NivelCreatividad = 'rapido' | 'equilibrado' | 'maxima'; // el usuario nunca elige modelos

interface Fragmento { fuenteId: string; texto: string } // texto = dato no fiable

interface SolicitudTexto {
  negocioId: string;
  tipo: TipoTarea;
  nivel: NivelCreatividad;
  instruccionesId: string; // instrucciones versionadas en el repositorio
  contexto: Fragmento[];
  esquemaSalidaId: string;
  claveIdempotencia: string;
}

interface SalidaTexto {
  contenido: unknown; // ya validado contra esquemaSalidaId
  fuentesUsadas: string[];
  proveedor: string;
  modelo: string | null;
  tokensEntrada: number | null;
  tokensSalida: number | null;
  costeRealEur: number | null;
}

interface RegistroTareaIA {
  id: string;
  negocioId: string;
  tipo: TipoTarea;
  nivel: NivelCreatividad;
  entradaHash: string;
  estado: 'encolada' | 'ejecutando' | 'hecha' | 'fallida' | 'caducada';
  proveedor: string;
  modelo: string | null;
  llamadaIA: boolean;
  reutilizada: boolean;
  resultado: 'ok' | 'error' | 'rechazada_por_tope' | 'rechazada_por_esquema';
  codigoError: string | null;
  intentos: number;
  iniciadaEn: string; // ISO 8601 UTC
  finalizadaEn: string | null;
  duracionMs: number | null;
  tokensEntrada: number | null;
  tokensSalida: number | null;
  costeEstimadoEur: number | null;
  costeRealEur: number | null;
}
```

## 3. Puerto

```ts
interface GeneradorTexto {
  estimarCoste(solicitud: SolicitudTexto): Promise<Resultado<{ costeEstimadoEur: number; tokensEstimados: number }>>;
  generar(solicitud: SolicitudTexto): Promise<Resultado<SalidaTexto>>;
}
```

El registro (`RegistroTareaIA`) lo escribe el dominio alrededor del puerto, no cada adaptador, para que sea igual con cualquier proveedor.

## 4. Enrutado por tarea

- Una tabla de configuración asigna a cada pareja tarea y nivel una lista de proveedores por prioridad. Se cambia sin desplegar código.
- Política por defecto del plan: opción económica para el primer borrador; opción premium solo si el usuario la pide, si el primer intento falla o si el contenido es sensible.
- Si el proveedor prioritario falla o agota su cuota, se prueba el siguiente y el cambio queda registrado en la auditoría.
- Un proveedor deshabilitado nunca se selecciona, aunque esté en la tabla.

## 5. Escenarios del simulador

| Escenario | Efecto |
|---|---|
| `ok` | Salida válida y coste cero |
| `salida_invalida` | La salida no cumple el esquema: `SALIDA_INVALIDA` |
| `cuota_proveedor` | `CUOTA_PROVEEDOR`; se prueba la alternativa |
| `transitorio_una_vez` | Primer intento `TRANSITORIO`, segundo correcto |
| `tope_superado` | `TOPE_SUPERADO` antes de llamar |
| `fuente_con_inyeccion` | Un fragmento intenta dar órdenes al modelo |
| `contexto_sin_evidencia` | Faltan datos: los campos quedan vacíos |

## 6. Pruebas de contrato

| ID | Qué comprueba |
|---|---|
| CT-IA-01 | El adaptador simulado es el predeterminado y el coste es cero |
| CT-IA-02 | Un proveedor real sin autorización devuelve `SIN_PROVEEDOR_AUTORIZADO` sin red |
| CT-IA-03 | Una salida que no cumple el esquema se rechaza y no se propaga |
| CT-IA-04 | La misma entrada dos veces: `reutilizada = true`, coste cero y una sola llamada |
| CT-IA-05 | Con `cuota_proveedor` se usa la alternativa y el cambio queda registrado |
| CT-IA-06 | Con `tope_superado` no hay llamada y el registro dice `rechazada_por_tope` |
| CT-IA-07 | Al 80 % del tope se emite un aviso |
| CT-IA-08 | Con `fuente_con_inyeccion` el texto no altera las instrucciones ni la salida y no hay herramientas |
| CT-IA-09 | Con `contexto_sin_evidencia` los campos quedan vacíos y no se inventa ninguna cifra |
| CT-IA-10 | El contexto enviado solo contiene fragmentos del negocio solicitante |
| CT-IA-11 | Toda tarea, también las fallidas, deja registro con duración, resultado, reutilización y coste |
| CT-IA-12 | Se muestra el coste estimado antes de generar y el coste real después |
| CT-IA-13 | Los reintentos solo se hacen en errores transitorios |

## 7. Medición de calidad

- Cada fixture lleva un resultado esperado revisado a mano.
- Métrica 1: porcentaje de campos obligatorios correctos. El 80 % es un umbral propuesto, no una promesa.
- Métrica 2: recuento de datos inventados, que debe ser **cero**. Pesa más que la métrica 1.
- La prueba incluye webs que el equipo no haya usado para ajustar las reglas.

## 8. Fuera de alcance

Proveedores reales, precios, contratos de encargo de tratamiento, imágenes y vídeo (puertos propios), y cualquier cifra de gasto.

## 9. Preguntas abiertas para Z

1. ¿El registro mínimo de ahora vive en una tabla propia o ya en `ai_jobs` del Sprint 3?
2. ¿Dónde se guarda la configuración de enrutado y de topes? Debe ser privada y fuera del repositorio.
3. ¿Cómo se vincula `claveIdempotencia` con la deduplicación por hash de URL ya existente?
