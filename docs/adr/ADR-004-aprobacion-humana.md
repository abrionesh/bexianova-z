# ADR-004 — Aprobación humana como invariante de dominio y de base de datos

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El principio 3 del producto exige que nada se publique sin la revisión del propietario. Una comprobación solo en la interfaz, o solo en el código de aplicación, dejaría la regla a merced de cualquier vía de acceso que la omitiera (un script, un despliegue parcial, un acceso directo a la base de datos). Por eso la aprobación previa se materializa en dos capas: la guarda de aplicación y el trigger de base de datos (restricción RN-01 del informe técnico). Nada publica jamás sin approved_at.

## Decisión

La aprobación humana es una invariante del dominio reforzada en la base de datos, no una comprobación de interfaz. La regla RN-01 (aprobación previa inviolable) se aplica en la capa de dominio y se refuerza con restricciones de base de datos: schedules solo admite posts con approved_at no nulo; un trigger impide insertar o actualizar programaciones que apunten a posts sin aprobar, y otro impide des-aprobar un post con programaciones activas sin cancelarlas antes. Ningún código puede publicar un post sin approved_at distinto de nulo; la restricción existe también a nivel de base de datos.

## Consecuencias

Ninguna vía de acceso, incluida la base de datos, puede publicar un post sin aprobación. Se registra quién y cuándo aprobó: posts.approved_by y approved_at, más el audit_log del evento de aprobación. El índice parcial sobre content.posts (approved_at) WHERE approved_at IS NOT NULL soporta las consultas del calendario y de la cola de revisión. En el Sprint 1 la regla queda ya especificada como regla de dominio con prueba pura (PT-S1-U10), sin trigger prematuro hasta que exista el módulo de publicaciones (ADR-011).

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
