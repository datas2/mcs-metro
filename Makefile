.PHONY: help install dev chrome edge browser prod prod-chrome prod-edge check typecheck build clean

DEV_URL := http://localhost:5173
PROD_URL := http://localhost:3001

help: ## Mostra os comandos disponíveis
	@echo "MCS Metro — Comandos de desenvolvimento"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36mmake %-14s\033[0m %s\n", $$1, $$2}'

install: ## Instala as dependências npm
	npm install

dev: ## Inicia o servidor Node.js e o frontend Vite em modo desenvolvimento
	npm run dev

chrome: ## Inicia em desenvolvimento e abre no Google Chrome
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

edge: ## Inicia em desenvolvimento e abre no Microsoft Edge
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

browser: ## Inicia em desenvolvimento e abre no navegador padrão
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

typecheck: ## Verifica tipos TypeScript (frontend e backend)
	npm run typecheck

build: ## Gera o build de produção (dist e dist-server)
	npm run build

check: typecheck build ## Roda verificação de tipos e build completo

prod: build ## Compila e sobe o servidor Node.js em modo produção (porta 3001)
	npm start

prod-chrome: build ## Sobe em produção e abre no Google Chrome
	@(sleep 1.5 && open -a "Google Chrome" $(PROD_URL)) & \
	npm start

prod-edge: build ## Sobe em produção e abre no Microsoft Edge
	@(sleep 1.5 && open -a "Microsoft Edge" $(PROD_URL)) & \
	npm start

clean: ## Remove artefatos de build
	rm -rf dist dist-server
