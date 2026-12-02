# ─────────────────────────────────────────────────────────────────────────────
# modules/security-groups — Security Groups « least privilege »
#
# Les règles sont des ressources SÉPARÉÉES (aws_vpc_security_group_*_rule)
# et non en ligne : cela évite le cycle de références croisées
# (ALB → app en egress, app → ALB en ingress).
#
#  • alb-sg : ne reçoit que 80/443 depuis Internet, ne parle qu'au port app
#  • app-sg : ne reçoit que de l'ALB, sort vers Internet (SMTP/API/ECR/logs)
#  • db-sg  : ne reçoit que de app-sg sur 5432 — jamais depuis Internet
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage"
}

variable "vpc_id" {
  type        = string
  description = "ID de la VPC"
}

variable "alb_ingress_cidrs" {
  type        = list(string)
  description = "CIDRs EXPLICITEMENT APPROUVÉS autorisés à atteindre l'ALB (ex. : 203.0.113.10/32). Aucun défaut : l'accès ouvert à Internet (0.0.0.0/0) est explicitement refusé."

  validation {
    condition     = length(var.alb_ingress_cidrs) > 0
    error_message = "alb_ingress_cidrs doit contenir au moins un CIDR approuvé — l'accès ouvert n'est pas autorisé."
  }

  validation {
    condition = alltrue([
      for c in var.alb_ingress_cidrs :
      can(cidrhost(c, 0)) && c != "0.0.0.0/0" && c != "::/0"
    ])
    error_message = "alb_ingress_cidrs doit contenir des CIDR valides et ne doit JAMAIS contenir 0.0.0.0/0 ni ::/0 (accès ouvert refusé). Fournir des plages IP explicitement approuvées."
  }
}

variable "app_port" {
  type        = number
  default     = 3000
  description = "Port applicatif (Next.js)"
}

variable "db_port" {
  type        = number
  default     = 5432
  description = "Port de la base de données (PostgreSQL)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux Security Groups"
}
