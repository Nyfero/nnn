# Contexte de build : racine du repo
FROM node:22-slim AS build
WORKDIR /app
COPY package.json ./
COPY packages/ui/package.json packages/ui/
COPY packages/sdk/package.json packages/sdk/
COPY modules/browser/frontend/package.json modules/browser/frontend/
RUN npm install --no-audit --no-fund
COPY packages packages
COPY modules/browser/frontend modules/browser/frontend
RUN npm run build --workspace=modules/browser/frontend

FROM nginx:alpine
COPY modules/browser/frontend/nginx.conf /etc/nginx/conf.d/default.conf
# Servi sous /browser/ : les fichiers vivent dans un sous-dossier du même nom
COPY --from=build /app/modules/browser/frontend/dist /usr/share/nginx/html/browser
