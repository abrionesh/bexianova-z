# ADR-010 — Almacén de objetos con bucket público solo para lo aprobado y publicado

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

Instagram y Facebook requieren una URL accesible para publicar una imagen, pero los borradores en revisión no deben ser públicos. Los activos generados se guardan en un almacén de objetos S3-compatible en la misma región UE, y hace falta resolver ambas necesidades a la vez sin exponer contenido no aprobado (capítulo 2.7 del informe técnico). La materialización de este ADR llega con el Sprint 4 en adelante.

## Decisión

El almacén distingue dos clases de objeto: borradores (privados, servidos por URL firmadas de corta vida durante la revisión) y publicados (públicos por URL directa una vez publicados, porque Instagram y Facebook requieren una URL accesible). El bucket público solo contiene activos ya aprobados y publicados; el privado, todo lo demás.

## Consecuencias

Se cumple el requisito técnico de Meta de URLs públicas sin exponer borradores. Los nombres de objeto llevan prefijo por negocio y UUID, sin metadatos EXIF sensibles, que se eliminan al subir; el hash SHA-256 actúa como clave de deduplicación (el mismo activo no ocupa dos veces); las reglas de ciclo de vida mueven los borradores descartados a borrado tras 90 días; y el borrado de cuenta elimina todos los objetos del negocio y versiona la operación. El vídeo (Reels) se modela igual (tipo de activo) pero queda fuera del MVP (RF-27); el diseño del almacenamiento ya lo contempla para no obligar a migraciones.

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
