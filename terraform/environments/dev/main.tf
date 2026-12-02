# ─────────────────────────────────────────────────────────────────────────────
# ENVIRONNEMENT DEV — assemblage des modules réutilisables
#
# Dépendances (aucun cycle) :
#   network → kms → security-groups → ecr → rds → secrets → iam → ecs → waf
#                                                        └────────→ monitoring
# ─────────────────────────────────────────────────────────────────────────────

locals {
  name_prefix = "erp-dev"
}

# ═══════════════════════════════════════════════════════════════════════════
# Réseau
# ═══════════════════════════════════════════════════════════════════════════

module "network" {
  source = "../../modules/network"

  name_prefix         = local.name_prefix
  vpc_cidr            = "10.10.0.0/16"
  public_subnet_cidrs = ["10.10.0.0/24", "10.10.1.0/24"]
  app_subnet_cidrs    = ["10.10.10.0/24", "10.10.11.0/24"]
  data_subnet_cidrs   = ["10.10.20.0/24", "10.10.21.0/24"]

  az_count           = 2
  single_nat_gateway = true # dev : une seule NAT (coût)

  # VPC Flow Logs chiffrés avec la même CMK que les logs applicatifs.
  # La politique de la clé autorise kms:ViaService logs.amazonaws.com.
  flow_log_kms_key_arn = module.kms_logs.key_arn
}

# ═══════════════════════════════════════════════════════════════════════════
# Clés de chiffrement (une par usage : cloisonner les droits)
# ═══════════════════════════════════════════════════════════════════════════

module "kms_logs" {
  source = "../../modules/kms"

  name_prefix = "${local.name_prefix}-logs"
  description = "Chiffrement des logs CloudWatch (ECS, VPC Flow Logs, CloudTrail)"
  tags        = {}
}

module "kms_secrets" {
  source = "../../modules/kms"

  name_prefix = "${local.name_prefix}-secrets"
  description = "Chiffrement des secrets applicatifs (Secrets Manager)"
}

module "kms_rds" {
  source = "../../modules/kms"

  name_prefix = "${local.name_prefix}-rds"
  description = "Chiffrement au repos de la base PostgreSQL et de ses snapshots"
}

# ═══════════════════════════════════════════════════════════════════════════
# Sécurité réseau
# ═══════════════════════════════════════════════════════════════════════════

module "security_groups" {
  source = "../../modules/security-groups"

  name_prefix       = local.name_prefix
  vpc_id            = module.network.vpc_id
  alb_ingress_cidrs = var.admin_cidrs
}

# ═══════════════════════════════════════════════════════════════════════════
# Registre de conteneurs
# ═══════════════════════════════════════════════════════════════════════════

module "ecr" {
  source = "../../modules/ecr"

  name         = "${local.name_prefix}-web"
  kms_key_arn  = module.kms_logs.key_arn
  scan_on_push = true
}

# ═══════════════════════════════════════════════════════════════════════════
# Base de données
# ═══════════════════════════════════════════════════════════════════════════

module "rds" {
  source = "../../modules/rds"

  name_prefix           = local.name_prefix
  subnet_ids            = module.network.data_subnet_ids
  security_group_id     = module.security_groups.db_sg_id
  kms_key_arn           = module.kms_rds.key_arn
  instance_class        = var.db_instance_class
  multi_az              = false
  deletion_protection   = false
  backup_retention_days = 1
  skip_final_snapshot   = true
}

# URL de connexion construite à partir des sorties RDS (le mot de passe est
# sensible : cette locale est sensible et n'apparaît jamais dans les logs).
locals {
  database_url = "postgresql://${module.rds.master_username}:${module.rds.master_password}@${module.rds.address}:${module.rds.port}/${module.rds.db_name}"
}

# ═══════════════════════════════════════════════════════════════════════════
# Secrets (Secrets Manager)
# ═══════════════════════════════════════════════════════════════════════════

module "secrets" {
  source = "../../modules/secrets"

  name_prefix  = "${local.name_prefix}/app"
  kms_key_arn  = module.kms_secrets.key_arn
  database_url = local.database_url
}

# ═══════════════════════════════════════════════════════════════════════════
# Rôles IAM (least privilege + OIDC GitHub)
# ═══════════════════════════════════════════════════════════════════════════

module "iam" {
  source = "../../modules/iam"

  name_prefix          = local.name_prefix
  github_org           = var.github_organization
  github_repo          = var.github_repository
  github_environment   = var.github_environment
  github_workflow_ref  = var.github_workflow_ref
  create_oidc_provider = true

  ecr_repository_arn    = module.ecr.repository_arn
  secret_arns           = values(module.secrets.secret_arns)
  kms_key_arns          = [module.kms_secrets.key_arn, module.kms_logs.key_arn]
  log_group_name_prefix = "/ecs/${local.name_prefix}"
}

# ═══════════════════════════════════════════════════════════════════════════
# Certificat TLS (ACM) — optionnel : déclenché par domain_name
# ═══════════════════════════════════════════════════════════════════════════

module "acm" {
  count  = var.domain_name != null ? 1 : 0
  source = "../../modules/acm"

  domain_name               = var.domain_name
  route53_zone_id           = var.route53_zone_id
  subject_alternative_names = []
}

# ═══════════════════════════════════════════════════════════════════════════
# Conteneurs (ECS Fargate + ALB)
# ═══════════════════════════════════════════════════════════════════════════

module "ecs" {
  source = "../../modules/ecs"

  name_prefix        = local.name_prefix
  vpc_id             = module.network.vpc_id
  alb_subnet_ids     = module.network.public_subnet_ids
  private_subnet_ids = module.network.app_subnet_ids
  alb_sg_id          = module.security_groups.alb_sg_id
  app_sg_id          = module.security_groups.app_sg_id

  execution_role_arn = module.iam.execution_role_arn
  task_role_arn      = module.iam.task_role_arn

  image_uri     = "${module.ecr.repository_url}:${var.image_tag}"
  desired_count = var.app_desired_count
  cpu           = "512"
  memory        = "1024"

  nextauth_url = var.public_url
  ai_mode      = "mock"

  # Secrets injectés au démarrage — jamais dans la définition de tâche
  secrets = {
    DATABASE_URL         = module.secrets.secret_arns["database-url"]
    NEXTAUTH_SECRET      = module.secrets.secret_arns["nextauth-secret"]
    N8N_WEBHOOK_SECRET   = module.secrets.secret_arns["n8n-webhook"]
    LOG_INTEGRITY_SECRET = module.secrets.secret_arns["log-integrity"]
  }

  environment = {
    RATE_LIMIT_MAX = "60"
  }

  # HTTPS : certificat fourni explicitement (certificate_arn) OU créé par le
  # module ACM si domain_name est renseigné. require_https force la présence
  # d'un certificat (précondition dans modules/ecs).
  certificate_arn = (
    var.certificate_arn != null
    ? var.certificate_arn
    : try(module.acm[0].certificate_arn, null)
  )
  require_https              = var.require_https
  enable_deletion_protection = false
  enable_access_logs         = true
  log_retention_days         = 30
  log_kms_key_arn            = module.kms_logs.key_arn
  enable_container_insights  = true
  enable_autoscaling         = false

  enable_n8n           = var.enable_n8n
  enable_log_generator = var.enable_log_generator
  log_generator_environment = {
    INTERVAL_MS = "3000"
  }
  log_generator_secrets = {
    DATABASE_URL = module.secrets.secret_arns["database-url"]
  }
}

# ═══════════════════════════════════════════════════════════════════════════
# Protection du périmètre (WAF)
# ═══════════════════════════════════════════════════════════════════════════

module "waf" {
  count  = var.enable_waf ? 1 : 0
  source = "../../modules/waf"

  name                = "${local.name_prefix}-alb-waf"
  alb_arn             = module.ecs.alb_arn
  rate_limit_per_5min = 2000
}

# ═══════════════════════════════════════════════════════════════════════════
# Audit & supervision
# ═══════════════════════════════════════════════════════════════════════════

module "monitoring" {
  source = "../../modules/monitoring"

  name_prefix         = local.name_prefix
  kms_key_arn         = module.kms_logs.key_arn
  notification_emails = var.notification_emails

  alb_arn_suffix   = module.ecs.alb_arn_suffix
  ecs_cluster_name = module.ecs.cluster_name
  ecs_service_name = module.ecs.web_service_name
}
