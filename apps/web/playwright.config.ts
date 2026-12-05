// Recorrido E2E en Chromium con viewport móvil 375×667 (PT-S1-CL03/CL04 y
// PT-S1-E01..E03). Los escenarios son secuenciales: comparten una sola
// pila (PostgreSQL embebido, API en 3000 y web en 3001).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests-e2e',
  timeout: 45_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3001',
    viewport: { width: 375, height: 667 },
    isMobile: true,
    hasTouch: true,
    locale: 'es-ES',
  },
  globalSetup: './tests-e2e/preparacion.ts',
});
