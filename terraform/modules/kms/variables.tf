# ─────────────────────────────────────────────────────────────────────────────
# modules/kms — Clé de chiffrement gérée par le client (CMK) + alias
#
# Une instanciation = une clé. On crée une clé par usage (RDS, Secrets Manager,
# logs, ECR…) afin de cloisonner les droits de déchiffrement.
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe utilisé pour l'alias de la clé (ex. : erp-dev-secrets)"
}

variable "description" {
  type        = string
  description = "Description de la clé"
}

variable "deletion_window_days" {
  type        = number
  default     = 30
  description = "Délai d'attente avant suppression effective de la clé (jours)"

  validation {
    condition     = var.deletion_window_days >= 7 && var.deletion_window_days <= 30
    error_message = "deletion_window_days doit être compris entre 7 et 30 jours."
  }
}

variable "enable_key_rotation" {
  type        = bool
  default     = true
  description = "Rotation automatique annuelle de la clé (recommandé)"
}

variable "via_services" {
  type = list(string)
  default = [
    "rds.amazonaws.com",
    "secretsmanager.amazonaws.com",
    "logs.amazonaws.com",
    "ecr.amazonaws.com",
    "s3.amazonaws.com",
    "ecs.amazonaws.com",
    "elasticloadbalancing.amazonaws.com",
    "sns.amazonaws.com",
    "cloudtrail.amazonaws.com",
    "wafv2.amazonaws.com",
  ]
  description = "Services AWS autorisés à utiliser la clé (kms:ViaService)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués à la clé"
}
