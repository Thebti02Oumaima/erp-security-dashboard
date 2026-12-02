# ─────────────────────────────────────────────────────────────────────────────
# modules/network — VPC, sous-réseaux, routage, NACL, VPC Flow Logs
#
# Topologie (2 AZ minimum) :
#   Public   : ALB (pas d'IP publique sur les instances, sous-réseaux publics)
#   App      : tâches ECS Fargate (sortie Internet via NAT Gateway)
#   Data     : RDS PostgreSQL (aucune route vers Internet — isolé)
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage des ressources (ex. : erp-dev)"

  validation {
    condition     = can(regex("^[a-z0-9-]{3,20}$", var.name_prefix))
    error_message = "name_prefix doit contenir uniquement minuscules, chiffres et tirets (3-20 caractères)."
  }
}

variable "vpc_cidr" {
  type        = string
  description = "Bloc CIDR de la VPC"
}

variable "public_subnet_cidrs" {
  type        = list(string)
  description = "CIDRs des sous-réseaux publics (ALB) — un par AZ"
}

variable "app_subnet_cidrs" {
  type        = list(string)
  description = "CIDRs des sous-réseaux privés applicatifs (ECS) — un par AZ"
}

variable "data_subnet_cidrs" {
  type        = list(string)
  description = "CIDRs des sous-réseaux privés de données (RDS) — un par AZ"
}

variable "az_count" {
  type        = number
  default     = 2
  description = "Nombre de zones de disponibilité utilisées"

  validation {
    condition     = var.az_count >= 2 && var.az_count <= 4
    error_message = "az_count doit être compris entre 2 et 4."
  }
}

variable "single_nat_gateway" {
  type        = bool
  default     = true
  description = "true = une seule NAT Gateway (dev, coût réduit) ; false = une par AZ (prod, HA)"
}

variable "enable_flow_logs" {
  type        = bool
  default     = true
  description = "Activer les VPC Flow Logs vers CloudWatch Logs"
}

variable "flow_log_retention_days" {
  type        = number
  default     = 90
  description = "Rétention des Flow Logs (jours)"
}

variable "flow_log_kms_key_arn" {
  type        = string
  default     = null
  description = "ARN d'une clé KMS pour chiffrer le groupe de logs des Flow Logs (null = chiffrement AWS par défaut)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués à toutes les ressources"
}
