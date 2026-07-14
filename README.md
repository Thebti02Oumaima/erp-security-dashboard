# Sécu-ERP Dashboard

Tableau de bord de supervision sécurité pour une application ERP générique
hébergée dans le Cloud — projet de fin d'études.

Ce dépôt contient l'environnement technique complet du projet : application
web (Next.js), pipeline d'automatisation (n8n), base de données (PostgreSQL)
et générateur de logs simulés, orchestrés via Docker Compose.

## Sommaire

- [Architecture du projet](#architecture-du-projet)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Exécution](#exécution)
- [Structure du dépôt](#structure-du-dépôt)
- [Organisation des branches Git](#organisation-des-branches-git)
- [Vérifier que l'environnement fonctionne](#vérifier-que-lenvironnement-fonctionne)

## Architecture du projet

```
Générateur de logs → n8n (ingestion + scoring IA) → PostgreSQL → Next.js (API + Dashboard)
```

Voir `docs/architecture.png` pour le schéma complet (issu de l'étape d'analyse
fonctionnelle et conception).

## Prérequis

- [Docker](https://www.docker.com/) et Docker Compose
- [Node.js](https://nodejs.org/) 20+ (pour développer en dehors des conteneurs)
- Git

## Installation

1. Cloner le dépôt :
   ```bash
   git clone <URL_DU_DEPOT>
   cd erp-security-dashboard
   ```

2. Copier le fichier d'environnement et l'adapter si besoin :
   ```bash
   cp .env.example .env
   ```

3. Installer les dépendances de l'application web (pour le développement local) :
   ```bash
   cd web
   npm install
   cd ..
   ```

## Exécution

### Option A — Tout lancer avec Docker Compose (recommandé)

```bash
docker compose up -d --build
```

Services disponibles :
| Service | URL | Identifiants |
|---|---|---|
| Application web (dashboard) | http://localhost:3000 | — |
| n8n (automatisation) | http://localhost:5678 | définis dans `.env` |
| PostgreSQL | localhost:5432 | définis dans `.env` |

Pour arrêter l'environnement :
```bash
docker compose down
```

### Option B — Développement local (sans Docker pour le web)

```bash
# Démarrer uniquement PostgreSQL et n8n
docker compose up -d postgres n8n

# Démarrer l'application Next.js en mode développement
cd web
npm run dev
```

L'application est alors accessible sur http://localhost:3000 avec rechargement à chaud.

## Structure du dépôt

```
erp-security-dashboard/
├── docker-compose.yml        # Orchestration de l'ensemble des services
├── .env.example               # Variables d'environnement (à copier en .env)
├── web/                        # Application Next.js (API + Dashboard)
│   ├── app/                    # Pages et routes (App Router)
│   ├── prisma/schema.prisma    # Modèle de données (ROLES, USERS, LOGS, ...)
│   └── Dockerfile
├── log-generator/              # Générateur de logs simulés (Node.js)
│   ├── generate.js
│   └── Dockerfile
├── n8n/                         # Workflows d'automatisation
│   ├── workflows/               # Fichiers .json exportés
│   └── README.md
└── docs/                        # Schémas et documents du projet (étapes 1 & 2)
```

## Organisation des branches Git

| Branche | Rôle |
|---|---|
| `main` | Version stable, toujours déployable |
| `develop` | Branche d'intégration des fonctionnalités en cours |
| `feature/dashboard-ui` | Développement des écrans du tableau de bord |
| `feature/log-generator` | Développement du générateur de logs simulés |
| `feature/n8n-pipeline` | Développement des workflows n8n (ingestion, scoring, alerting) |
| `feature/auth` | Authentification et gestion des rôles (RBAC, MFA) |

Convention de commit : `type(scope): message` (ex. `feat(dashboard): ajoute la vue d'ensemble`).
Chaque fonctionnalité est développée dans sa branche `feature/*`, fusionnée dans
`develop` via une Pull Request, puis `develop` est fusionnée dans `main` en fin de sprint.

## Vérifier que l'environnement fonctionne

Une fois l'environnement lancé, trois vérifications rapides :

1. **Application web** : ouvrir http://localhost:3000 — la page d'accueil doit
   s'afficher avec le message de confirmation.
2. **API** : ouvrir http://localhost:3000/api/health — doit renvoyer
   `{"status":"ok", ...}`.
3. **n8n** : ouvrir http://localhost:5678 — l'interface de connexion n8n doit
   s'afficher.

## Prochaine étape

Le développement des fonctionnalités (connexion des workflows n8n, affichage
des données réelles dans le dashboard, implémentation du scoring IA) fait
l'objet de l'étape suivante du projet.
