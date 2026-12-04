output "alb_sg_id" {
  description = "Security Group de l'ALB"
  value       = aws_security_group.alb.id
}

output "app_sg_id" {
  description = "Security Group des taches ECS"
  value       = aws_security_group.app.id
}

output "db_sg_id" {
  description = "Security Group de RDS"
  value       = aws_security_group.db.id
}
