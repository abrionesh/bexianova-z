# ADR-007 — BullMQ sobre Redis para colas persistentes

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El monolito modular (ADR-001) resuelve el asíncrono con colas: la generación de contenido y la publicación programada no pueden bloquear la petición HTTP, y los trabajos necesitan reintentos, prioridades por dominio y observabilidad independiente. Cada trabajo debe encapsular su idempotencia, de modo que reintentos y dobles despachos no dupliquen efectos, y los trabajos muertos tras agotar reintentos no pueden desaparecer en silencio (capítulo 2.5 del informe técnico).

## Decisión

Se usan colas persistentes sobre Redis con BullMQ, con la misma base de código que los workers, separadas por dominio para poder priorizarlas y observarlas de forma independiente: analisis-web, generacion-lote, regeneracion-post, publicacion, emails y rgpd-export. Cada cola define sus reintentos con espera exponencial (por ejemplo, 3 con 1, 5 y 15 minutos en analisis-web; 3 con 1, 10 y 60 minutos en publicacion; 5 en emails antes de marcar el envío como fallido y visible en panel).

## Consecuencias

Se obtienen reintentos, prioridades y observabilidad sin introducir un broker adicional. Los trabajos muertos tras agotar reintentos van a una cola de revisión manual visible en el panel de administración, nunca desaparecen en silencio. La reserva de programaciones usa SELECT ... FOR UPDATE SKIP LOCKED, que garantiza exactamente-un-lanzamiento por programación, y el generador de lote y el publicador comprueban el estado previo antes de reintentar, de modo que la idempotencia encapsulada evita duplicados.

## Alternativas descartadas

Introducir un broker adicional: descartado porque BullMQ sobre Redis ya aporta reintentos, prioridades y observabilidad sin sumar un componente más que operar (tabla 25 del informe técnico).
