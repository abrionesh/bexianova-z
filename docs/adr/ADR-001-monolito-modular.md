# ADR-001 — Monolito modular con workers, no microservicios

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El equipo es pequeño y el dominio aún está en descubrimiento: los microservicios multiplican el coste operativo (despliegues, contratos entre servicios, trazabilidad distribuida completa) sin resolver ningún problema real de un producto que aún no tiene clientes en volumen. El flujo de BexIA es un dominio cohesionado con una fuerte secuencia (web → perfil → generación → revisión → publicación); partirlo en servicios crearía fronteras artificiales que cambiarían en cada iteración. Además, el único requisito asíncrono real —la generación de contenido y la publicación programada— se puede resolver con colas dentro del propio despliegue (capítulo 2.1 del informe técnico).

## Decisión

Se adopta un monolito modular con procesos separados para la aplicación web/API y los workers de colas; no microservicios en el MVP. Los módulos internos (Identidad, Negocios y webs, Contenido e IA, Social y publicación, Pagos y facturación) se comunican solo a través de interfaces explícitas de su capa de dominio, nunca cruzando esquemas de base de datos entre módulos. Así se obtiene el desacoplamiento temporal sin el desacoplamiento de despliegue.

## Consecuencias

El precio de la decisión es la disciplina: las fronteras internas ya existen, de modo que si el producto escala, la extracción de un servicio (por ejemplo, el motor de generación) es una cirugía menor y no una reescritura. El asíncrono se resuelve con colas dentro del monolito, bajo el patrón «monolito modular con workers» (ADR-007 registra la tecnología concreta). Las fronteras internas preparan una extracción futura sin pagarla por adelantado.

## Alternativas descartadas

Microservicios en el MVP: multiplican el coste operativo (despliegues, contratos entre servicios, trazabilidad distribuida completa) sin resolver ningún problema real de un producto que aún no tiene clientes en volumen, y parten un dominio cohesionado en fronteras artificiales que cambiarían en cada iteración (capítulo 2.1 del informe técnico).
