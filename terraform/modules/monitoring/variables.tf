# ─────────────────────────────────────────────────────────────────────────────
# modules/monitoring — CloudTrail (audit), CloudWatch (alarmes), SNS (alertes)
#
#  • CloudTrail multi-région → S3 (rétention longue, versionné, chiffré)
#                          → CloudWatch Logs (filtres de métriques → alarmes)
#  • Validation des fichiers de log activée (détection de modification)
#  • Alarmes sur les événements de sécurité critiques + ressources applicatives
#  • SNS pour les notifications (e-mail — confirmation requise)
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage"
}

variable "kms_key_arn" {
  type        = string
  description = "Clé KMS pour chiffrer le trail S3, le groupe de logs et SNS"
}

variable "log_retention_days" {
  type        = number
  default     = 400
  description = "Rétention du journal CloudTrail dans CloudWatch (jours, ~13 mois)"
}

variable "notification_emails" {
  type        = list(string)
  default     = []
  description = "Adresses e-mail d'alerte (chaque abonnement doit être confirmé)"
}

variable "alb_arn_suffix" {
  type        = string
  default     = null
  description = "Suffixe ARN de l'ALB pour l'alarme 5xx (null = pas d'alarme)"
}

variable "ecs_service_name" {
  type        = string
  default     = null
  description = "Nom du service ECS pour l'alarme CPU (null = pas d'alarme)"
}

variable "ecs_cluster_name" {
  type        = string
  default     = null
  description = "Nom du cluster ECS pour l'alarme CPU"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux ressources"
}
