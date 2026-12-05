# ADR-002 — PostgreSQL única con esquemas por módulo

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El flujo negocio → contenido → publicación exige consistencia transaccional: el análisis de la web, la generación del lote, la revisión, la aprobación y la programación de las publicaciones deben comprometerse y revertirse como un todo coherente, sin coordinación distribuida. Repartir el estado entre varias bases de datos rompería esa garantía. El modelo del informe técnico usa PostgreSQL como única base de datos relacional del monolito, con esquemas por módulo de dominio (identity, business, content, social, billing, audit) para preservar fronteras sin repartir el estado (capítulo 3.1).

## Decisión

PostgreSQL es la única base de datos relacional del monolito, con un esquema por módulo de dominio (identity, business, content, social, billing, audit). Las fronteras entre módulos son lógicas: se preservan los límites sin distribuir el estado. Todas las claves primarias son UUID (v4 en aplicación; se evalúa v7 para ordenamiento temporal cuando el volumen lo aconseje), todas las tablas llevan created_at y updated_at en UTC, y el borrado es lógico (deleted_at) hasta la purga física descrita en la política de retención (ADR-009).

## Consecuencias

La consistencia transaccional del flujo negocio-contenido-publicación queda garantizada en una sola base de datos. Las fronteras lógicas por esquema mantienen el desacoplamiento entre módulos sin repartir el estado, de modo que una futura extracción de un módulo a su propio servicio (si el producto escala, ADR-001) encuentra la frontera ya trazada. La disciplina exigida es no cruzar jamás esquemas de base de datos entre módulos.

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
