# Module browser (navigateur distant)

Une page « type Google » dont les recherches **et** les pages visitées passent par la machine qui héberge Myprout : les sites voient son adresse IP, pas celle de l'utilisateur.

- **Recherche** : SearXNG (`browser-search`), qui interroge plusieurs moteurs (Google bloque vite une IP qui envoie beaucoup de requêtes). C'est la page d'accueil, la page « nouvel onglet » et le moteur par défaut de la barre d'adresse.
- **Navigation** : un vrai Chromium par utilisateur actif (`browser-slot-<n>`, image linuxserver/chromium). Son écran est streamé dans une iframe du module par Selkies, en WebSocket à travers Caddy : **aucun port à ouvrir** en plus de 80/443.

## Fonctionnement

1. L'utilisateur clique sur « Lancer le navigateur ». `browser-backend` lui attribue un emplacement libre (table `leases`, un navigateur par compte au plus) et pose un cookie `mp_browser` (aléatoire, `HttpOnly`, `SameSite=Strict`, limité à `/browser/screen/`). Seul le SHA-256 du jeton est stocké.
2. La page affiche `/browser/screen/<n>/` dans une iframe. Pour **chaque** requête vers cette adresse (page, WebSocket), Caddy demande d'abord à `browser-backend` (`forward_auth` sur `/api/browser/internal/screen-auth`) si le cookie correspond à la session en cours sur cet emplacement. Sinon : 401.
3. Tant que la page du module est ouverte, elle envoie un signe de vie toutes les 30 s.
4. La session se termine quand l'utilisateur clique sur « Fermer la session », quand la page n'a plus donné signe de vie depuis `BROWSER_IDLE_MINUTES`, quand `BROWSER_MAX_MINUTES` est atteint, quand un admin la coupe (onglet « Sessions ») ou quand le compte est supprimé. Le cookie cesse d'être valide tout de suite, puis le conteneur est **redémarré** : son profil Chromium étant en mémoire (tmpfs), l'historique, les cookies, les mots de passe saisis et les onglets du précédent utilisateur disparaissent.

Le redémarrage passe par `browser-docker-proxy` (HAProxy, `modules/browser/docker-proxy.cfg`) qui n'autorise **que** `POST /containers/myprout-browser-slot-<n>/restart`. `browser-backend` n'a pas accès au socket Docker.

## Limiter la charge

| Réglage | Où | Défaut | Effet |
|---|---|---|---|
| Nombre de navigateurs simultanés | services `browser-slot-*` + `BROWSER_SLOTS` | 2 | au-delà, « Tous les navigateurs sont occupés » |
| `BROWSER_MAX_TABS` | `.env` | 3 | onglets ouverts au maximum par navigateur |
| `BROWSER_IDLE_MINUTES` | `.env` | 3 | libère un navigateur abandonné (page fermée) |
| `BROWSER_MAX_MINUTES` | `.env` | 120 | durée maximale d'une session |
| `BROWSER_MEM_LIMIT` / `BROWSER_CPUS` | `.env` | 2g / 1.5 | plafond par navigateur (Docker) |
| `SELKIES_FRAMERATE` | `docker-compose.yml` | 30 | images par seconde du stream (CPU et bande passante) |

**Limite d'onglets** : une petite extension Chromium (`modules/browser/chromium/tab-limit`), chargée au démarrage et impossible à désactiver (pages `chrome://extensions` bloquées, toute autre extension interdite par politique). Au-delà de la limite, le nouvel onglet est fermé ; si c'était un lien, la page s'ouvre dans l'onglet d'origine. Un message l'explique dans la page. La navigation privée est désactivée (elle échapperait au décompte).

**Ajouter un navigateur** (3 au lieu de 2) :
1. `docker-compose.yml` : copier le service `browser-slot-2` en `browser-slot-3` (`container_name: myprout-browser-slot-3`, `SUBFOLDER: /browser/screen/3/`, réseau `browser-slot-3`), déclarer le réseau `browser-slot-3`, l'ajouter aux réseaux de `proxy` et de `browser-search`, et passer `BROWSER_SLOTS` à 3.
2. `proxy/Caddyfile` : copier le bloc `@browserScreen2` en `@browserScreen3` (vers `browser-slot-3:3000`).

Ordre de grandeur : un navigateur actif consomme 0,5 à 1,5 Go de RAM et un cœur pendant une vidéo.

## Sécurité

- **Votre IP est exposée** : les sites visités et les moteurs voient l'adresse de votre connexion, et vous êtes responsable de ce qui est consulté. Réservez le module à des personnes de confiance (Admin > Rôles / accès par module : aucun rôle par défaut ne l'inclut, sauf ceux qui ont « tous les modules »).
- **Isolation entre navigateurs** : chaque navigateur est seul sur son réseau Docker, avec Caddy et le moteur de recherche. Il ne peut joindre ni l'autre navigateur, ni les bases, ni les backends.
- **Bureau verrouillé** : `HARDEN_DESKTOP` / `HARDEN_OPENBOX` (pas de terminal, de sudo, de menus du gestionnaire de fenêtres), pas de transfert de fichiers, pas de micro, téléchargements, outils de développement et pages internes sensibles bloqués (`modules/browser/chromium/policies.json`).
- **Réseau local** : Docker laisse un conteneur joindre votre box et les machines de votre réseau (192.168.x.x…). Pour l'interdire aux navigateurs, ajoutez une règle sur l'hôte (à adapter à votre plage d'adresses, et à rendre persistante) :
  ```bash
  # sous-réseaux des réseaux browser-slot-* : docker network inspect myprout_browser-slot-1 -f '{{(index .IPAM.Config 0).Subnet}}'
  sudo iptables -I DOCKER-USER -s <sous-réseau-du-slot> -d 192.168.0.0/16 -j REJECT
  sudo iptables -I DOCKER-USER -s <sous-réseau-du-slot> -d 10.0.0.0/8 -j REJECT
  ```
- **Données** : le module ne stocke que l'attribution des navigateurs (emplacement, `user_id`, hash du jeton, horodatages). Rien de ce qui est consulté n'est conservé après la session.

## Intégration

- `.env` : `MODULE_SECRET_BROWSER` et `BROWSER_SEARXNG_SECRET` (`openssl rand -hex 32` chacun), `BROWSER_DB_*`, et les réglages ci-dessus (voir `.env.example`).
- Services : `browser-db`, `browser-backend`, `browser-frontend`, `browser-search`, `browser-docker-proxy`, `browser-slot-1`, `browser-slot-2`. Caddy rejoint les réseaux `browser-slot-*`.
- Caddy : `/browser/screen/<n>/*` (écran, avec `forward_auth`, et `X-Frame-Options: SAMEORIGIN` au lieu de `DENY`), `/browser/*` (frontend), `/api/browser/*` (API).
- Premier lancement : `docker compose up -d --build`, puis donner l'accès au module « Navigateur » dans Admin. Le premier build télécharge l'image Chromium (environ 1,5 Go).

## API (`/api/browser`)

| Route | Accès | Rôle |
|---|---|---|
| `GET /session` | user | ma session (`slot`, `url`, `started_at`, `ends_at`), places libres, limites |
| `POST /session` | user | lance ou reprend mon navigateur, pose le cookie d'écran ; 409 si tout est pris |
| `POST /session/heartbeat` | user | signe de vie ; 404 si la session est terminée |
| `DELETE /session` | user | ferme et efface mon navigateur |
| `GET /admin/sessions` | admin | sessions en cours |
| `DELETE /admin/sessions/:slot` | admin | coupe une session |
| `GET /internal/screen-auth` | Caddy | 200 / 401 selon le cookie et `X-Forwarded-Uri` |
| `DELETE /internal/users/:user_id` | core | ferme la session d'un compte supprimé |

## Tests

`npm test -w modules/browser/backend` (attribution des emplacements, expiration, cookie, chemin d'écran, configuration) et `npm test -w modules/browser/frontend` (libellés, logique de l'extension de limite d'onglets).
