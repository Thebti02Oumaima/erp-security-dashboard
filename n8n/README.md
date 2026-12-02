# n8n — automatisation

Interface : **https://n8n.localhost** (derrière Caddy, certificat mkcert).

## Deux couches d'authentification

1. **Basic auth Caddy** (navigateur : fenêtre « identifiant / mot de passe »).
   Identifiant `N8N_PROXY_USER`, hash bcrypt `N8N_PROXY_PASSWORD_HASH` dans `.env`
   (voir README principal, « Authentification n8n »).
2. **Compte propriétaire n8n** : créé dans l'interface au tout premier accès
   (base `n8n_db` vierge), puis demandé à chaque connexion. Il est stocké dans
   `n8n_db`, pas dans `.env`.

Les anciennes variables `N8N_USER` / `N8N_PASSWORD` ne sont plus utilisées
(n8n ≥ 1.0 a supprimé la basic auth intégrée).

## Version

Image épinglée **`n8nio/n8n:2.30.5`** — la version qui a créé/migré la base
`n8n_db` existante. n8n ne sait pas revenir en arrière sur une base migrée :
ne jamais descendre de version sans sauvegarde (`scripts/backup.ps1`) et
vérification. Même valeur dans `terraform/modules/ecs/variables.tf`.

## Workflows

`./n8n/workflows` est monté dans le conteneur sur `/home/node/workflows`.

Importer un fichier exporté (ex. `mon-workflow.json`, placé dans `n8n/workflows/`) :

```powershell
docker compose exec n8n n8n import:workflow --input=/home/node/workflows/mon-workflow.json
```

Exporter tous les workflows (sauvegarde, un fichier par workflow) :

```powershell
docker compose exec n8n n8n export:workflow --all --backup --output=/home/node/workflows/backup/
```

(`scripts/backup.ps1` le fait automatiquement, avec un dump PostgreSQL.)

## Appeler l'application depuis n8n

| Besoin | Requête | Authentification |
|---|---|---|
| Envoyer un lot d'événements (analyse IA + alertes) | `POST http://web:3000/api/webhooks/alerts` | en-tête `x-webhook-secret: <N8N_WEBHOOK_SECRET>` |
| Créer une alerte | `POST http://web:3000/api/webhooks/n8n` | champ `secret` du corps JSON |
| Lancer une analyse IA | `POST http://web:3000/api/ai/analyze` | en-tête `x-internal-api-key: <AI_INTERNAL_API_KEY>` |

Depuis le réseau Docker, utiliser `http://web:3000` (pas `https://localhost`,
qui désigne le conteneur n8n lui-même).
