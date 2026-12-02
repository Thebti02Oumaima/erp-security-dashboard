# Sécu-ERP Dashboard

Tableau de bord de supervision sécurité pour une application ERP hébergée
dans le Cloud : application web (Next.js 14 + Prisma), base PostgreSQL,
automatisation n8n, générateur de logs simulés et reverse proxy HTTPS Caddy,
orchestrés par Docker Compose. Infrastructure AWS décrite en Terraform
(préparée, **non déployée**).

| | URL locale |
|---|---|
| Application | **https://localhost** |
| n8n | **https://n8n.localhost** |
| Mailpit (profil `test`) | http://127.0.0.1:8025 |

## Sommaire

1. [Architecture](#architecture)
2. [Prérequis](#prérequis)
3. [Installation pas à pas](#installation-pas-à-pas)
4. [HTTPS local (mkcert)](#https-local-mkcert)
5. [Base de données : migrations et seed](#base-de-données--migrations-et-seed)
6. [Authentification n8n](#authentification-n8n)
7. [Tests](#tests)
8. [CI/CD GitHub Actions](#cicd-github-actions)
9. [Dépannage](#dépannage)
10. [Versions des images](#versions-des-images)
11. [Structure du dépôt](#structure-du-dépôt)

## Architecture

```
navigateur ──HTTPS──► Caddy :443 ──► web:3000 (Next.js)  ──► postgres:5432 (erp_security)
                         │                                     ▲
                         └─basic auth─► n8n:5678 ──────────────┤ (n8n_db)
log-generator ─────────────────────────────────────────────────┘
migrate (one-shot : prisma migrate deploy) ──► postgres
mailpit (profil test) ◄── SMTP ── web          (codes OTP en dev/test)
```

Seul Caddy publie des ports sur l'hôte (80, 443). PostgreSQL n'est publié
que via le fichier de dev optionnel `docker-compose.override.yml`, et
uniquement sur `127.0.0.1`.

Connexion : email + mot de passe → **code OTP à 6 chiffres envoyé par email**
(5 min, usage unique, 5 essais) → session NextAuth (JWT, 8 h). Compte
verrouillé 15 min après 5 mots de passe erronés. Rôles : `ADMIN`,
`ANALYSTE`, `EMPLOYE` (lecture seule).

## Prérequis

| Outil | Version | Usage |
|---|---|---|
| Docker Desktop (Compose v2) | récent | stack complète |
| mkcert | 1.4.4 | certificats HTTPS locaux de confiance (`mkcert.exe` à la racine du dépôt est utilisé s'il n'est pas dans le PATH) |
| Node.js | 22 (même version que l'image Docker) | tests, lint, build hors Docker |
| PowerShell | 5.1+ (Windows) | scripts `scripts/*.ps1` |
| Git | | |

## Installation pas à pas

Depuis la racine du dépôt (PowerShell) :

```powershell
# 1. Variables d'environnement
Copy-Item .env.example .env
#    → éditer .env : remplacer toutes les valeurs CHANGE_ME
#      (secrets : openssl rand -hex 32), et générer le hash du proxy n8n :
docker run --rm caddy:2.11.9-alpine caddy hash-password --plaintext 'mot-de-passe-proxy-n8n'
#    → coller le résultat ENTRE APOSTROPHES dans N8N_PROXY_PASSWORD_HASH='$2a$14$…'

# 2. Certificats HTTPS de confiance
powershell -ExecutionPolicy Bypass -File .\scripts\setup-local-https.ps1

# 3. (optionnel, dev) PostgreSQL accessible depuis l'hôte sur 127.0.0.1:5432
Copy-Item docker-compose.override.yml.example docker-compose.override.yml

# 4. Démarrage (les migrations s'appliquent automatiquement via le service migrate)
docker compose up -d --build
#    Sans vrai SMTP, démarrer aussi Mailpit et y envoyer les OTP :
#    docker compose --profile test up -d --build   (avec SMTP_HOST=mailpit, SMTP_PORT=1025 dans .env)

# 5. Données initiales (comptes ADMIN_* / ANALYST_* de .env + données de démo)
docker compose run --rm migrate npm run db:seed

# 6. Vérification
docker compose ps
.\scripts\smoke-test.ps1 -N8nUser admin
```

Tous les services doivent être `healthy`, sauf `migrate`, qui s'arrête avec le code `0`.

Arrêt : `docker compose down` (conserve les données). **Ne jamais utiliser
`docker compose down -v`** sans sauvegarde (`.\scripts\backup.ps1`) : cela
supprime les volumes `pgdata` et `n8n_data`.

## HTTPS local (mkcert)

`scripts/setup-local-https.ps1` :

1. vérifie mkcert (PATH ou `mkcert.exe` du dépôt) ;
2. installe l'autorité locale (`mkcert -install`) — Windows demande une confirmation ;
3. génère `certs/localhost.pem` et `certs/localhost-key.pem` pour
   `localhost`, `n8n.localhost`, `127.0.0.1`, `::1` (`certs/` est ignoré par Git) ;
4. valide le `Caddyfile` avec l'image Caddy épinglée ;
5. indique si une entrée `hosts` est utile.

**Fichier hosts** : inutile pour les navigateurs, qui résolvent `*.localhost`
d'eux-mêmes. Le résolveur Windows ne le fait pas : pour les outils en ligne de
commande, ajouter `127.0.0.1 n8n.localhost` dans
`C:\Windows\System32\drivers\etc\hosts` (le smoke test utilise `curl --resolve`
et n'en a pas besoin).

Ces certificats sont de confiance **uniquement sur cette machine**. Un
certificat de confiance publique exige un vrai nom de domaine (Let's Encrypt,
AWS ACM) : c'est impossible pour `localhost`.

`scripts/smoke-test.ps1` (Windows) / `scripts/smoke-test.sh` (Linux, macOS, CI)
vérifie, avec validation complète du certificat :
`https://localhost/api/health` → 200, `http://localhost` → 308 vers HTTPS,
`https://n8n.localhost` → 401 sans identifiants et 200 avec. Il affiche le
code HTTP et l'erreur TLS éventuelle (certificat non approuvé, nom invalide…).

## Base de données : migrations et seed

| Action | Commande |
|---|---|
| Migrations (automatiques au démarrage) | service `migrate` → `prisma migrate deploy` |
| Relancer les migrations | `docker compose run --rm migrate` |
| Seed (comptes + 250 logs de démo + alertes) | `docker compose run --rm migrate npm run db:seed` |
| Nouvelle migration (dev, depuis l'hôte) | `cd web ; npm run db:migrate` (nécessite `docker-compose.override.yml`) |
| Prisma Studio | `cd web ; npm run db:studio` |

La base `n8n_db` est créée au **premier** démarrage de PostgreSQL (volume vide)
par `postgres/init/01-create-n8n-db.sh` ; une base existante n'est jamais
modifiée.

Le seed est rejouable, mais il **réinitialise les mots de passe** des comptes
`ADMIN_EMAIL` / `ANALYST_EMAIL` aux valeurs de `.env` et **ajoute** 250 logs à
chaque exécution.

Sauvegarde (dump de toutes les bases + export des workflows n8n, dans
`backups/`, ignoré par Git) : `.\scripts\backup.ps1`.

## Authentification n8n

Deux couches successives :

1. **Basic auth Caddy** : `N8N_PROXY_USER` + `N8N_PROXY_PASSWORD_HASH` (bcrypt)
   dans `.env`, injectés dans le `Caddyfile` par `{$VAR}`. Le `Caddyfile` ne
   contient plus aucun secret et est versionné.
2. **Compte propriétaire n8n** : créé dans l'interface au premier accès, stocké
   dans `n8n_db`.

Génération du hash :

```powershell
docker run --rm caddy:2.11.9-alpine caddy hash-password --plaintext 'votre-mot-de-passe'
```

**Échappement des `$`** : le hash (`$2a$14$…`) contient des `$` que Docker
Compose interprète comme des variables. Dans `.env`, mettre la valeur entre
**apostrophes simples** :
`N8N_PROXY_PASSWORD_HASH='$2a$14$…'`. Sans apostrophes, Compose affiche
`The "…" variable is not set` et le hash est tronqué, donc la connexion
échoue. Dans un fichier YAML Compose, l'équivalent est de doubler chaque `$`.

**Version de n8n** : `n8nio/n8n:2.30.5`, la version qui a créé et migré la
base `n8n_db` existante. n8n ne sait pas annuler ses migrations : revenir à
une 1.x sur cette base n'est pas pris en charge. Toute montée de version doit
être précédée de `.\scripts\backup.ps1`.

Appels n8n → application : voir `n8n/README.md`.

## Tests

Depuis `web/` :

| Commande | Contenu |
|---|---|
| `npm ci --legacy-peer-deps` | installation déterministe |
| `npx prisma generate` | client Prisma |
| `npx tsc --noEmit` | types (code + tests) |
| `npx next lint --max-warnings 0` | ESLint sur tout le projet, tests compris |
| `npm test -- --ci --coverage` | Jest : tests unitaires + tests API (Prisma mocké), avec seuils de couverture |
| `npm run build` | build de production (aucune base requise) |
| `docker build ./web` | image de production |
| `..\scripts\e2e.ps1 -Seed` | E2E Playwright contre la stack Docker (Mailpit) |

**Jest** (`tests/unit`, `tests/api`, `lib/auth.test.ts`) : OTP (génération,
expiration, usage unique, tentatives), AES-GCM, rate limit, CSRF,
validateurs Zod, moteur IA mock (seuils et niveaux de risque), provider IA
(OpenAI/Ollama simulés, repli sur le mock), middleware (auth et rôles),
verrouillage après 5 échecs, et toutes les routes API (cas nominaux,
invalides, non authentifiés, rôles interdits). Plusieurs tests vérifient
qu'**aucun code OTP ni mot de passe n'apparaît dans les logs**. Seuils
(`jest.config.js`) : 80 % instructions/lignes/fonctions, 70 % branches.

**E2E Playwright** (`web/e2e/`) : connexion par OTP (code lu dans Mailpit,
jamais dans les logs), KPI du tableau de bord, pages alertes/logs/analyse IA,
ANALYSTE refusé sur les paramètres et la gestion des utilisateurs, création
d'utilisateur par un ADMIN, changement de mot de passe, déconnexion.
`scripts/e2e.ps1` démarre la stack avec `--profile test`, force les OTP vers
Mailpit et passe les identifiants du seed à Playwright sans les afficher. Les
comptes créés par les tests (`e2e-*@e2e.local`) restent dans la base de
développement. Pour les lister, ouvrir `psql` :
`docker compose exec postgres psql -U <POSTGRES_USER> -d <POSTGRES_DB>`, puis
`SELECT email FROM "User" WHERE email LIKE 'e2e-%@e2e.local';`.
Leur suppression est une décision manuelle (sauvegarde préalable).

## CI/CD GitHub Actions

| Workflow | Déclencheur | Jobs |
|---|---|---|
| `ci.yml` | push `main`/`develop`, PR vers `main`, manuel | TypeCheck & Lint · Unit & API tests (artefact de couverture) · Build Next.js (DATABASE_URL injoignable volontairement) · Docker build ×3 sans push · Compose & Caddy config (images épinglées) · actionlint · Intégration PostgreSQL (service container : migrations, contrôle de dérive, seed, smoke tests API) · E2E (stack Compose complète + mkcert + Playwright) |
| `security.yml` | push/PR `main`, lundi 08:00 UTC, manuel | npm audit (rapport ≥ moderate, **aucune correction automatique**) · Gitleaks 8.30.1 (historique complet, `--redact`) · CodeQL `security-extended` |
| `cd.yml` | CI réussi sur un push vers `main` | `publish-ghcr` : `ghcr.io/<owner en minuscules>/erp-security-dashboard:sha-<commit testé>` · `deploy-aws` : uniquement si la variable `ENABLE_AWS_DEPLOY` vaut `true` |

Principes : permissions minimales (`contents: read` ; `packages: write` et
`id-token: write` uniquement dans les jobs CD concernés), `concurrency` sur
chaque workflow, jamais de tag `latest`, tags immuables `sha-<commit>`. Le CD
déploie `workflow_run.head_sha` (le commit testé par le CI), et non le dernier
commit de `main`.

**Prérequis du déploiement AWS** (tant qu'ils manquent, `deploy-aws` est
*skipped* et le workflow reste vert) :

1. Infrastructure créée avec Terraform (`terraform/bootstrap`, puis
   `terraform/environments/dev`) — action manuelle, hors CI.
2. Variables de dépôt : `ENABLE_AWS_DEPLOY=true`, `ECR_REPOSITORY_URI`
   (sortie `ecr_repository_url`), `AWS_REGION`, `APP_URL` (URL publique,
   affichée sur l'environnement).
3. Secret de dépôt : `AWS_ROLE_ARN` (sortie `github_oidc_role_arn`).
4. Environnement GitHub `production` protégé (`docs/github-environment-production.md`).

Le CD pousse l'image vers ECR. Le passage sur ECS (`terraform apply` avec
`image_tag=sha-…`) reste une action manuelle.

Vérification locale des workflows (même version que le CI) :

```powershell
docker run --rm -v "${PWD}:/repo" --workdir /repo rhysd/actionlint:1.7.12 -color
```

Terraform : seules les commandes `terraform init -backend=false` et
`terraform validate` sont prévues hors déploiement :

```powershell
cd terraform/environments/dev ; terraform init -backend=false ; terraform validate
```

## Dépannage

| Symptôme | Cause / solution |
|---|---|
| `required variable … is missing a value` au `docker compose up` | variable absente de `.env` : comparer avec `.env.example` |
| `The "xxxx" variable is not set` + n8n refuse le mot de passe | hash bcrypt non entre apostrophes dans `.env` (voir « Échappement des `$` ») |
| Avertissement de certificat dans le navigateur | relancer `setup-local-https.ps1` ; Firefox : `security.enterprise_roots.enabled = true` ; redémarrer le navigateur |
| `curl: (35) … CRYPT_E_NO_REVOCATION_CHECK` | Schannel ne peut pas vérifier la révocation d'une autorité locale : utiliser `--ssl-no-revoke` (le smoke test le fait) |
| `migrate` en échec, `web` ne démarre pas | `docker compose logs migrate` (base inaccessible, migration en échec) |
| n8n redémarre en boucle après un changement de version | base `n8n_db` migrée par une autre version : revenir à `2.30.5` ; **ne rien supprimer** sans sauvegarde |
| `web` unhealthy | `docker compose logs web` ; `/api/health` renvoie 503 si PostgreSQL est injoignable |
| Pas d'email OTP | `SMTP_HOST` vide ou SMTP injoignable → la connexion répond 503 (le code n'est **jamais** écrit dans les logs). En local : profil `test` + `SMTP_HOST=mailpit`, puis http://127.0.0.1:8025 |
| `Compte temporairement verrouillé` | 5 mots de passe erronés : attendre 15 min, ou réinitialiser via « mot de passe oublié » |
| Ports 80/443 occupés | arrêter IIS, Skype, un autre proxy… (`netstat -ano \| findstr :443`) |
| `npm run db:migrate` : `Can't reach database server at localhost:5432` | créer `docker-compose.override.yml` (voir l'exemple) puis `docker compose up -d postgres` |

## Versions des images

Toutes vérifiées sur Docker Hub le 2026-11-26 (tags actifs) :

| Image | Tag |
|---|---|
| postgres | `16.15` |
| n8nio/n8n | `2.30.5` |
| caddy | `2.11.9-alpine` |
| node (web, log-generator) | `22.23.5-alpine3.24` |
| axllent/mailpit | `v1.34.0` |
| rhysd/actionlint (CI) | `1.7.12` |

## Structure du dépôt

```
├── docker-compose.yml                  # stack (+ profil test : mailpit)
├── docker-compose.override.yml.example # dev : PostgreSQL sur 127.0.0.1:5432
├── Caddyfile                           # HTTPS + basic auth n8n (sans secret)
├── .env.example                        # modèle de configuration
├── postgres/init/                      # création de n8n_db (1er démarrage)
├── scripts/                            # setup HTTPS, smoke tests, E2E, sauvegarde
├── web/                                # Next.js (app/, lib/, prisma/, tests/, e2e/)
├── log-generator/                      # générateur de logs simulés
├── n8n/                                # workflows + documentation n8n
├── terraform/                          # AWS (préparé, non déployé)
├── docs/                               # schémas, environnement GitHub, validation
└── .github/                            # workflows CI/CD, dependabot, CODEOWNERS
```

## Organisation des branches Git

| Branche | Rôle |
|---|---|
| `main` | version stable ; déclenche le CD après un CI vert |
| `develop` | intégration |
| `feature/*` | développement par fonctionnalité (PR vers `develop`) |

Convention de commit : `type(scope): message`.
