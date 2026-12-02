# ─────────────────────────────────────────────────────────────────────────────
# modules/acm — Certificat ACM + validation DNS Route 53
#
# Aucun ARN n'est inventé : le certificat est demandé à ACM pour un domaine
# réel fourni en variable, puis validé par enregistrement DNS dans la hosted
# zone Route 53 correspondante.
#
#  • domain_name + route53_zone_id fournis → certificat créé ET validé
#  • domain_name seul                      → certificat en attente de
#                                             validation (non utilisable)
#  • aucun des deux                        → aucun certificat (sortie null)
#
# Le certificat doit être dans la MÊME région que l'ALB (eu-west-1) : ACM est
# un service régional. Route 53 étant global, la zone peut être quelle que
# soit la région.
# ─────────────────────────────────────────────────────────────────────────────

variable "domain_name" {
  type        = string
  description = "Nom de domaine principal du certificat (ex. : erp.example.com)"

  validation {
    condition     = can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", var.domain_name))
    error_message = "domain_name doit être un FQDN valide (ex. : erp.example.com)."
  }
}

variable "route53_zone_id" {
  type        = string
  default     = null
  description = "ID de la hosted zone Route 53. null = pas de validation DNS automatique (certificat non utilisable tant que non validé manuellement)."

  validation {
    condition     = var.route53_zone_id == null || can(regex("^Z[A-Z0-9]{8,32}$", var.route53_zone_id))
    error_message = "route53_zone_id doit être un ID de hosted zone Route 53 valide (commençant par Z)."
  }
}

variable "subject_alternative_names" {
  type        = list(string)
  default     = []
  description = "Noms de domaine alternatifs (SAN) à inclure dans le certificat"
}

variable "tags" {
  type        = map(string)
  default     = {}
  description = "Tags appliqués au certificat"
}
