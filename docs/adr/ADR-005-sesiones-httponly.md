# ADR-005 — Sesiones httpOnly con CSRF frente a tokens en localStorage

- **Estado:** Propuesto (pendiente de ratificación del fundador)
- **Fecha:** 2026-12-04

## Contexto

BexIA es móvil primero con web: la aplicación se sirve por SSR/API y no existe app nativa en el MVP. La autenticación es email y contraseña con hash Argon2id (Google OAuth como alternativa), con verificación de email obligatoria antes de publicar o conectar redes. Un token de sesión almacenado en localStorage sería legible por cualquier script de la página, de modo que un solo XSS expondría la superficie de robo de tokens en el cliente (capítulo 5.1 del informe técnico).

## Decisión

Las sesiones se materializan en cookies httpOnly + Secure + SameSite=Lax, con rotación al autenticar, caducidad absoluta de 7 días y de inactividad de 24 horas, lista de sesiones activas visible y revocación individual en el panel. Todas las mutaciones de la web llevan token CSRF sincronizado por sesión; los webhooks entrantes se autentican por firma, no por cookie. La app móvil-first no usa tokens almacenados en localStorage.

## Consecuencias

La superficie de robo de tokens en el cliente es nula: el JavaScript de la página no puede leer la cookie de sesión. La rotación al autenticar y la revocación de sesiones (individual desde el panel y total al restablecer la contraseña) acotan la ventana de un posible secuestro; el riesgo de sesión secuestrada por XSS o CSRF se cubre con pruebas (OWASP A01/A07, historia S1-031 del Sprint 1). El token CSRF sincronizado protege las mutaciones de la web sin exponer credenciales de sesión al cliente.

## Alternativas descartadas

Tokens en localStorage: descartados porque la app móvil-first no usa tokens almacenados en localStorage; un token legible por JavaScript ofrecería superficie de robo en el cliente (capítulo 5.1 del informe técnico).
