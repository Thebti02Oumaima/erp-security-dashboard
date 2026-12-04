# ─────────────────────────────────────────────────────────────────────────────
# modules/acm — certificat ACM + validation DNS
# ─────────────────────────────────────────────────────────────────────────────

resource "aws_acm_certificate" "this" {
  domain_name               = var.domain_name
  subject_alternative_names = var.subject_alternative_names
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }

  tags = merge(var.tags, { Name = var.domain_name })
}

# Enregistrements CNAME de validation DNS (automatiques si zone fournie).
resource "aws_route53_record" "validation" {
  for_each = var.route53_zone_id != null ? {
    for dvo in aws_acm_certificate.this.domain_validation_options :
    dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
    }
  } : {}

  allow_overwrite = true
  name            = each.value.name
  records         = [each.value.record]
  ttl             = 60
  type            = each.value.type
  zone_id         = var.route53_zone_id
}

# Validation du certificat : bloquante tant que Route 53 n'a pas propagé.
# Sans zone fournie, ce module s'arrête après la création du certificat
# (celui-ci reste PENDING_VALIDATION et ne peut pas être attaché à l'ALB).
resource "aws_acm_certificate_validation" "this" {
  count = var.route53_zone_id != null ? 1 : 0

  certificate_arn = aws_acm_certificate.this.arn

  validation_record_fqdns = [
    for record in aws_route53_record.validation : record.fqdn
  ]

  timeouts {
    create = "15m"
  }
}
