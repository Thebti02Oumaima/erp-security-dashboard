# ── Sorties utiles pour le pipeline CI/CD et l'exploitation ──────────────────

output "vpc_id" {
  description = "ID de la VPC"
  value       = module.network.vpc_id
}

output "ecr_repository_url" {
  description = "URL du dépôt ECR (à configurer dans GitHub Actions)"
  value       = module.ecr.repository_url
}

output "ecs_cluster_name" {
  description = "Nom du cluster ECS"
  value       = module.ecs.cluster_name
}

output "ecs_service_name" {
  description = "Nom du service ECS à redéployer"
  value       = module.ecs.web_service_name
}

output "alb_dns_name" {
  description = "DNS de l'ALB (URL d'accès)"
  value       = module.ecs.alb_dns_name
}

output "health_check_url" {
  description = "URL du health check post-déploiement"
  value       = "http://${module.ecs.alb_dns_name}/api/health"
}

output "github_oidc_role_arn" {
  description = "ARN du rôle OIDC à renseigner dans GitHub Actions (AWS_ROLE_ARN)"
  value       = module.iam.github_oidc_role_arn
}

output "security_alerts_topic_arn" {
  description = "Topic SNS des alertes de sécurité"
  value       = module.monitoring.alerts_topic_arn
}

output "cloudtrail_bucket" {
  description = "Bucket d'audit CloudTrail"
  value       = module.monitoring.trail_bucket
}

output "waf_web_acl_arn" {
  description = "ARN de la Web ACL WAF (null si désactivé)"
  value       = try(module.waf[0].web_acl_arn, null)
}

output "rds_endpoint" {
  description = "Endpoint de la base (ne contient aucun secret)"
  value       = module.rds.endpoint
  sensitive   = false
}
