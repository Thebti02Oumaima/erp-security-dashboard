# ─────────────────────────────────────────────────────────────────────────────
# modules/ecs — variables
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage"
}

variable "vpc_id" {
  type        = string
  description = "ID de la VPC"
}

variable "alb_subnet_ids" {
  type        = list(string)
  description = "Sous-réseaux de l'ALB (publics ou privés selon alb_internal)"
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Sous-réseaux privés des tâches ECS"
}

variable "alb_sg_id" {
  type        = string
  description = "Security Group de l'ALB"
}

variable "app_sg_id" {
  type        = string
  description = "Security Group des tâches ECS"
}

variable "execution_role_arn" {
  type        = string
  description = "ARN du rôle d'exécution ECS"
}

variable "task_role_arn" {
  type        = string
  description = "ARN du rôle de tâche ECS"
}

# ── Application ──────────────────────────────────────────────────────────────

variable "image_uri" {
  type        = string
  description = "URI de l'image de l'application (ECR)"
}

variable "container_name" {
  type        = string
  default     = "web"
  description = "Nom du conteneur applicatif"
}

variable "app_port" {
  type        = number
  default     = 3000
  description = "Port applicatif"
}

variable "cpu" {
  type        = string
  default     = "512"
  description = "vCPU de la tâche Fargate (0.5 vCPU)"
}

variable "memory" {
  type        = string
  default     = "1024"
  description = "Mémoire de la tâche Fargate (Go)"
}

variable "desired_count" {
  type        = number
  default     = 2
  description = "Nombre initial de tâches"
}

variable "nextauth_url" {
  type        = string
  description = "URL publique de l'application (NEXTAUTH_URL)"
}

variable "ai_mode" {
  type        = string
  default     = "mock"
  description = "Mode d'analyse IA (mock | openai | ollama)"
}

variable "environment" {
  type        = map(string)
  default     = {}
  description = "Variables d'environnement NON secrènes du conteneur"
}

variable "secrets" {
  type        = map(string)
  default     = {}
  description = "Secrets (nom de variable → ARN Secrets Manager) injectés au démarrage"
}

# ── ALB / TLS ────────────────────────────────────────────────────────────────

variable "health_check_path" {
  type        = string
  default     = "/api/health"
  description = "Chemin du health check de l'ALB"
}

variable "certificate_arn" {
  type        = string
  default     = null
  description = "ARN du certificat ACM (null = listener HTTP uniquement, dev)"
}

variable "require_https" {
  type        = bool
  default     = false
  description = "true = HTTPS obligatoire : un certificate_arn doit être fourni, sinon l'apply échoue (précondition sur le listener). true recommandé en production."
}

variable "alb_internal" {
  type        = bool
  default     = false
  description = "true = ALB interne (accessible uniquement dans la VPC)"
}

variable "enable_deletion_protection" {
  type        = bool
  default     = false
  description = "true = protection contre suppression accidentelle (prod)"
}

variable "enable_access_logs" {
  type        = bool
  default     = true
  description = "Activer les logs d'accès de l'ALB vers S3"
}

# ── Logs & supervision ───────────────────────────────────────────────────────

variable "log_retention_days" {
  type        = number
  default     = 90
  description = "Rétention des logs ECS (jours)"
}

variable "log_kms_key_arn" {
  type        = string
  default     = null
  description = "Clé KMS pour chiffrer les groupes de logs (null = géré par AWS)"
}

variable "enable_container_insights" {
  type        = bool
  default     = true
  description = "Activer Container Insights (métriques ECS dans CloudWatch)"
}

# ── Autoscaling ──────────────────────────────────────────────────────────────

variable "enable_autoscaling" {
  type        = bool
  default     = false
  description = "Activer l'autoscaling horizontal du service web"
}

variable "min_capacity" {
  type        = number
  default     = 1
  description = "Nombre minimum de tâches"
}

variable "max_capacity" {
  type        = number
  default     = 4
  description = "Nombre maximum de tâches"
}

# ── n8n (optionnel) ──────────────────────────────────────────────────────────

variable "enable_n8n" {
  type        = bool
  default     = false
  description = "Déployer le service n8n (ALB interne)"
}

variable "n8n_image" {
  type = string
  # Version ÉPINGLÉE (jamais « latest » : tag mouvant, révision non traçable).
  # Même version que docker-compose.yml : 2.30.5 = version ayant créé/migré la
  # base n8n_db existante (n8n ne supporte pas la rétrogradation, une 1.x sur
  # une base migrée en 2.x est donc exclue). Tag vérifié sur Docker Hub
  # (actif, amd64/arm64). Digest de l'index multi-arch, pour épinglage absolu :
  #   n8nio/n8n@sha256:450853cd21a2ce36587c4c860eb26927c1ceba9496bf55f4c213b5d3a6dc8c6f
  # (réévaluer via Dependabot lors des montées de version).
  default     = "n8nio/n8n:2.30.5"
  description = "Image n8n épinglée à une version exacte (interdit : latest ou autre tag mouvant)"

  validation {
    condition     = !can(regex("(:latest$|:[A-Za-z][A-Za-z0-9._-]*$)", var.n8n_image)) || can(regex("@sha256:[0-9a-f]{64}$", var.n8n_image)) || can(regex(":[0-9]+\\.[0-9]+\\.[0-9]+", var.n8n_image))
    error_message = "n8n_image doit être épinglé à une version semver exacte (ex. : n8nio/n8n:2.30.5) ou à un digest @sha256:… — les tags mouvants (latest, beta, stable, next) sont interdits."
  }
}

variable "n8n_cpu" {
  type        = string
  default     = "512"
  description = "vCPU de la tâche n8n"
}

variable "n8n_memory" {
  type        = string
  default     = "1024"
  description = "Mémoire de la tâche n8n"
}

variable "n8n_desired_count" {
  type        = number
  default     = 1
  description = "Nombre de tâches n8n"
}

variable "n8n_environment" {
  type        = map(string)
  default     = {}
  description = "Variables non secrènes de n8n"
}

variable "n8n_secrets" {
  type        = map(string)
  default     = {}
  description = "Secrets n8n (nom → ARN)"
}

# ── Générateur de logs (optionnel) ───────────────────────────────────────────

variable "enable_log_generator" {
  type        = bool
  default     = false
  description = "Déployer le générateur de logs simulés"
}

variable "log_generator_image" {
  type        = string
  default     = "public.ecr.aws/docker/library/node:22-alpine"
  description = "Image du générateur de logs"
}

variable "log_generator_environment" {
  type        = map(string)
  default     = {}
  description = "Variables non secrènes du générateur"
}

variable "log_generator_secrets" {
  type        = map(string)
  default     = {}
  description = "Secrets du générateur (nom → ARN)"
}

variable "log_generator_desired_count" {
  type        = number
  default     = 1
  description = "Nombre de tâches du générateur"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux ressources"
}
