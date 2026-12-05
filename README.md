# BexIA · monorepo del MVP

Monolito modular con workers (ADR-001) en TypeScript estricto: la API en `apps/api`
(Fastify), la web móvil-primero en `apps/web` (Next.js), el dominio puro en
`packages/dominio` y los puertos intercambiables en `packages/compartido` y
`packages/adaptadores`.

- Decisiones: [`docs/adr/`](docs/adr/README.md) · Convenciones: [`docs/convenciones.md`](docs/convenciones.md)
- Plan del sprint y especificación de autenticación: anexos A–E del paquete de arranque (documento de trabajo externo) y ADR-011/ADR-012.
- Principios de trabajo del proyecto: [`docs/PRINCIPIOS.md`](docs/PRINCIPIOS.md)

## Arranque en tres comandos

```bash
make instalar   # copia .env.example → .env e instala dependencias
make subir      # docker compose: PostgreSQL 16 + Redis 7 con healthchecks
make migrar     # aplica las migraciones (política expandir-migrar-contraer)
```

Sin Docker (por ejemplo, en el sandbox de desarrollo): `npm run db:local` arranca
un PostgreSQL 16 embebido para pruebas y desarrollo local.

## Comandos

| Comando                               | Qué hace                                               |
| ------------------------------------- | ------------------------------------------------------ |
| `make probar` (o `npm run ci:local`)  | lint + tipos + pruebas de unidad e integración         |
| `npm run test:unidad`                 | pruebas puras (dominio, adaptadores, API sin E/S real) |
| `npm run test:integracion`            | pruebas con PostgreSQL real efímero                    |
| `npm run dev:api` / `npm run dev:web` | API en :3000 / web en :3001                            |
| `make limpiar`                        | detiene servicios y borra volúmenes y datos locales    |

## Estructura (capítulo 7.4 del informe técnico)

```
apps/
  web/            # Next.js, móvil primero
  api/            # monolito modular: API + módulos de dominio
    src/modulos/  # identidad, negocios, contenido, social, pagos, compartido
packages/
  dominio/        # tipos y reglas puras (sin E/S)
  adaptadores/    # argon2id, email simulado; openai/meta/stripe más adelante
  ui/             # componentes compartidos
infra/            # docker-compose, migraciones, semillas, scripts
docs/             # adr, convenciones, runbook, api, diagramas, legal
tests/            # E2E y utilidades de pruebas
```

## Estado del Sprint 1 (BEX-001 · cuentas de usuario)

- [x] T-S1-001 Repositorio con la estructura del cap. 7.4
- [x] T-S1-002 Esqueletos de apps/web y apps/api con Dockerfile de producción
- [x] T-S1-003 Packages de dominio y compartido sin E/S ni SDKs
- [x] T-S1-007 TypeScript estricto, ESLint y Prettier
- [x] T-S1-008 Validación Zod en el borde + errores RFC 7807 en español
- [x] T-S1-011/012 docker-compose local y comandos del Makefile
- [x] Migraciones: siete tablas de identidad y auditoría (anexo C.1, ADR-011)
- [x] T-S1-037+ Endpoints del anexo C.2: registro, verificación con reenvío,
      login con bloqueo progresivo, logout, recuperación/restablecimiento,
      perfil, sesiones propias, consentimientos y consulta de auditoría
      (53 pruebas de integración + 33 unitarias en verde; umbrales en ADR-012)
- [x] Pantallas del recorrido de cuenta (portada, alta, acceso, revisa tu
      email, verificación, recuperar, restablecer, cuenta y legal) con CORS
      con credenciales y CSRF de doble envío
- [x] Recorrido E2E en Chromium con viewport móvil 375×667 (PT-S1-CL01-04 y
      E01-03): `npm run test:e2e`; CI completo con `npm run ci:completo`
- [x] Rol de administración (tabla 24): migración de la columna `rol`, concesión
      fuera de banda con `npm run promover-admin --workspace @bexia/api --
  --email=…` (auditada como `admin.rol_concedido`) y
      `GET /api/v1/admin/audit-logs` con 200 paginada por cursor opaco, rango
      máximo de 90 días y auto-auditoría de cada consulta
- [ ] main protegida: pendiente de remoto real (sin gasto de plataformas, decisión D-2)

> Entorno de pruebas: sin datos personales reales, sin despliegue público y sin gasto
> (regla del plan de diciembre). Todo bug corregido se cierra con su prueba de
> regresión en el mismo pull request.
