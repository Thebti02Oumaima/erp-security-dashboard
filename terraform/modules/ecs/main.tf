# ─────────────────────────────────────────────────────────────────────────────
# modules/ecs — ECS Fargate + ALB + service applicatif (+ n8n/log-generator)
#
# Pourquoi ECS Fargate plutôt qu'EC2 ou EKS :
#  • L'application est UN conteneur Next.js stateless → pas besoin de la
#    flexibilité d'EC2 (ni de patcher/ durcir un AMI)
#  • Fargate = pas de gestion de serveurs, facturation à la seconde, isolation
#    du kernel entre tâches
#  • EKS ajouterait une couche opérationnelle (control plane, upgrades) sans
#    bénéfice pour un seul service
#  • L'ALB fournit TLS, health checks et le rollback automatique
# ─────────────────────────────────────────────────────────────────────────────

data "aws_region" "current" {}

# ═══════════════════════════════════════════════════════════════════════════
# Cluster
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_ecs_cluster" "this" {
  name = "${var.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = var.enable_container_insights ? "enabled" : "disabled"
  }

  tags = merge(var.tags, { Name = "${var.name_prefix}-cluster" })
}

resource "aws_ecs_cluster_capacity_providers" "this" {
  cluster_name = aws_ecs_cluster.this.name

  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 100
    base              = 1
  }
}

# ═══════════════════════════════════════════════════════════════════════════
# Groupes de logs CloudWatch (rétention limitée = coût + conformité)
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_cloudwatch_log_group" "web" {
  name              = "/ecs/${var.name_prefix}/web"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.log_kms_key_arn
  tags              = var.tags
}

resource "aws_cloudwatch_log_group" "n8n" {
  count = var.enable_n8n ? 1 : 0

  name              = "/ecs/${var.name_prefix}/n8n"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.log_kms_key_arn
  tags              = var.tags
}

resource "aws_cloudwatch_log_group" "log_generator" {
  count = var.enable_log_generator ? 1 : 0

  name              = "/ecs/${var.name_prefix}/log-generator"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.log_kms_key_arn
  tags              = var.tags
}

# ═══════════════════════════════════════════════════════════════════════════
# ALB public + logs d'accès
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_s3_bucket" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  bucket_prefix = "${var.name_prefix}-alb-logs-"
  tags          = merge(var.tags, { Name = "${var.name_prefix}-alb-logs" })
}

resource "aws_s3_bucket_public_access_block" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  bucket                  = aws_s3_bucket.alb_logs[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  bucket = aws_s3_bucket.alb_logs[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  bucket = aws_s3_bucket.alb_logs[0].id

  rule {
    id     = "expire-old-logs"
    status = "Enabled"

    # filter vide = s'applique à TOUS les objets du bucket (comportement
    # identique à l'ancien défaut sans filter ; requis explicitement par le
    # provider AWS >= 5.x).
    filter {}

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    expiration {
      days = 365
    }
  }
}

data "aws_caller_identity" "current" {}

# Politique d'accès aux logs de l'ALB.
# On utilise le service principal régional (logdelivery.elasticloadbalancing)
# plutôt que l'account ID ELB propre à chaque région, et la condition
# aws:SourceAccount plutôt que SourceArn (SourceArn créerait un cycle
# ALB → bucket → policy → ALB).
data "aws_iam_policy_document" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  statement {
    sid    = "AllowELBLogDeliveryPutObject"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["logdelivery.elasticloadbalancing.amazonaws.com"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.alb_logs[0].arn}/*"]

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  statement {
    sid    = "AllowELBLogDeliveryAclCheck"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["logdelivery.elasticloadbalancing.amazonaws.com"]
    }

    actions   = ["s3:GetBucketAcl", "s3:ListBucket", "s3:GetBucketLocation"]
    resources = [aws_s3_bucket.alb_logs[0].arn]

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_s3_bucket_policy" "alb_logs" {
  count = var.enable_access_logs ? 1 : 0

  bucket = aws_s3_bucket.alb_logs[0].id
  policy = data.aws_iam_policy_document.alb_logs[0].json
}

resource "aws_lb" "this" {
  name               = "${var.name_prefix}-alb"
  internal           = var.alb_internal
  load_balancer_type = "application"
  security_groups    = [var.alb_sg_id]
  subnets            = var.alb_subnet_ids

  # durcissement : en-têtes invalides rejetés, HTTP/2, idle timeout raisonnable
  drop_invalid_header_fields = true
  enable_http2               = true
  idle_timeout               = 60

  enable_deletion_protection = var.enable_deletion_protection

  dynamic "access_logs" {
    for_each = var.enable_access_logs ? [1] : []
    content {
      bucket  = aws_s3_bucket.alb_logs[0].bucket
      prefix  = "alb"
      enabled = true
    }
  }

  tags = merge(var.tags, { Name = "${var.name_prefix}-alb" })
}

# ═══════════════════════════════════════════════════════════════════════════
# Target groups
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_lb_target_group" "web" {
  name_prefix = "web"
  port        = var.app_port
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    enabled             = true
    path                = var.health_check_path
    port                = "traffic-port"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 5
  }

  deregistration_delay = 30

  tags = merge(var.tags, { Name = "${var.name_prefix}-web-tg" })

  lifecycle {
    create_before_destroy = true
  }
}

# ═══════════════════════════════════════════════════════════════════════════
# Listeners : HTTP → redirection HTTPS, HTTPS → application
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.this.arn
  port              = 80
  protocol          = "HTTP"

  # HTTPS obligatoire en production : sans certificat, l'apply échoue ici
  # plutôt que de déployer silencieusement du HTTP.
  lifecycle {
    precondition {
      condition     = !var.require_https || var.certificate_arn != null
      error_message = "require_https = true : certificate_arn est requis — le trafic production doit être servi en HTTPS."
    }
  }

  dynamic "default_action" {
    for_each = var.certificate_arn != null ? [1] : []
    content {
      type = "redirect"

      redirect {
        port        = "443"
        protocol    = "HTTPS"
        status_code = "HTTP_301"
      }
    }
  }

  dynamic "default_action" {
    for_each = var.certificate_arn == null ? [1] : []
    content {
      type             = "forward"
      target_group_arn = aws_lb_target_group.web.arn
    }
  }
}

resource "aws_lb_listener" "https" {
  count = var.certificate_arn != null ? 1 : 0

  load_balancer_arn = aws_lb.this.arn
  port              = 443
  protocol          = "HTTPS"
  certificate_arn   = var.certificate_arn
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}
