output "repository_url" {
  description = "URL du dépôt ECR (à utiliser comme image URI)"
  value       = aws_ecr_repository.this.repository_url
}

output "repository_arn" {
  description = "ARN du dépôt ECR"
  value       = aws_ecr_repository.this.arn
}

output "repository_name" {
  description = "Nom du dépôt ECR"
  value       = aws_ecr_repository.this.name
}
