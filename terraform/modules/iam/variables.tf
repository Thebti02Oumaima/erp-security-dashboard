# ─────────────────────────────────────────────────────────────────────────────
# modules/iam — Rôles IAM « least privilege »
#
#  1. execution role  : ce que le lanceur ECS peut faire (pull ECR, écrire les
#                       logs, lire les secrets) — utilisée au démarrage du task
#  2. task role       : ce que l'APPLICATION peut faire pendant son exécution
#  3. github_oidc_role: rôle assumé par GitHub Actions via OIDC (aucune clé
#                       statique) pour builder/pousser l'image et déployer
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage des rôles"
}

variable "github_org" {
  type        = string
  description = "Organisation GitHub propriétaire du dépôt"
}

variable "github_repo" {
  type        = string
  description = "Nom du dépôt GitHub"
}

variable "github_environment" {
  type        = string
  description = "Environnement GitHub EXIGÉ (ex. : dev, prod). Le rôle n'est assumable que via une Protection Rule d'environnement — jamais via une branche ni une pull request."

  validation {
    condition     = can(regex("^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$", var.github_environment))
    error_message = "github_environment est obligatoire et doit être un nom d'environnement GitHub valide (sans joker)."
  }
}

variable "github_workflow_ref" {
  type        = string
  default     = null
  description = "job_workflow_ref exact à exiger (ex. : ORG/REPO/.github/workflows/cd.yml@refs/heads/main). null = non contrôlé. Fortement recommandé en production."

  validation {
    condition     = var.github_workflow_ref == null || !can(regex("[*]", var.github_workflow_ref))
    error_message = "github_workflow_ref ne doit contenir aucun joker (*)."
  }
}

variable "create_oidc_provider" {
  type        = bool
  default     = true
  description = "Créer le provider OIDC GitHub (false si déjà présent dans le compte)"
}

variable "ecr_repository_arn" {
  type        = string
  description = "ARN du dépôt ECR autorisé pour le push"
}

# Note : les permissions ECS du rôle CI/CD sont volontairement au niveau du
# compte ("*") car ecs:RegisterTaskDefinition ne gère pas les permissions au
# niveau ressource. Restreindre le reste (ECR, iam:PassRole, secrets) reste
# possible sans créer de cycle de dépendance modules/ecs ↔ modules/iam.

variable "secret_arns" {
  type        = list(string)
  default     = []
  description = "ARNs des secrets Secrets Manager lisibles par les rôles ECS"
}

variable "kms_key_arns" {
  type        = list(string)
  default     = []
  description = "ARNs des clés KMS (décryptage des secrets/logs/images)"
}

variable "log_group_name_prefix" {
  type        = string
  default     = "/ecs/"
  description = "Préfixe des groupes de logs ECS lisibles (ex. : /ecs/erp-dev)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux rôles"
}
