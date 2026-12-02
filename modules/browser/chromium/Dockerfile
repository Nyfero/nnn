# Contexte de build : racine du repo
# Chromium streamé dans la page (Selkies, WebSocket via Caddy : aucun port à ouvrir).
FROM lscr.io/linuxserver/chromium:latest

# Politiques Chromium : page d'accueil = recherche Myprout, pas de navigation privée, d'outils de dev,
# de téléchargements ni d'extensions (sauf la limite d'onglets), pages internes sensibles bloquées
COPY modules/browser/chromium/policies.json /etc/chromium/policies/managed/myprout.json

# Extension qui limite le nombre d'onglets (chargée par CHROME_CLI, voir docker-compose.yml)
COPY modules/browser/chromium/tab-limit /opt/myprout/tab-limit
COPY modules/browser/chromium/init-tab-limit.sh /custom-cont-init.d/50-tab-limit
RUN chmod 755 /custom-cont-init.d/50-tab-limit \
 && chmod -R a+rX /opt/myprout \
 && chmod 644 /etc/chromium/policies/managed/myprout.json
