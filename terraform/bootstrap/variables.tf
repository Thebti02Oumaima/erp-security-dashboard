variable "aws_region" {
  type        = string
  default     = "eu-west-1"
  description = "Région AWS du backend d'état (doit correspondre à celle des environnements)"
}

variable "state_bucket_name" {
  type        = string
  default     = null
  description = "Nom global unique du bucket d'état. null = généré automatiquement à partir du compte."

  validation {
    condition     = var.state_bucket_name == null || can(regex("^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", var.state_bucket_name))
    error_message = "state_bucket_name doit être un nom S3 valide (3-63 caractères, minuscules, chiffres, points et tirets)."
  }
}

variable "lock_table_name" {
  type        = string
  default     = "terraform-locks"
  description = "Nom de la table DynamoDB de verrouillage d'état (doit correspondre à dynamodb_table du backend.hcl)"

  validation {
    condition     = can(regex("^[a-zA-Z0-9_.-]{3,255}$", var.lock_table_name))
    error_message = "lock_table_name invalide."
  }
}

variable "kms_deletion_window_days" {
  type        = number
  default     = 30
  description = "Délai d'attente avant suppression effective de la clé KMS (jours)"

  validation {
    condition     = var.kms_deletion_window_days >= 7 && var.kms_deletion_window_days <= 30
    error_message = "kms_deletion_window_days doit être compris entre 7 et 30 jours."
  }
}

variable "noncurrent_version_expiration_days" {
  type        = number
  default     = 90
  description = "Rétention des versions non courantes de l'état (jours) — les versions restent lisibles pour le rollback"

  validation {
    condition     = var.noncurrent_version_expiration_days >= 30
    error_message = "noncurrent_version_expiration_days doit être >= 30 jours (l'état doit rester récupérable)."
  }
}

variable "state_access_principals" {
  type        = list(string)
  default     = []
  description = "ARNs des rôles/usagers autorisés à lire-écrire l'état (en plus du compte racine). Ex. : arn:aws:iam::123456789012:role/ci-terraform"
}

variable "tags" {
  type = map(string)
  default = {
    Project    = "erp-security-dashboard"
    Component  = "terraform-backend"
    ManagedBy  = "terraform"
    Repository = "https://github.com/Thebti02Oumaima/erp-security-dashboard"
  }
  description = "Tags appliqués à toutes les ressources du bootstrap"
}
