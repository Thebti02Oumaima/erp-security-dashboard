output "secret_arns" {
  description = "ARNs des secrets (jamais les valeurs)"
  value       = { for k, s in aws_secretsmanager_secret.this : k => s.arn }
}

output "secret_ids" {
  description = "Noms/IDs des secrets"
  value       = { for k, s in aws_secretsmanager_secret.this : k => s.name }
}

# ARN de l'URL de base de données, pratique pour l'ECS Task Definition
output "database_url_secret_arn" {
  description = "ARN du secret contenant DATABASE_URL"
  value       = aws_secretsmanager_secret.this["database-url"].arn
}
