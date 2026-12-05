# ADR-012 — Especificación de autenticación del Sprint 1

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

La especificación del plan v1.0 dejaba huecos (hallazgo H-06): el token de verificación no tenía tabla, el reenvío no tenía endpoint, el consumo atómico no tenía prueba de concurrencia y los modos de fallo de Redis y del email no estaban escritos como requisito.

## Decisión

Adoptar el anexo C de la propuesta v1.1: tokens persistidos solo por hash; verificación de 24 horas y restablecimiento de 60 minutos con máximo tres vivos; consumo atómico en transacción; reenvío que invalida los tokens anteriores; normalización de email (recorte y minúsculas, unicidad con citext); respuestas indistinguibles frente a enumeración; degradación definida ante caída de Redis y del adaptador de email.

## Consecuencias

La prueba de concurrencia PT-S1-U09 es obligatoria para declarar el consumo atómico; todo cambio de umbral (ventanas, límites, tokens vivos) exige tocar este ADR; el adaptador de email en modo test permite interceptar el enlace sin proveedor contratado (PD-04 se decide en el Sprint 3).

## Umbrales vigentes

Elegidos el 04/12/2026 al implementar los endpoints; el catálogo vivo está en
`apps/api/src/modulos/identidad/limites.ts` (constante `UMBRALES`) y todo cambio
exige tocar esta tabla. Hasta la centralización en Redis (tarea T-S1-045),
rigen por instancia en memoria (regla R7). El grupo «general autenticado» del
anexo C.2 (todas las rutas con sesión) llega con esa misma centralización;
hoy no aplica. El recorrido E2E y el arranque local
recuperan el enlace interceptado por el simulador con
`GET /api/v1/dev/bandeja?email=…`, registrado solo fuera de producción y solo
con el adaptador simulado; con proveedor real responde 503.

| Umbral                           | Valor                          | Dónde se aplica                                                     |
| -------------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| Registro por IP                  | 20 por 15 min                  | `POST /api/v1/auth/register`                                        |
| Registro por email normalizado   | 10 por 15 min                  | `POST /api/v1/auth/register`                                        |
| Login por IP                     | 20 por 15 min                  | `POST /api/v1/auth/login`                                           |
| Login por cuenta                 | 10 por 15 min                  | `POST /api/v1/auth/login`                                           |
| Recuperación por IP              | 20 por 15 min                  | `POST /api/v1/auth/password/forgot`                                 |
| Grupo de autenticación por IP    | 20 por 15 min                  | `POST /api/v1/auth/verify` y `POST /api/v1/auth/password/reset`     |
| Reenvío por email normalizado    | 1 por minuto                   | `POST /api/v1/auth/verify/resend`                                   |
| Fallos hasta el aviso            | 3                              | Escalado CL-05 del login                                            |
| Fallos hasta la verificación     | 4                              | Escalado CL-05 del login                                            |
| Fallos hasta el bloqueo temporal | 5, con sanción de 15 minutos   | Escalado CL-05 del login; sanción persistida en `audit.rate_limits` |
| Tokens vivos de restablecimiento | 3 (el más antiguo se invalida) | Regla R3                                                            |
| Token de verificación            | 24 horas                       | Regla R3                                                            |
| Token de restablecimiento        | 60 minutos                     | Regla R3                                                            |
| Semilla de contraseñas filtradas | 5 valores de 12+ caracteres    | `rutas-auth.ts`; la lista completa llega con su tarea               |

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.

## Tablas de datos

| Tabla                                | Columnas                                                                                                                                                                                              | Reglas                                                                                                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| identity.users                       | id (UUID PK); email (citext, único); password_hash (Argon2id); estado (pendiente, activo, borrado_pendiente); email_verificado_at; password_changed_at; nombre; locale; marcas de tiempo y deleted_at | El hash solo lo escriben los flujos de contraseña; email_verificado_at solo el flujo de verificación; el borrado lógico fija estado y deleted_at a la vez; el cambio de rol exige auditoría.                           |
| identity.sessions                    | id; user_id (FK CASCADE); token_hash (UNIQUE, cookie opaca); csrf_token_hash; ip; user_agent; created_at; last_seen_at; absolute_expires_at (7 días); idle_expires_at (24 h); revoked_at; estado      | Rotación al autenticar; revocación total al restablecer la contraseña; revocación individual desde el panel; el valor en claro de la cookie nunca se almacena ni se registra.                                          |
| identity.password_resets             | id; user_id (FK CASCADE); token_hash (UNIQUE); expires_at (60 minutos); used_at; used_ip; created_at                                                                                                  | La solicitud responde 202 uniforme; máximo tres vivos por usuario; el uso marca used_at, cambia el hash, revoca sesiones y emite auditoría; reutilización o caducidad responden 410; retención de 30 días (propuesta). |
| identity.email_verifications (nueva) | id; user_id (FK CASCADE); token_hash (UNIQUE); expires_at (24 horas); used_at; used_ip; created_at                                                                                                    | Mismo consumo atómico que password_resets; el reenvío invalida los tokens vivos y crea uno nuevo; su uso fija email_verificado_at y promueve la sesión restringida a plena.                                            |
| identity.consent_records             | id; user_id (FK CASCADE); consentimiento (catálogo cerrado: esencial_contrato, mejora_tono, emails_no_transaccionales); version_texto; texto_sha256; accion (concedido, retirado); ip; created_at     | Append-only: permisos de UPDATE y DELETE revocados; en el Sprint 1 solo se registra la concesión del esencial en el alta; los opcionales llegan con su interfaz en el Sprint 8.                                        |
| audit.audit_logs                     | id; actor_id (sin FK, anonimizable); actor_tipo; accion (catálogo cerrado RN-11); entidad_tipo; entidad_id; detalle (jsonb sin datos personales); ip; correlation_id; created_at                      | La consulta de administración limita el rango a 90 días y ella misma se audita; el actor sin clave foránea sobrevive a la purga de la cuenta.                                                                          |
| audit.rate_limits                    | id; clave (IP, email normalizado o id de usuario); grupo; tipo (aviso, verificacion, bloqueo_temporal); motivo; iniciado_at; expira_at; creado_por                                                    | Persiste solo sanciones, no los 429 normales; escalado progresivo CL-05; todo bloqueo manual exige rol admin y auditoría; retención de 180 días (propuesta).                                                           |

## Reglas de dominio

- R1. Normalización del email: recorte de espacios y plegado a minúsculas antes de comparar; unicidad con citext; la forma original se conserva para su visualización.
- R2. Anti-enumeración: el registro responde 409 sin datos de la cuenta existente; la recuperación responde 202 con cuerpo y retardo idénticos exista o no; el login responde 401 genérico.
- R3. Tokens: verificación (24 horas) y restablecimiento (60 minutos) se persisten solo por hash, son de un solo uso y admiten un máximo de tres vivos por usuario.
- R4. Consumo atómico: UPDATE condicional (used_at nulo y caducidad vigente) dentro de una transacción que además escribe el hash nuevo, revoca sesiones y emite auditoría; sin fila afectada la respuesta es 410 o 404. La prueba PT-S1-U09 exige exactamente un ganador ante usos concurrentes.
- R5. Reenvío: genera un token nuevo e invalida los vivos anteriores; el enlace caducado ofrece el reenvío; límite por email normalizado.
- R6. Protección antes y después de iniciar sesión: sesión restringida hasta verificar el email (403 en acciones sensibles, RN-10); rotación al autenticar; revocación total al restablecer.
- R7. Caída de Redis: /ready responde 503; la autenticación sigue operativa con límite básico por instancia en memoria y alerta inmediata; al volver Redis se restaura el límite central.
- R8. Fallo del adaptador de email: el alta nunca revierte; el fallo queda registrado, el usuario ve un aviso en español y el reenvío permite completar la verificación; los reintentos automáticos llegan con las colas del Sprint 3.
