.PHONY: help install dev chrome edge browser prod prod-chrome prod-edge test check typecheck build clean

DEV_URL := http://localhost:5173
PROD_URL := http://localhost:3001

help: ## Show available commands
	@echo "MCS Metro — Development Commands"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36mmake %-14s\033[0m %s\n", $$1, $$2}'

install: ## Install npm dependencies
	npm install

dev: ## Start Node.js server and Vite frontend in dev mode
	npm run dev

chrome: ## Start dev mode and open in Google Chrome
	@( \
		for i in $$(seq 1 30); do \
			if curl -s $(DEV_URL) >/dev/null 2>&1; then \
				open -a "Google Chrome" $(DEV_URL); \
				exit 0; \
			fi; \
			sleep 0.5; \
		done; \
		open -a "Google Chrome" $(DEV_URL); \
	) & \
	npm run dev

edge: ## Start dev mode and open in Microsoft Edge
	@( \
		for i in $$(seq 1 30); do \
			if curl -s $(DEV_URL) >/dev/null 2>&1; then \
				open -a "Microsoft Edge" $(DEV_URL); \
				exit 0; \
			fi; \
			sleep 0.5; \
		done; \
		open -a "Microsoft Edge" $(DEV_URL); \
	) & \
	npm run dev

browser: ## Start dev mode and open in default browser
	@( \
		for i in $$(seq 1 30); do \
			if curl -s $(DEV_URL) >/dev/null 2>&1; then \
				open $(DEV_URL); \
				exit 0; \
			fi; \
			sleep 0.5; \
		done; \
		open $(DEV_URL); \
	) & \
	npm run dev

typecheck: ## Run TypeScript typecheck (frontend and backend)
	npm run typecheck

build: ## Build production bundles (dist and dist-server)
	npm run build

test: ## Run unit and integration test suites
	npm test

check: typecheck test build ## Run typecheck, tests, and full production build

prod: build ## Build and start Node.js server in production mode (port 3001)
	npm start

prod-chrome: build ## Start production server and open in Google Chrome
	@(sleep 1.5 && open -a "Google Chrome" $(PROD_URL)) & \
	npm start

prod-edge: build ## Start production server and open in Microsoft Edge
	@(sleep 1.5 && open -a "Microsoft Edge" $(PROD_URL)) & \
	npm start

clean: ## Remove build artifacts
	rm -rf dist dist-server
