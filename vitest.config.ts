// Pruebas del monorepo: unidad (todo lo que no toca E/S real) e integración
// (con PostgreSQL real efímero arrancado por la preparación global).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unidad',
          include: ['packages/*/tests/**/*.test.ts', 'apps/api/tests/unidad/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integracion',
          include: ['apps/api/tests/integracion/**/*.test.ts'],
          globalSetup: ['apps/api/tests/integracion/preparacion-global.ts'],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
