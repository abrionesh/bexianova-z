# ADR-011 — Diferir las entidades de módulos futuros

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

El plan detallado v1.0 creaba en el Sprint 1 el esqueleto de las 22 entidades del informe técnico; 20 pertenecen a módulos de los sprints 2 a 7 y tres tablas ops duplicaban el registro que ya mantienen la herramienta de migraciones y el pipeline (hallazgos H-07 y H-08 de la revisión v1.1).

## Decisión

Cada sprint crea las tablas de su módulo cuando su diseño se valida. El Sprint 1 crea solo las siete tablas de identidad y auditoría del anexo C.1; las tablas ops (environments, deployments, migrations) no se crean: el registro de migraciones lo mantiene la herramienta elegida y el de despliegues, el pipeline.

## Consecuencias

Las migraciones nacen más pequeñas y revisables; el coste de crear tablas se paga cuando su diseño está validado. Ninguna regla transversal se pierde: cada restricción RN se materializa en el sprint de su módulo junto a su prueba. La regla RN-01 (aprobación por versión) queda ya especificada como regla de dominio con prueba pura (PT-S1-U10), sin trigger prematuro.

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
