# Registro de decisiones de arquitectura (ADR)

Las decisiones estructurales del proyecto se registran como ADR numerados en esta carpeta, cada uno con contexto, decisión, consecuencias y alternativas descartadas (informe técnico, capítulo 7.9). El estado inicial de todos es «Propuesto», a la espera de ratificación del fundador.

Cada ADR puede ser reemplazado por otro que lo cite; ningún ADR se borra ni se edita retrospectivamente.

## Índice

| Número                                          | Título                                                                  | Estado    |
| ----------------------------------------------- | ----------------------------------------------------------------------- | --------- |
| [ADR-001](ADR-001-monolito-modular.md)          | Monolito modular con workers, no microservicios                         | Propuesto |
| [ADR-002](ADR-002-postgresql-unica.md)          | PostgreSQL única con esquemas por módulo                                | Propuesto |
| [ADR-003](ADR-003-puerto-proveedor-ia.md)       | Puerto de dominio para el proveedor de IA                               | Propuesto |
| [ADR-004](ADR-004-aprobacion-humana.md)         | Aprobación humana como invariante de dominio y de base de datos         | Propuesto |
| [ADR-005](ADR-005-sesiones-httponly.md)         | Sesiones httpOnly con CSRF frente a tokens en localStorage              | Propuesto |
| [ADR-006](ADR-006-tokens-cifrados-kms.md)       | Tokens sociales cifrados con AES-256-GCM y clave en KMS                 | Propuesto |
| [ADR-007](ADR-007-bullmq-redis.md)              | BullMQ sobre Redis para colas persistentes                              | Propuesto |
| [ADR-008](ADR-008-stripe-billing.md)            | Stripe Billing como fuente de verdad de cobros y facturas               | Propuesto |
| [ADR-009](ADR-009-soft-delete.md)               | Soft delete con purga física y excepciones fiscales                     | Propuesto |
| [ADR-010](ADR-010-almacen-objetos.md)           | Almacén de objetos con bucket público solo para lo aprobado y publicado | Propuesto |
| [ADR-011](ADR-011-diferir-entidades-futuras.md) | Diferir las entidades de módulos futuros                                | Propuesto |
| [ADR-012](ADR-012-autenticacion-sprint1.md)     | Especificación de autenticación del Sprint 1                            | Propuesto |
