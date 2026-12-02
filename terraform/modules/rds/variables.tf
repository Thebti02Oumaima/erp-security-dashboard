# ─────────────────────────────────────────────────────────────────────────────
# modules/rds — Amazon RDS PostgreSQL chiffré, en sous-réseaux privés
#
#  • Sous-réseaux « data » (aucune route Internet, pas d'IP publique)
#  • Chiffrement au repos avec une clé KMS gérée par le client
#  • Identifiant maître généré par Terraform → stocké dans Secrets Manager
#    (jamais dans le code source ; l'état Terraform est chiffré S3+KMS)
#  • TLS forcé pour les connexions (rds.force_ssl)
#  • Logs PostgreSQL exportés vers CloudWatch
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage"
}

variable "subnet_ids" {
  type        = list(string)
  description = "IDs des sous-réseaux privés de données (data)"
}

variable "security_group_id" {
  type        = string
  description = "Security Group autorisé à se connecter (app-sg)"
}

variable "kms_key_arn" {
  type        = string
  description = "ARN de la clé KMS pour chiffrer le stockage et les snapshots"
}

variable "engine_version" {
  type        = string
  default     = "16"
  description = "Version majeure de PostgreSQL"
}

variable "instance_class" {
  type        = string
  default     = "db.t4g.micro"
  description = "Classe d'instance RDS (db.t4g.micro = dev, db.t4g.small+ = prod)"
}

variable "allocated_storage_gb" {
  type        = number
  default     = 20
  description = "Stockage alloué (Go)"
}

variable "max_allocated_storage_gb" {
  type        = number
  default     = 100
  description = "Stockage maximum pour l'autoscaling (0 = désactivé)"
}

variable "db_name" {
  type        = string
  default     = "erp_security"
  description = "Nom de la base de données initiale"
}

variable "db_username" {
  type        = string
  default     = "erp_admin"
  description = "Utilisateur maître de la base"
}

variable "multi_az" {
  type        = bool
  default     = false
  description = "true = réplica en multi-AZ (prod)"
}

variable "deletion_protection" {
  type        = bool
  default     = false
  description = "true = impossible de supprimer la base par erreur (prod)"
}

variable "backup_retention_days" {
  type        = number
  default     = 7
  description = "Rétention des sauvegardes automatiques (jours)"
}

variable "skip_final_snapshot" {
  type        = bool
  default     = true
  description = "true = pas de snapshot final à la destruction (dev). false = prod."
}

variable "performance_insights_enabled" {
  type        = bool
  default     = false
  description = "Activer Performance Insights (facturé en plus — prod)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux ressources"
}
