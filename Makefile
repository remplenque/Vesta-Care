# Vesta Care — comandos del MVP. `make help` lista todo.
SHELL := /bin/bash
UV ?= $(shell command -v uv || echo $(HOME)/.local/bin/uv)
PY := .venv/bin/python
export VESTA_ROOT := $(CURDIR)

.PHONY: help install up down dev api sim web seed migrate test test-api e2e reset lint capturas rendimiento

help: ## Lista los comandos
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

install: ## Instala dependencias (uv + pnpm)
	$(UV) sync
	cd apps/web && pnpm install

up: ## Docker: Postgres + API + simulador + web
	docker compose up -d --build
	@echo "Web: http://localhost:3000  ·  API: http://localhost:8000/health"

down: ## Detiene docker compose
	docker compose down

dev: ## Local sin docker (SQLite): API + simulador + web en paralelo
	@trap 'kill 0' EXIT; \
	$(MAKE) -s api & sleep 3; $(MAKE) -s sim & $(MAKE) -s web & wait

api: ## Solo la API (:8000, TCP :7700)
	.venv/bin/uvicorn vesta.main:app --app-dir apps/api --host 127.0.0.1 --port 8000

sim: ## Simulador: generador base (S01 indefinido) + control :8100
	$(PY) -m vesta_sim

web: ## Solo la web (:3000)
	cd apps/web && pnpm dev

migrate: ## Aplica migraciones Alembic
	cd apps/api && ../../.venv/bin/alembic upgrade head

seed: ## Borra la base y carga el seed (24 h de historial)
	$(PY) -m vesta.seed

reset: ## Vuelve al seed con la API corriendo
	curl -s -X POST localhost:8000/sim/reset | head -c 300; echo

test: test-api ## Backend (pytest) + web (tipos y Vitest)
	cd apps/web && pnpm -s typecheck && pnpm -s test

test-api: ## Tests de la API y el simulador
	.venv/bin/pytest -q

e2e: ## Playwright: un test por escenario S01–S11 (levanta API y web)
	cd apps/web && pnpm e2e

capturas: ## Capturas 1440/390 de cada ruta y de los escenarios → docs/capturas
	cd apps/web && pnpm capturas && pnpm capturas:escenarios

rendimiento: ## Tiempo por cuadro del gemelo con 60 residentes (GPU real)
	cd apps/web && pnpm rendimiento

lint: ## Ruff + ESLint
	.venv/bin/ruff check apps
	cd apps/web && pnpm -s lint
