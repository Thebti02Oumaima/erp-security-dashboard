# ─────────────────────────────────────────────────────────────────────────────
# modules/ecr — Registre de conteneurs chiffré, scan automatique, cycle de vie
# ─────────────────────────────────────────────────────────────────────────────

variable "name" {
  type        = string
  description = "Nom du dépôt ECR"

  validation {
    condition     = can(regex("^[a-z0-9]+(?:[._-][a-z0-9]+)*$", var.name))
    error_message = "Nom de dépôt ECR invalide (minuscules, chiffres, ._-)."
  }
}

variable "kms_key_arn" {
  type        = string
  default     = null
  description = "ARN d'une clé KMS pour chiffrer les images (null = AES256 géré par AWS)"
}

variable "scan_on_push" {
  type        = bool
  default     = true
  description = "Scanner les vulnérabilités à chaque push (Amazon Inspector)"
}

variable "image_tag_mutability" {
  type        = string
  default     = "IMMUTABLE"
  description = "IMMUTABLE interdit de réutiliser un tag (traçabilité des déploiements)"

  validation {
    condition     = contains(["IMMUTABLE", "MUTABLE"], var.image_tag_mutability)
    error_message = "image_tag_mutability doit être IMMUTABLE ou MUTABLE."
  }
}

variable "keep_last_images" {
  type        = number
  default     = 30
  description = "Nombre d'images taggées conservées"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués au dépôt"
}
