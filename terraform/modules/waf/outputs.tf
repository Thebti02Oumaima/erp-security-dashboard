output "web_acl_arn" {
  description = "ARN de la Web ACL WAF"
  value       = aws_wafv2_web_acl.this.arn
}

output "web_acl_id" {
  description = "ID de la Web ACL WAF"
  value       = aws_wafv2_web_acl.this.id
}
