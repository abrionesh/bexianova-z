// ESLint del monorepo BexIA — TypeScript estricto, cero `any` sin justificar (convención docs/convenciones.md).
// apps/web se revisa sin tipos (los tipos de Next/JDX tienen su propia configuración); el resto, con tipos.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      'apps/web/next-env.d.ts',
      // Migraciones CommonJS de node-pg-migrate: SQL declarativo, sin tipos.
      'infra/migraciones/**',
      '**/*.mjs',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      'no-console': 'warn',
    },
  },
  // apps/web se revisa con las reglas recomendadas sin comprobación de
  // tipos (una por cada configuración del array recomendado).
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['apps/web/**/*.{js,jsx,ts,tsx}'],
  })),
  prettier,
);
