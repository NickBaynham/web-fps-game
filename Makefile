.DEFAULT_GOAL := help

.PHONY: help install lint build test run

help:
	@echo "Targets:"
	@echo "  make install  Install dependencies (npm ci)"
	@echo "  make lint     Run ESLint"
	@echo "  make build    Production build (Vite)"
	@echo "  make test     Run unit tests (Vitest)"
	@echo "  make run      Dev server (Vite)"

install:
	npm ci

lint:
	npm run lint

build:
	npm run build

test:
	npm run test

run:
	npm run dev
