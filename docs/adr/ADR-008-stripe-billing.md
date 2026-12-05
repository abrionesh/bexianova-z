# ADR-008 — Stripe Billing como fuente de verdad de cobros y facturas

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

La historia de usuario HU-06 exige una suscripción clara con IVA del 21 % para clientes españoles y factura automática con numeración correlativa (BEX-AAAA-NNNNNN) reservada en transacción para evitar huegos por concurrencia. Resolver el cálculo del impuesto, los reintentos de cobro (past_due) y la idempotencia de los webhooks en casa sería construir un sistema de facturación paralelo al de un especialista (capítulo 2.10 del informe técnico). La materialización de este ADR llega con el Sprint 6.

## Decisión

Stripe actúa como proveedor de pago y de facturación de suscripciones (Billing): precios con impuestos incluidos configurados por plan y cálculo del IVA del 21 % para clientes españoles. El flujo es: alta de cliente → sesión de checkout → suscripción activa tras webhook (verificado por firma) → factura emitida y almacenada (PDF en almacén de objetos, metadatos en la tabla invoices). El estado local de la suscripción se mantiene de forma idempotente a partir de los webhooks (Sprint 6).

## Consecuencias

El cálculo del IVA y los reintentos de cobro los resuelve el especialista. La fuente de verdad del estado de la suscripción es la tabla local actualizada por webhook, nunca una consulta síncrona a Stripe en cada petición; los webhooks se procesan de forma idempotente (clave por evento). Los reintentos de cobro (past_due) los gestiona Stripe con la configuración de 3 intentos/7 días, y BexIA degrada suavemente (no nuevos lotes, datos intactos). El detalle fino de la configuración fiscal de Stripe (tipo de impuesto por cliente, facturación electrónica) se fija durante la implementación con la documentación vigente y la revisión legal ya señalada.

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
