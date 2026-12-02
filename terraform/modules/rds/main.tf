# Identifiant maître généré ici (48 caractères, sans caractères spéciaux
# pour rester utilisable dans une URL sans encodage).
resource "random_password" "master" {
  length      = 48
  special     = false
  upper       = true
  lower       = true
  numeric     = true
  min_upper   = 1
  min_lower   = 1
  min_numeric = 1
}

resource "aws_db_subnet_group" "this" {
  name       = "${var.name_prefix}-db"
  subnet_ids = var.subnet_ids
  tags       = merge(var.tags, { Name = "${var.name_prefix}-db-subnet-group" })
}

# TLS obligatoire : toute connexion non chiffrée est rejetée par PostgreSQL
resource "aws_db_parameter_group" "this" {
  name   = "${var.name_prefix}-postgres16"
  family = "postgres${split(".", var.engine_version)[0]}"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  parameter {
    name  = "log_connections"
    value = "1"
  }

  parameter {
    name  = "log_disconnections"
    value = "1"
  }

  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }

  tags = var.tags
}

resource "aws_db_instance" "this" {
  identifier     = "${var.name_prefix}-postgres"
  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  db_name  = var.db_name
  username = var.db_username
  password = random_password.master.result

  # ── Réseau : strictement privé ─────────────────────────────────────────
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [var.security_group_id]
  publicly_accessible    = false
  multi_az               = var.multi_az

  # ── Chiffrement au repos ───────────────────────────────────────────────
  storage_encrypted = true
  kms_key_id        = var.kms_key_arn

  # ── Stockage ───────────────────────────────────────────────────────────
  storage_type               = "gp3"
  allocated_storage          = var.allocated_storage_gb
  max_allocated_storage      = var.max_allocated_storage_gb > 0 ? var.max_allocated_storage_gb : null
  auto_minor_version_upgrade = true
  apply_immediately          = false

  # ── Sauvegardes & cycle de vie ─────────────────────────────────────────
  backup_retention_period = var.backup_retention_days
  backup_window           = "02:00-03:00"
  maintenance_window      = "sun:04:00-sun:05:00"
  deletion_protection     = var.deletion_protection
  skip_final_snapshot     = var.skip_final_snapshot
  final_snapshot_identifier = var.skip_final_snapshot ? null : (
    "${var.name_prefix}-final-${formatdate("YYYYMMDDhhmmss", timestamp())}"
  )
  delete_automated_backups = false

  # ── Supervision ────────────────────────────────────────────────────────
  enabled_cloudwatch_logs_exports       = ["postgresql", "upgrade"]
  performance_insights_enabled          = var.performance_insights_enabled
  performance_insights_kms_key_id       = var.performance_insights_enabled ? var.kms_key_arn : null
  performance_insights_retention_period = var.performance_insights_enabled ? 7 : null

  # Authentification IAM (mots de passe RDS jamais utilisés côté applicatif
  # si adoptée plus tard)
  iam_database_authentication_enabled = true

  copy_tags_to_snapshot = true
  tags                  = merge(var.tags, { Name = "${var.name_prefix}-postgres" })

  lifecycle {
    # Le nom du snapshot final dépend du moment de destruction
    ignore_changes = [final_snapshot_identifier]
  }
}
