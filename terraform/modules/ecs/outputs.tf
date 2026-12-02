output "cluster_name" {
  description = "Nom du cluster ECS"
  value       = aws_ecs_cluster.this.name
}

output "cluster_arn" {
  description = "ARN du cluster ECS"
  value       = aws_ecs_cluster.this.arn
}

output "alb_arn" {
  description = "ARN de l'ALB (cible de l'association WAF)"
  value       = aws_lb.this.arn
}

output "alb_dns_name" {
  description = "Nom DNS de l'ALB"
  value       = aws_lb.this.dns_name
}

output "alb_zone_id" {
  description = "Zone ID de l'ALB (pour un enregistrement Route 53)"
  value       = aws_lb.this.zone_id
}

output "alb_arn_suffix" {
  description = "Suffixe ARN de l'ALB (pour les métriques CloudWatch)"
  value       = aws_lb.this.arn_suffix
}

output "listener_arns" {
  description = "ARNs des listeners de l'ALB"
  value = merge(
    { http = aws_lb_listener.http.arn },
    var.certificate_arn != null ? { https = aws_lb_listener.https[0].arn } : {},
  )
}

output "web_target_group_arn" {
  description = "ARN du target group de l'application"
  value       = aws_lb_target_group.web.arn
}

output "web_service_name" {
  description = "Nom du service ECS web"
  value       = aws_ecs_service.web.name
}

output "web_log_group_name" {
  description = "Nom du groupe de logs de l'application"
  value       = aws_cloudwatch_log_group.web.name
}

output "web_log_group_arn" {
  description = "ARN du groupe de logs de l'application"
  value       = aws_cloudwatch_log_group.web.arn
}

output "alb_access_logs_bucket" {
  description = "Bucket des logs d'accès de l'ALB (null si désactivé)"
  value       = try(aws_s3_bucket.alb_logs[0].id, null)
}

output "n8n_alb_dns_name" {
  description = "DNS de l'ALB interne n8n (null si désactivé)"
  value       = try(aws_lb.n8n[0].dns_name, null)
}
