# Imagen de producción de la API (T-S1-002). Compila el monorepo completo
# (workspaces de npm) y ejecuta solo el servidor.
FROM node:24-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/dominio/package.json packages/dominio/
COPY packages/compartido/package.json packages/compartido/
COPY packages/adaptadores/package.json packages/adaptadores/
COPY packages/ui/package.json packages/ui/
RUN npm ci --ignore-scripts || npm install --ignore-scripts
COPY tsconfig.base.json vitest.config.ts eslint.config.mjs ./
COPY packages/ packages/
COPY apps/api/ apps/api/
RUN npm run build --workspace @bexia/dominio --workspace @bexia/compartido \
  --workspace @bexia/adaptadores --workspace @bexia/api

FROM node:24-alpine AS ejecucion
WORKDIR /app
ENV NODE_ENV=produccion
COPY --from=compilacion /app /app
EXPOSE 3000
CMD ["node", "apps/api/dist/servidor.js"]
