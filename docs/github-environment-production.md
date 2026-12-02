# Environnement GitHub « production » — paramètres de protection requis

Ce document décrit les réglages **obligatoires** de l'environnement GitHub
`production` (paramètres → *Environments* → `production`). Ils constituent la
dernière barrière avant tout déploiement et complètent les contrôles déjà
codés en dur dans le dépôt.

## 1. Pourquoi cet environnement est critique (OIDC)

Le rôle IAM `erp-dev-github-deploy` (voir `terraform/modules/iam/main.tf`)
n'est assumable **que** sous la condition de sujet exacte :

```
repo:Thebti02Oumaima/erp-security-dashboard:environment:production
```

ainsi que (condition activée par `github_workflow_ref`) :

```
token.actions.githubusercontent.com:job_workflow_ref =
  Thebti02Oumaima/erp-security-dashboard/.github/workflows/cd.yml@refs/heads/main
```

Conséquences :

- Une pull request (y compris issue d'un fork) **ne peut pas** assumer le rôle
  : le sujet d'une PR est `repo:…:pull_request`.
- Une branche quelconque **ne peut pas** assumer le rôle, seul un job
  déclarant `environment: production` le peut.
- Un autre fichier de workflow (ou une fork du dépôt avec un workflow
  homonyme) est refusé par `job_workflow_ref`.

> ⚠️ Si le nom d'environnement, l'organisation ou le dépôt change, il faut
> mettre à jour `github_environment` / `github_workflow_ref`
> (`terraform/environments/dev/variables.tf`) **et** `environment:` dans
> `.github/workflows/cd.yml` — sinon l'assomption OIDC échoue (fail-closed).

## 2. Réglages obligatoires de protection

| Réglage | Valeur requise | Effet |
|---|---|---|
| **Required reviewers** | Activé, ≥ 1 approuveur (2 recommandés) | Aucun déploiement sans validation humaine |
| **Prevent self-review** | Activé | L'auteur du workflow ne peut pas s'approuver lui-même |
| **Wait timer** | 0–5 min (recommandé : 1 min) | Fenêtre d'observation avant exécution |
| **Restrict deployment branches** | Activé → *Selected branches* → règle `main` (ou `releases/*`) | Seule la branche principale peut déployer |
| **Deployment branches & tags** | *Selected branches* uniquement — ne JAMAIS *All branches* | Empêche un push sur une branche auxiliaire de déployer |
| **Environment secrets** | `NEXTAUTH_URL`, `AWS_ROLE_ARN` attachés à l'environnement `production` (pas au scope repository) | Un workflow hors environnement production ne voit pas ces secrets |
| **Environment variables** | `ECR_REPOSITORY_URI`, `AWS_REGION` attachées à l'environnement | Même cloisonnement |

## 3. Secrets / variables attendus

| Nom | Type | Source Terraform |
|---|---|---|
| `AWS_ROLE_ARN` | Secret (environment) | sortie `github_oidc_role_arn` |
| `ECR_REPOSITORY_URI` | Variable (environment) | sortie `ecr_repository_url` |
| `AWS_REGION` | Variable (environment) | ex. `eu-west-1` |
| `NEXTAUTH_URL` | Secret (environment) | URL publique (HTTPS en prod) |

Le workflow `cd.yml` échoue explicitement (étape *Vérification de la
configuration ECR / OIDC*) si `ECR_REPOSITORY_URI` ou `AWS_ROLE_ARN` est
absent — jamais de push silencieux vers GHCR seul alors que Terraform
consomme ECR.

## 4. Contrôles complémentaires recommandés (côté GitHub)

- **Actions → General** : *Workflow permissions* = *Read repository contents
  and packages permissions* par défaut (les blocs `permissions:` des
  workflows imposent déjà le minimum, mais ce réglage ferme la porte par
  défaut).
- **Restrict non-administrator actions** : activer la liste d'actions
  approuvées (allow-list) ou au minimum exiger les actions avec *GitHub
  Verified* / un SHA fixe (les workflows utilisent des versions majeures
  `@v4`/`@v6` — à figer sur un commit SHA pour un contrôle maximal).
- **Branch protection `main`** : *Require a pull request before merging*,
  *Required status checks* (CI), *Require signed commits* si disponible,
  *Restrict who can push*.
- **Règle d'environnement sur les règles de déploiement** : ajouter une
  *Deployment branch rule* `main` (déjà couverte ci-dessus).
- **Audit log** : activer l'export des logs d'audit d'organisation si
  disponible.

## 5. Vérification après mise en place

1. `Settings → Environments → production` affiche les protections ci-dessus.
2. Un push sur une autre branche que `main` ne propose pas l'environnement
   `production`.
3. Un run de `cd.yml` depuis une PR/fork échoue à l'étape OIDC
   (`AssumeRoleWithWebIdentity` refusé).
4. `terraform plan` (session approuvée) confirme `github_workflow_ref` et
   `github_environment` sans changement inattendu.
