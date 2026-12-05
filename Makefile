# BexIA · comandos del entorno local (T-S1-012)
# Los tres pasos de instalación funcionan en una máquina limpia: instalar → subir → migrar.

.PHONY: instalar subir parar limpiar migrar sembrar probar ci dev

instalar: ## Copia .env si falta e instala dependencias
	@test -f .env || cp .env.example .env
	npm install
	@echo "Listo. Revisa .env (los valores por defecto valen para local)."

subir: ## Levanta PostgreSQL 16 y Redis 7 con healthchecks
	docker compose -f infra/docker-compose.yml up -d
	@echo "Servicios arriba. Espera a que el healthcheck pase: docker compose -f infra/docker-compose.yml ps"

parar: ## Detiene los servicios sin borrar datos
	docker compose -f infra/docker-compose.yml down

limpiar: ## Detiene los servicios y borra volúmenes y datos locales
	docker compose -f infra/docker-compose.yml down -v
	rm -rf .cache/pg
	@echo "Entorno limpio."

migrar: ## Aplica las migraciones pendientes (política expandir-migrar-contraer)
	npm run migrar

sembrar: ## Carga datos sintéticos de prueba (nunca datos reales)
	node --env-file-if-exists=.env infra/scripts/siembra.mjs

probar: ## CI local completo: lint, tipos y pruebas
	npm run ci:local

ci: probar

dev: ## Arranca la API en local (puerto 3000)
	npm run dev:api

ayuda: ## Muestra esta ayuda
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

.DEFAULT_GOAL := ayuda
