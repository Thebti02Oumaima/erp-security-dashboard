# ── Sorties du bootstrap (à reporter dans backend.hcl des environnements) ────

output "state_bucket_name" {
  description = "Nom du bucket d'état → à placer dans bucket = \"...\" de backend.hcl"
  value       = aws_s3_bucket.state.id
}

output "state_bucket_arn" {
  description = "ARN du bucket d'état"
  value       = aws_s3_bucket.state.arn
}

output "state_bucket_region" {
  description = "Région du bucket d'état"
  value       = aws_s3_bucket.state.region
}

output "kms_key_arn" {
  description = "ARN de la clé KMS du state"
  value       = aws_kms_key.state.arn
}

output "kms_alias_name" {
  description = "Alias de la clé → kms_key_id = \"alias/terraform-state\" dans backend.hcl"
  value       = aws_kms_alias.state.name
}

output "lock_table_name" {
  description = "Nom de la table de verrouillage → dynamodb_table dans backend.hcl"
  value       = aws_dynamodb_table.locks.name
}

output "lock_table_arn" {
  description = "ARN de la table de verrouillage"
  value       = aws_dynamodb_table.locks.arn
}

output "state_access_policy_arn" {
  description = "ARN de la politique IAM least-privilege d'accès à l'état (à attacher au rôle de déploiement)"
  value       = aws_iam_policy.state_access.arn
}

output "backend_hcl_snippet" {
  description = "Fragment backend.hcl à copier dans environments/<env>/backend.hcl"
  value       = <<-EOT
    bucket         = "${aws_s3_bucket.state.id}"
    key            = "erp-security-dashboard/<env>/terraform.tfstate"
    region         = "${aws_s3_bucket.state.region}"
    dynamodb_table = "${aws_dynamodb_table.locks.name}"
    encrypt        = true
    kms_key_id     = "${aws_kms_alias.state.name}"
  EOT
}
