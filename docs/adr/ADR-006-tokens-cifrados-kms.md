# ADR-006 — Tokens sociales cifrados con AES-256-GCM y clave en KMS

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

Los tokens de Meta se obtienen por OAuth 2.0 con intercambio a token de larga duración, con refresco proactivo antes de la expiración y flujo guiado de reconexión si caducan. Su robo permitiría suplantar la publicación del negocio, por lo que la regla del informe técnico es que nunca estén en texto plano (capítulo 5.2), ni en la base de datos ni en el código ni en los registros. La materialización de este ADR llega con el Sprint 7.

## Decisión

Los tokens sociales se cifran con AES-256-GCM usando una clave maestra gestionada en el KMS del proveedor de nube, con sobre-cifrado por entorno y rotación anual. La clave de cifrado no vive en la base de datos ni en el código.

## Consecuencias

Se cumple la regla «nunca en texto plano», con rotación y auditoría (se materializa en el Sprint 7). Los patrones de token (prefijos EAA..., EAJ...) y los campos sensibles se filtran en el logger por lista de deny por defecto, y los logs de desarrollo usan datos sintéticos. Los tokens de verificación de Meta nunca van a caché compartida: solo a la tabla cifrada correspondiente (capítulo 2.6).

## Alternativas descartadas

No registrada en las fuentes; documentar si esta decisión se reabre.
