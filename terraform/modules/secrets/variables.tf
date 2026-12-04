# ─────────────────────────────────────────────────────────────────────────────
# modules/secrets — Secrets de l'application dans AWS Secrets Manager
#
#  • Aucun secret en dur : les valeurs sont générées par Terraform
#    (random_password) ou fournies en variable sensible
#  • Chiffrement au repos via une clé KMS dédiée
#  • Les valeurs ne sont PAS réinjectées dans le state après création
#    (lifecycle ignore_changes) : une rotation faite dans Secrets Manager
#    n'est pas écrasée par un `terraform apply` suivant
#  • Les sorties ne exposent que les ARNs, jamais les valeurs
# ─────────────────────────────────────────────────────────────────────────────

variable "name_prefix" {
  type        = string
  description = "Préfixe de nommage des secrets (ex. : erp-dev/app)"
}

variable "kms_key_arn" {
  type        = string
  description = "ARN de la clé KMS utilisée pour chiffrer les secrets"
}

variable "database_url" {
  type        = string
  description = "URL de connexion PostgreSQL complète (sensible)"
  sensitive   = true
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués aux secrets"
}
