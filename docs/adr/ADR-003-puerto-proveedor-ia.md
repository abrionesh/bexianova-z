# ADR-003 — Puerto de dominio para el proveedor de IA

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El motor de generación de contenido depende de un proveedor externo de IA, y el producto no puede quedar atado a una marca: los proveedores cambian de precios, modelos y SDKs, y las pruebas deben poder ejecutarse sin llamadas reales. Además, cada llamada tiene un coste que debe ser trazable y sus prompts deben ser reproducibles. La estrategia de proveedor desacoplado se define en el capítulo 2.8 del informe técnico.

## Decisión

El motor de generación se consume a través de un puerto de dominio (interfaz GeneradorContenido) con dos implementaciones: el proveedor primario configurado y un simulado para pruebas. La aplicación nunca conoce marcas, SDKs ni formatos de proveedor: trabaja con tipos propios (PerfilNegocio → LotePropuesto). El cambio de proveedor es de configuración (variables de entorno) más, como mucho, un adaptador nuevo, nunca una reescritura de la lógica de negocio.

## Consecuencias

El cambio de proveedor se resuelve por configuración, y las pruebas se ejecutan contra el simulado. Cada llamada registra en ai_jobs y ai_job_results el proveedor, el modelo, tokens y coste con hash del prompt (auditoría de coste y reproducibilidad), lo que da trazabilidad de coste y prompts. Los prompts se versionan en el repositorio como código, con pruebas de regresión sobre salidas simuladas. La política de datos con el proveedor (encargo de tratamiento, no entrenamiento con los datos) es requisito de contratación y debe verificarse legalmente por caso.

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
