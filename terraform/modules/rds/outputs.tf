output "instance_id" {
  description = "Identifiant de l'instance RDS"
  value       = aws_db_instance.this.identifier
}

output "address" {
  description = "Adresse DNS de l'instance (hôte)"
  value       = aws_db_instance.this.address
}

output "endpoint" {
  description = "Endpoint complet (hôte:port)"
  value       = aws_db_instance.this.endpoint
}

output "port" {
  description = "Port d'écoute PostgreSQL"
  value       = aws_db_instance.this.port
}

output "db_name" {
  description = "Nom de la base de données"
  value       = aws_db_instance.this.db_name
}

output "master_username" {
  description = "Utilisateur maître"
  value       = aws_db_instance.this.username
}

output "master_password" {
  description = "Mot de passe maître (généré par Terraform, sensible)"
  value       = random_password.master.result
  sensitive   = true
}
