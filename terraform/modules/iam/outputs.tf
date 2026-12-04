output "execution_role_arn" {
  description = "ARN du rôle d'exécution ECS (pull ECR, logs, secrets)"
  value       = aws_iam_role.execution.arn
}

output "execution_role_name" {
  description = "Nom du rôle d'exécution ECS"
  value       = aws_iam_role.execution.name
}

output "task_role_arn" {
  description = "ARN du rôle de tâche ECS (permissions de l'application)"
  value       = aws_iam_role.task.arn
}

output "task_role_name" {
  description = "Nom du rôle de tâche ECS"
  value       = aws_iam_role.task.name
}

output "github_oidc_role_arn" {
  description = "ARN du rôle à configurer dans GitHub Actions (AWS_ROLE_ARN)"
  value       = aws_iam_role.github_oidc.arn
}

output "github_oidc_role_name" {
  description = "Nom du rôle CI/CD GitHub"
  value       = aws_iam_role.github_oidc.name
}
