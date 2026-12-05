# Imagen de producción de la web (T-S1-002). Next.js en modo standalone.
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
COPY tsconfig.base.json ./
COPY apps/web/ apps/web/
RUN npm run build --workspace @bexia/web

FROM node:24-alpine AS ejecucion
WORKDIR /app
ENV NODE_ENV=produccion
ENV PUERTO=3000
COPY --from=compilacion /app/apps/web/.next/standalone ./
COPY --from=compilacion /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=compilacion /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
