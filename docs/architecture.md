# Architecture Myprout

## Principes

- Un **core** (identité, accès, lobby, profil, admin) et des **modules** indépendants.
- Chaque brique est un conteneur Docker. Chaque module a sa propre BDD.
- Une seule origine publique (Caddy) : `/` = core, `/<module>` = frontend du module,
  `/api/core/*` = API core, `/api/<module>/*` = API du module.
- Le core ne connaît que `user_id`. Les modules ne lisent jamais la BDD du core.

## Contrat d'un module

| Élément          | Convention                                                                            |
| ---------------- | ------------------------------------------------------------------------------------- |
| Frontend         | servi sur `/<id>/` (Vite `base: '/<id>/'`), conteneur nginx port 80                   |
| Backend          | port 3000, routes sous `/api/<id>/`                                                   |
| Services compose | `<id>-backend`, `<id>-frontend`, `<id>-db`                                            |
| Variables        | `CORE_URL`, `MODULE_ID`, `MODULE_NAME`, `MODULE_ICON`, `MODULE_PATH`, `MODULE_SECRET` |
| Enregistrement   | `POST {CORE_URL}/api/core/modules/register` au démarrage (header `X-Module-Secret`)   |
| Auth             | `POST {CORE_URL}/api/core/introspect` avec le Bearer de l'utilisateur                 |
| Crypto           | clé dérivée de la clé maître : `HKDF(master_key, "module:<id>")`                      |
| Interface        | `AppShell` + thème `@myprout/ui`, accent de l'utilisateur : voir [theme.md](theme.md)  |

## Ajouter un module

1. Créer `modules/<id>/{backend,frontend}` avec leurs Dockerfile.
2. Ajouter les services `<id>-*` dans `docker-compose.yml`.
3. Ajouter un bloc `handle /<id>*` et `handle /api/<id>/*` dans `proxy/Caddyfile`.
4. Ajouter `MODULE_SECRET_<ID>` dans `.env` et dans le service `core-backend`.

## Clé maître (zero-knowledge)

- Générée côté client à l'activation du compte.
- Stockée en base (core) sous deux blobs : chiffrée par la KEK (mot de passe) et par la KEK de récupération.
- Après login : importée dans IndexedDB en `CryptoKey` HKDF non extractable, supprimée au logout/inactivité.
- Changement de mot de passe ou reset : seul le blob du core est rechiffré.

## Rôles et accès

Accès d'un utilisateur = modules de ses rôles (cumulables) ∪ exceptions individuelles (`userModules`).
Les admins ont accès à tout. Un rôle `all_modules` donne accès à tous les modules sauf ceux de `roleModules`
(exclusions) ; sinon `roleModules` liste les modules autorisés.
Quota de stockage : `roles.storage_quota_mb` (null = illimité), le plus élevé des rôles de l'utilisateur,
exposé aux modules par `/introspect` (`storage_quota_mb`, `roles`) et par le SDK (`req.user.storageQuotaMb`).
Défauts (`config.ts`, appliqués une fois) : ADMIN, USER (passwords), FAMILLE (tout sauf `server`, 2 Go),
GAMER (`server`), AMIS (tout sauf `server` et `browser`, 1 Go).

## Background partagé et thème

`DustParticles` vit dans `@myprout/ui` et est rendu par `AppShell`, que le core et chaque module utilisent :
le fond est donc identique partout. Charte, jetons, barre latérale et couleur d'accent : [theme.md](theme.md). Core et modules étant des applications distinctes,
l'animation redémarre au changement d'application (positions aléatoires : l'effet est quasi invisible).

## API du core (`/api/core`)

| Route                                                                                                        | Accès                | Rôle                                                               |
| ------------------------------------------------------------------------------------------------------------ | -------------------- | ------------------------------------------------------------------ |
| `POST /auth/register`, `/verify-email`, `/activate`                                                          | public               | inscription, activation (le client envoie les blobs de clé maître) |
| `POST /auth/login`, `/refresh`, `/logout`                                                                    | public               | sessions (cookie refresh limité à `/api/core/auth`)                |
| `POST /auth/device/confirm`, `POST /auth/device/resend`                                                     | public (cookie)      | nouvel appareil : code à 6 chiffres reçu par e-mail (voir ci-dessous) |
| `GET /auth/devices`, `DELETE /auth/devices/:id`                                                              | user                 | appareils connus ; en oublier un ferme ses sessions                |
| `PUT /auth/password`, `POST /auth/password/verify`                                                           | user                 | changement de mot de passe (blob rechiffré par le client)          |
| `PUT /auth/preferences`                                                                                      | user                 | couleur d'accent `{ theme_accent: "#rrggbb" \| null }`             |
| `POST /auth/password/forgot`, `GET /auth/recovery`, `POST /auth/recovery/verify`, `PUT /auth/password/reset` | public               | reset en 3 étapes                                                  |
| `DELETE /auth/account`                                                                                       | user                 | suppression ; le core prévient les modules                         |
| `GET /modules`                                                                                               | user                 | lobby : modules accessibles                                        |
| `POST /modules/register`                                                                                     | module               | auto-enregistrement                                                |
| `POST /introspect`                                                                                           | module + Bearer user | validation du token et de l'accès au module                        |
| `/admin/*`                                                                                                   | admin                | inscriptions, utilisateurs, accès par module, modules              |
| `GET /admin/roles`                                                                                           | admin                | droits et quota des rôles                                          |
| `PATCH /admin/roles/:id`                                                                                     | admin                | droits et quota des rôles                                          |
| `PUT /admin/roles/:id/modules`                                                                               | admin                | droits et quota des rôles                                          |
| `PUT /admin/users/:id/roles`                                                                                 | admin                | attribution des rôles                                              |

### Confirmation des nouveaux appareils

Un navigateur confirmé garde un cookie `deviceToken` (aléatoire, `HttpOnly`, `SameSite=Strict`, limité à `/api/core/auth`, 1 an glissant) ; seul son hash est en base (`devices`). À la connexion, si ce cookie manque ou n'appartient pas au compte, le core répond `202 { code: "DEVICE_CONFIRMATION_REQUIRED" }` sans créer de session, pose un cookie `deviceChallenge` (15 min) et envoie un code à 6 chiffres par e-mail. Le code n'est accepté que dans le navigateur qui porte ce cookie (`code_hash = sha256(jeton:code)`), 5 essais maximum, un renvoi par minute. Une session est rattachée à son appareil : oublier l'appareil la ferme (cascade). Chaque utilisation (connexion, refresh) enregistre l'IP et la localisation (`Cf-Ipcity`, `Cf-Region`, `Cf-Ipcountry`, que Caddy supprime pour toute requête ne venant pas du tunnel), affichées à l'utilisateur seulement.

**Passkeys** (`passkeys`, `@simplewebauthn`) : depuis le profil, l'appareil courant peut créer une passkey (`POST /auth/passkeys/options` puis `POST /auth/passkeys`, seule la clé publique est stockée). Elle survit au nettoyage des cookies : à la connexion, si le compte a une passkey, le `202` indique `passkey: true` et **aucun mail n'est envoyé** ; le navigateur signe le défi (`POST /auth/device/passkey/options` puis `POST /auth/device/passkey`), l'appareil d'origine reçoit un nouveau `deviceToken` (pas de doublon dans la liste). Le code par e-mail reste disponible via `/auth/device/resend`. Le mot de passe reste exigé : il déverrouille la clé maître. Domaine WebAuthn : celui de `FRONTEND_URL` (forçable avec `WEBAUTHN_RP_ID`).

Un module expose `DELETE /api/<id>/internal/users/:user_id` (header `X-Module-Secret`) pour purger les données d'un utilisateur supprimé.

## Frontend du core

Routes : `/login` (connexion, inscription, activation, reset), `/` (lobby), `/profile` (dont la carte « Apparence »), `/admin` (inscriptions, utilisateurs, rôles, droits des rôles, modules), `/unlock`.

### Convention de redirection (core <-> modules)

- Utilisateur non connecté dans un module : redirection vers `/login?redirect=/<module>/`. Après connexion, retour au module.
- Clé maître absente de ce navigateur (IndexedDB vidée) : redirection vers `/unlock?redirect=/<module>/`.
- Le paramètre `redirect` n'accepte que des chemins locaux (pas d'URL externe).

### Clé maître côté client (`@myprout/sdk/client`)

| Moment                     | Opération                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Activation                 | `createVault(password, answers)` : génère la clé maître, la chiffre avec la KEK du mot de passe et celle des réponses                 |
| Login                      | `unlockMasterKey(password, user)` : déchiffre, importe en `CryptoKey` HKDF non extractable, stocke dans IndexedDB (liée au `user_id`) |
| Module                     | `getModuleKey(moduleId, userId)` : `HKDF(master_key, "module:<id>")` -> clé AES-GCM du module                                         |
| Changement de mot de passe | `rewrapForNewPassword(old, new, user)` : seul le blob du core change                                                                  |
| Reset                      | `recoverMasterKeyHex(answers, blobs)` puis `wrapMasterKey(hex, newPassword)`                                                          |
| Logout / inactivité        | `clearMasterKey()`                                                                                                                    |

Test d'interopérabilité client <-> serveur : `npm test -w packages/sdk`.

## Module passwords

- **Backend** (`/api/passwords`) : `coreAuth` (SDK) valide chaque requête auprès du core ; ses données sont dans sa propre base, rattachées au seul `user_id`.
- **Frontend** (`/passwords/`) : au démarrage il récupère la session (cookie de refresh du core), vérifie l'accès, dérive sa clé AES depuis la clé maître (IndexedDB), puis monte l'interface. Sinon il redirige vers `/login` ou `/unlock` avec `?redirect=/passwords/`.
- **Chiffrement** : les mots de passe sont chiffrés dans le navigateur (AES-GCM, clé `HKDF(master_key, "module:passwords")`). Le serveur ne stocke que du chiffré.
- **Suppression de compte** : le core appelle `DELETE /api/passwords/internal/users/:id` (secret du module) pour purger les données.
- **Développement** : l'enchaînement core -> module (redirections /login, /unlock) suppose une seule origine ; testez le module via `docker compose` (Caddy) plutôt qu'avec deux serveurs Vite séparés.

## Module browser

Navigateur Chromium distant, streamé dans la page du module, avec un moteur de recherche (SearXNG) en page d'accueil : tout le trafic web de l'utilisateur sort par la machine qui héberge Myprout. Pool fixe de navigateurs, attribués à la demande et effacés à la fin de chaque session. Détails : [module-browser.md](module-browser.md).
