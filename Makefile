# AI-Assisted Cross-Chain Evidence Verification MVP
# Makefile for common development tasks

.PHONY: help install build test deploy clean lint format security start stop logs

# Default target
help:
	@echo "AI-Assisted Cross-Chain Evidence Verification MVP"
	@echo ""
	@echo "Available commands:"
	@echo "  install     Install all dependencies"
	@echo "  build       Build all services"
	@echo "  test        Run all tests"
	@echo "  deploy      Deploy smart contracts"
	@echo "  start       Start all services"
	@echo "  stop        Stop all services"
	@echo "  logs        View service logs"
	@echo "  clean       Clean build artifacts"
	@echo "  lint        Run linting"
	@echo "  format      Format code"
	@echo "  security    Run security scans"
	@echo "  setup-dev   Setup development environment"

# Development setup
setup-dev:
	@echo "Setting up development environment..."
	cp .env.example .env
	npm install
	pip install pre-commit
	pre-commit install
	@echo "Development environment setup complete!"

# Installation
install:
	@echo "Installing dependencies..."
	npm install
	cd backend/fastapi && pip install -r requirements.txt
	cd backend/web && npm install

# Build
build:
	@echo "Building services..."
	npm run compile
	cd backend/web && npm run build

# Testing
test:
	@echo "Running contract tests..."
	npm test
	@echo "Running FastAPI tests..."
	cd backend/fastapi && pytest tests/ -v
	@echo "All tests complete!"

test-contracts:
	@echo "Running contract tests..."
	npm test

test-fastapi:
	@echo "Running FastAPI tests..."
	cd backend/fastapi && pytest tests/ -v

test-coverage:
	@echo "Running tests with coverage..."
	cd backend/fastapi && pytest tests/ --cov=. --cov-report=html

# Deployment
deploy:
	@echo "Deploying smart contracts..."
	npm run deploy
	@echo "Deployment complete! Check addresses.json"

deploy-local:
	@echo "Starting local chains and deploying..."
	docker-compose up -d anvil-chain-a anvil-chain-b
	sleep 30
	npm run deploy

# Service management
start:
	@echo "Starting all services..."
	docker-compose up -d
	@echo "Services started! Check with 'make logs'"

stop:
	@echo "Stopping all services..."
	docker-compose down
	@echo "Services stopped!"

restart:
	@echo "Restarting all services..."
	docker-compose restart
	@echo "Services restarted!"

logs:
	docker-compose logs -f

logs-api:
	docker-compose logs -f fastapi-service web-service

logs-chains:
	docker-compose logs -f anvil-chain-a anvil-chain-b

logs-relayer:
	docker-compose logs -f relayer-service

# Status checks
status:
	@echo "Service status:"
	docker-compose ps
	@echo ""
	@echo "Health checks:"
	-curl -s http://localhost:8000/health | jq .
	-curl -s http://localhost:3000/health | jq .

# Code quality
lint:
	@echo "Running linters..."
	npm run lint
	cd backend/fastapi && flake8 .
	cd backend/web && npm run lint

format:
	@echo "Formatting code..."
	npm run format
	cd backend/fastapi && black . && isort .
	cd backend/web && npm run format

# Security
security:
	@echo "Running security scans..."
	npm run slither
	cd backend/fastapi && bandit -r .
	cd backend/web && npm audit
	@echo "Security scans complete!"

security-contracts:
	@echo "Running Slither analysis..."
	npm run slither

security-python:
	@echo "Running Bandit security scan..."
	cd backend/fastapi && bandit -r .

security-node:
	@echo "Running npm audit..."
	cd backend/web && npm audit

# Cleanup
clean:
	@echo "Cleaning build artifacts..."
	npm run clean
	cd backend/web && npm run clean
	docker-compose down -v
	docker system prune -f
	@echo "Cleanup complete!"

clean-docker:
	@echo "Cleaning Docker resources..."
	docker-compose down -v
	docker system prune -f

clean-node:
	@echo "Cleaning Node.js artifacts..."
	rm -rf node_modules
	rm -rf backend/web/node_modules
	rm -rf backend/web/dist
	rm -rf artifacts
	rm -rf cache
	rm -rf typechain-types

# Database operations
db-shell:
	docker-compose exec postgres psql -U evidence_user -d evidence_db

db-backup:
	@echo "Creating database backup..."
	docker-compose exec postgres pg_dump -U evidence_user evidence_db > backup_$(shell date +%Y%m%d_%H%M%S).sql

db-reset:
	@echo "Resetting database..."
	docker-compose stop postgres
	docker-compose rm -f postgres
	docker volume rm ai-blockchain-forensic-evidence-verification_postgres_data
	docker-compose up -d postgres

# Development helpers
dev-fastapi:
	cd backend/fastapi && python app.py

dev-web:
	cd backend/web && npm run dev

dev-relayer:
	npm run relayer

# Quick verification test
test-verify:
	@echo "Testing verification endpoint..."
	curl -X POST http://localhost:8000/verify \
		-H "Content-Type: application/json" \
		-d '{"sha256": "a123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}'

# Documentation
docs:
	@echo "Generating documentation..."
	@echo "README.md contains comprehensive documentation"
	@echo "API documentation available at http://localhost:8000/docs"

# Release preparation
release-check:
	@echo "Running release checks..."
	make lint
	make test
	make security
	@echo "Release checks complete!"

# Environment info
info:
	@echo "System Information:"
	@echo "Docker version: $(shell docker --version)"
	@echo "Node.js version: $(shell node --version)"
	@echo "npm version: $(shell npm --version)"
	@echo "Python version: $(shell python --version)"
	@echo ""
	@echo "Project status:"
	@if [ -f addresses.json ]; then echo "✓ Contracts deployed"; else echo "✗ Contracts not deployed"; fi
	@if [ -f .env ]; then echo "✓ Environment configured"; else echo "✗ Environment not configured"; fi
