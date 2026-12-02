# ─────────────────────────────────────────────────────────────────────────────
# bootstrap — table DynamoDB de verrouillage d'état
#
# Le backend S3 référence dynamodb_table = "terraform-locks" (backend.hcl).
# La table porte la clé de partition obligatoire "LockID" (type S), exigée
# par le mécanisme de state locking de Terraform.
#
# • PAY_PER_REQUEST : pas de capacité provisionnée (table quasi gratuite)
# • SSE : chiffrement au repos activé
# • PITR : point-in-time recovery (récupération de l'état sur 35 jours)
# ─────────────────────────────────────────────────────────────────────────────

resource "aws_dynamodb_table" "locks" {
  name         = var.lock_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "LockID"

  attribute {
    name = "LockID"
    type = "S"
  }

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = { Name = var.lock_table_name }
}
