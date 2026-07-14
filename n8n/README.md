# Workflows n8n

Ce dossier contient les workflows exportés (fichiers `.json`) utilisés pour :

1. **ingestion-logs.json** — récupère les nouveaux logs depuis PostgreSQL.
2. **scoring-ia.json** — applique les règles de scoring / appelle le module IA.
3. **alerting.json** — envoie une notification (email/Slack) si le score dépasse un seuil critique.

## Import dans n8n

1. Ouvrir l'interface n8n : http://localhost:5678
2. Se connecter avec les identifiants définis dans `.env` (`N8N_USER` / `N8N_PASSWORD`)
3. Menu **Workflows → Import from File**, sélectionner le fichier `.json` correspondant.

Les workflows seront ajoutés au fil du développement (Étape 4).
