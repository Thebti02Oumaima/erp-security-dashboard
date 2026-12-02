# ─────────────────────────────────────────────────────────────────────────────
# modules/waf — AWS WAF v2 associé à l'ALB
#
# Règles gérées AWS (mises à jour automatiquement par AWS) :
#  • CommonRuleSet        — OWASP Top 10 (SQLi, XSS, traversal…)
#  • KnownBadInputs       — scans connus, Log4Shell, RFI
#  • SQLiRuleSet          — injections SQL dédiées
#  • AmazonIpReputation   — IPs notoirement malveillantes
#  • RateLimiting         — anti-DDoS / brute force (par IP)
#
# Coût : ~1 $/règle/mois + 0,60 $ par million de requêtes traitées.
# ─────────────────────────────────────────────────────────────────────────────

variable "name" {
  type        = string
  description = "Nom de la Web ACL"
}

variable "alb_arn" {
  type        = string
  description = "ARN de l'ALB à protéger"
}

variable "rate_limit_per_5min" {
  type        = number
  default     = 2000
  description = "Nombre maximum de requêtes par IP sur 5 minutes"

  validation {
    condition     = var.rate_limit_per_5min >= 100
    error_message = "rate_limit_per_5min doit être >= 100."
  }
}

variable "blocked_pages_enabled" {
  type        = bool
  default     = false
  description = "Répondre 403 statique (non utilisé ici : l'application gère ses erreurs)"
}

variable "enable_managed_bot_control" {
  type        = bool
  default     = false
  description = "Activer Bot Control (règle payante additionnelle)"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués à la Web ACL"
}
