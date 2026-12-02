#!/bin/sh
# Exécuté au démarrage du conteneur (/custom-cont-init.d) : écrit la limite d'onglets lue dans MAX_TABS
case "$MAX_TABS" in
  ''|*[!0-9]*) n=3 ;;
  *) n=$MAX_TABS ;;
esac
[ "$n" -ge 1 ] && [ "$n" -le 20 ] || n=3
printf '{ "maxTabs": %s }\n' "$n" > /opt/myprout/tab-limit/config.json
chmod 644 /opt/myprout/tab-limit/config.json
echo "[browser] limite d'onglets : $n"
