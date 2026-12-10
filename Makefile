.PHONY: test test-backend test-frontend lint build

lint:
	cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests
	cd frontend && npm run typecheck

build:
	cd frontend && npm run build

test-backend:
	cd backend && .venv/bin/pytest --cov=app --cov-report=term-missing -q

test-frontend:
	cd frontend && npm test

test: lint build test-backend test-frontend
