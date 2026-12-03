# Templates HTML (dev)

Copier ici, **sans les modifier**, les 5 fichiers de l'ancien projet
(`backend/src/services/email/template/`) :

- `Admin.html`
- `EmailValidation.html`
- `Activate.html`
- `Refuse.html`
- `Recovery.html`

Les variables `{{firstName}}`, `{{recoveryURL}}`, etc. sont inchangées.
En production, ce sont les templates Resend (mêmes identifiants qu'avant) qui sont utilisés.

`DeviceCode.html` (code de confirmation d'un nouvel appareil) est propre à ce projet :
il n'a pas de template Resend, il est envoyé tel quel aussi en production.
