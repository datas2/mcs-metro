.PHONY: help install dev chrome edge browser prod prod-chrome prod-edge test check typecheck build docker-build deploy-cloudrun clean-ar clean

DEV_URL := http://localhost:5173
PROD_URL := http://localhost:3001

CLOUDRUN_SERVICE ?= mcs-metro
CLOUDRUN_REGION ?= us-central1
AR_REPO ?= mcs-metro
GCP_PROJECT ?= $(shell gcloud config get-value project 2>/dev/null)
AR_IMAGE = $(CLOUDRUN_REGION)-docker.pkg.dev/$(GCP_PROJECT)/$(AR_REPO)/$(CLOUDRUN_SERVICE):latest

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

docker-build: ## Build production Docker image locally
	docker build -t $(CLOUDRUN_SERVICE) .

deploy-cloudrun: ## Build to Artifact Registry and deploy to Cloud Run (us-central1, min=0, max=3, 512Mi)
	@test -n "$(GCP_PROJECT)" || (echo "Error: set GCP_PROJECT or run 'gcloud config set project <ID>'" && exit 1)
	gcloud artifacts repositories create $(AR_REPO) --repository-format=docker --location=$(CLOUDRUN_REGION) 2>/dev/null || true
	gcloud builds submit --tag $(AR_IMAGE) .
	gcloud run deploy $(CLOUDRUN_SERVICE) \
		--image $(AR_IMAGE) \
		--region $(CLOUDRUN_REGION) \
		--allow-unauthenticated \
		--min-instances 0 \
		--max-instances 3 \
		--timeout 30s \
		--memory 512Mi \
		--cpu 1 \
		--concurrency 80 \
		--port 8080

clean-ar: ## Keep only the 3 most recent Docker images in Artifact Registry
	@test -n "$(GCP_PROJECT)" || (echo "Error: set GCP_PROJECT or run 'gcloud config set project <ID>'" && exit 1)
	@printf '%s\n' '[{"name":"keep-last-3","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}}]' > /tmp/mcs-metro-ar-policy.json
	gcloud artifacts repositories set-cleanup-policies $(AR_REPO) \
		--project=$(GCP_PROJECT) \
		--location=$(CLOUDRUN_REGION) \
		--policy=/tmp/mcs-metro-ar-policy.json
	@rm -f /tmp/mcs-metro-ar-policy.json

clean: ## Remove build artifacts
	rm -rf dist dist-server
