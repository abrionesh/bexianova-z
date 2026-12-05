# Convenciones de código, commits y ramas

Convenciones de trabajo del monorepo BexIA. Proceden del capítulo 7.5 del informe
técnico y del anexo B del paquete de arranque del Sprint 1, y reflejan el toolchain real
del repositorio. Se aplican en la revisión de cada pull request: si un cambio incumple
una de estas reglas, el pull request se queda bloqueado hasta que se corrige.

## Código

- TypeScript estricto, sin `any` salvo justificación en comentario. El lint lo activa
  como error (`@typescript-eslint/no-explicit-any` en `eslint.config.mjs`) y el
  compilador corre con `strict` y `noUncheckedIndexedAccess`, entre otras opciones
  exigentes de `tsconfig.base.json`.
- Nombres en español para los conceptos de dominio (`Post`, `Lote`, `Programacion`) y en
  inglés técnico para la infraestructura.
- Las funciones de dominio son puras y verificables fuera de la entrada/salida: viven
  en `packages/dominio`, sin E/S ni SDKs, y se prueban de forma directa.
- Los módulos no se importan entre sí cruzando capas: solo a través de sus interfaces
  públicas, documentadas en el propio módulo.

## Validación en el borde

- Los esquemas de entrada se validan en la capa HTTP con Zod.
- El dominio confía en sus tipos y no revalida lo que ya pasó el borde.
- Los errores se devuelven por campo, en formato RFC 7807 (problem+json) y en español
  de España.

## Commits

- Conventional Commits con tipo estándar y mensaje en español; por ejemplo:
  `feat: cola de revisión accesible en móvil`.
- El mensaje explica el qué y el porqué; los detalles van en el pull request, no en el
  commit.

## Ramas

- `main` es la rama protegida; el trabajo se hace en ramas cortas de feature.
- Las etiquetas de versión se crean solo desde `main`.
- El push a `main` ejecuta el pipeline completo; el despliegue continuo llega con el
  staging aprobado (decisión D-2).
- Estado real, sin adornos: la protección efectiva de `main` está pendiente de que
  exista el remoto real, porque el proyecto no contrata plataformas todavía (regla de
  sin gasto). Hasta entonces la protección es convencional: nada se fusiona
  directamente en `main`; todo cambio pasa por pull request con su checklist.

## Pull requests

- Todo pull request se abre con la plantilla
  [`docs/plantillas/pull-request.md`](plantillas/pull-request.md).
- La checklist cubre pruebas y trazabilidad, documentación afectada, validación en el
  borde, secretos, accesibilidad y prueba de regresión cuando el PR corrige un bug.
- Gate documental: un pull request que cambia comportamiento sin cambiar documentación
  queda bloqueado por el propio equipo de revisión. Es la respuesta al riesgo RB-02
  (PR sin documentación) del plan del sprint.

## Pruebas

- Las pruebas corren con vitest, en dos proyectos: `unidad` e `integracion`
  (`npm run test:unidad`, `npm run test:integracion`; `npm run test` ejecuta ambas).
- Las pruebas de unidad no tocan la E/S: dominio, adaptadores y API sin entrada/salida
  real.
- Las pruebas de integración corren contra un PostgreSQL real efímero que se arranca
  para la sesión y se destruye después.
- Todo bug corregido se cierra con su prueba de regresión en el mismo pull request que
  lo corrige; sin ella, el bug no se considera cerrado.

## Herramientas

| Herramienta                 | Papel en el repositorio                                      |
| --------------------------- | ------------------------------------------------------------ |
| npm workspaces              | Monorepo con `apps/*` y `packages/*`                         |
| TypeScript (`tsc --noEmit`) | Tipado estricto en todos los workspaces (`npm run tipos`)    |
| ESLint 9                    | Flat config con typescript-eslint; cero `any` sin justificar |
| Prettier                    | Formato de código y documentación (`npm run formato`)        |
| vitest                      | Pruebas de unidad y de integración                           |
| node-pg-migrate             | Migraciones con la política expandir-migrar-contraer         |
| Fastify                     | API HTTP de `apps/api`                                       |
| Next.js                     | Web móvil primero de `apps/web`                              |
| @node-rs/argon2             | Hash de contraseñas con Argon2id                             |
