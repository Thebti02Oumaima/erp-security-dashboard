# ── Génération des valeurs secrètes (aucun secret en dur) ────────────────────

resource "random_password" "nextauth" {
  length  = 48
  special = false
}

resource "random_password" "n8n_webhook" {
  length  = 48
  special = false
}

resource "random_password" "log_integrity" {
  length  = 48
  special = false
}

# ── Secrets ──────────────────────────────────────────────────────────────────

locals {
  secrets = {
    database-url    = var.database_url
    nextauth-secret = random_password.nextauth.result
    n8n-webhook     = random_password.n8n_webhook.result
    log-integrity   = random_password.log_integrity.result
  }
}

# Ressource « enveloppe » du secret : nom, description, clé KMS, tags.
# Elle ne contient AUCUNE valeur secrète — celle-ci vit dans la ressource
# aws_secretsmanager_secret_version ci-dessous, qui porte le ignore_changes
# protégeant contre l'écrasement d'une rotation effectuée dans Secrets Manager.
# (ignore_changes = [secret_string] y serait invalide : cet attribut n'existe
# pas sur aws_secretsmanager_secret.)
resource "aws_secretsmanager_secret" "this" {
  for_each = local.secrets

  name        = "${var.name_prefix}/${each.key}"
  description = "Secret de l'application ERP Security — ${each.key}"
  kms_key_id  = var.kms_key_arn
  tags        = merge(var.tags, { Name = "${var.name_prefix}/${each.key}" })
}

resource "aws_secretsmanager_secret_version" "this" {
  for_each = local.secrets

  secret_id     = aws_secretsmanager_secret.this[each.key].id
  secret_string = each.value

  lifecycle {
    ignore_changes = [secret_string]
  }
}
