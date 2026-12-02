output "certificate_arn" {
  description = "ARN du certificat ACM. null si le certificat est encore en attente de validation (aucun route53_zone_id fourni)."
  value = (
    var.route53_zone_id != null
    ? aws_acm_certificate_validation.this[0].certificate_arn
    : null
  )
}

output "certificate_arn_raw" {
  description = "ARN du certificat tel que créé (PENDING_VALIDATION si non validé) — à ne PAS attacher à l'ALB avant validation."
  value       = aws_acm_certificate.this.arn
}

output "domain_name" {
  description = "Nom de domaine du certificat"
  value       = aws_acm_certificate.this.domain_name
}

output "validation_status" {
  description = "Statut de validation ACM (PENDING_VALIDATION / SUCCESS_VALIDATION)"
  value       = aws_acm_certificate.this.status
}

output "validation_record_fqdns" {
  description = "FQDNs des enregistrements DNS à créer manuellement si la zone n'est pas gérée par Route 53"
  value       = [for r in aws_route53_record.validation : r.fqdn]
}
