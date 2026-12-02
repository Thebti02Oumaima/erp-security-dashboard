data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}
data "aws_region" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  partition  = data.aws_partition.current.partition

  # ── Sujet OIDC STRICT (aucun joker) ──────────────────────────────────────
  # Le rôle n'est assumable QUE depuis un workflow rattaché à un GitHub
  # Environment protégé. On a retiré :
  #   • "ref:refs/heads/*"      → toute branche pouvait assumer le rôle
  #   • "pull_request"          → une PR (dont une PR issue d'un fork)
  #                               pouvait assumer le rôle et pousser en ECR
  # StringEquals (et non StringLike) : correspondance exacte, pas de motif.
  github_sub_claims = [
    "repo:${var.github_org}/${var.github_repo}:environment:${var.github_environment}",
  ]
}

# ═══════════════════════════════════════════════════════════════════════════
# 1. Rôle d'exécution ECS — démarrage du conteneur
# ═══════════════════════════════════════════════════════════════════════════

data "aws_iam_policy_document" "ecs_tasks_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${var.name_prefix}-ecs-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
  tags               = merge(var.tags, { Name = "${var.name_prefix}-ecs-execution" })
}

data "aws_iam_policy_document" "execution" {
  # Autorisation de pull ECR (le token est global, le reste est scoppé au dépôt)
  statement {
    sid       = "EcrAuth"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPull"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
    ]
    resources = [var.ecr_repository_arn]
  }

  statement {
    sid = "CloudWatchLogs"
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    # Scoppé aux seuls groupes de logs de l'application (pas de cycle avec
    # modules/ecs : on construit l'ARN à partir du préfixe, pas d'une sortie).
    resources = [
      "arn:${local.partition}:logs:${data.aws_region.current.name}:${local.account_id}:log-group:${var.log_group_name_prefix}*:log-stream:*",
    ]
  }

  # Secrets injectés au démarrage (DATABASE_URL, NEXTAUTH_SECRET…)
  dynamic "statement" {
    for_each = length(var.secret_arns) > 0 ? [1] : []
    content {
      sid       = "ReadAppSecrets"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = var.secret_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.kms_key_arns) > 0 ? [1] : []
    content {
      sid       = "DecryptWithCmk"
      actions   = ["kms:Decrypt"]
      resources = var.kms_key_arns
    }
  }
}

resource "aws_iam_role_policy" "execution" {
  name   = "${var.name_prefix}-ecs-execution"
  role   = aws_iam_role.execution.id
  policy = data.aws_iam_policy_document.execution.json
}

# ═══════════════════════════════════════════════════════════════════════════
# 2. Rôle de tâche — permissions de l'application en cours d'exécution
# ═══════════════════════════════════════════════════════════════════════════

resource "aws_iam_role" "task" {
  name               = "${var.name_prefix}-ecs-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks_assume.json
  tags               = merge(var.tags, { Name = "${var.name_prefix}-ecs-task" })
}

data "aws_iam_policy_document" "task" {
  # L'application relit ses secrets à l'exécution (rotation possible sans
  # redémarrage explicite) — limité aux secrets de l'application.
  dynamic "statement" {
    for_each = length(var.secret_arns) > 0 ? [1] : []
    content {
      sid       = "ReadAppSecrets"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = var.secret_arns
    }
  }

  dynamic "statement" {
    for_each = length(var.kms_key_arns) > 0 ? [1] : []
    content {
      sid       = "DecryptWithCmk"
      actions   = ["kms:Decrypt"]
      resources = var.kms_key_arns
    }
  }

  # Aucune autre permission : ni S3, ni IAM, ni EC2, ni RDS (connexion
  # PostgreSQL uniquement via le réseau + identifiants du secret).
}

resource "aws_iam_role_policy" "task" {
  name   = "${var.name_prefix}-ecs-task"
  role   = aws_iam_role.task.id
  policy = data.aws_iam_policy_document.task.json
}

# ═══════════════════════════════════════════════════════════════════════════
# 3. Rôle CI/CD GitHub Actions (OIDC) — aucune clé AWS statique
# ═══════════════════════════════════════════════════════════════════════════

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 0 : 1
  url   = "https://token.actions.githubusercontent.com"
}

resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 1 : 0

  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
  tags            = var.tags
}

data "aws_iam_policy_document" "github_oidc_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type = "Federated"
      identifiers = [
        var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn,
      ]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # Sujet : correspondance EXACTE sur l'environnement GitHub.
    # StringEquals (et non StringLike) ⇒ aucun joker possible : ni une PR
    # (fork comprise), ni une branche arbitraire ne peut assumer ce rôle.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.github_sub_claims
    }

    # Optionnel mais recommandé en prod : exiger le fichier de workflow
    # exact, pour empêcher un workflow forké ou ajouté dans le même dépôt
    # (même environnement) d'assumer le rôle.
    dynamic "condition" {
      for_each = var.github_workflow_ref != null ? [1] : []
      content {
        test     = "StringEquals"
        variable = "token.actions.githubusercontent.com:job_workflow_ref"
        values   = [var.github_workflow_ref]
      }
    }
  }
}

resource "aws_iam_role" "github_oidc" {
  name               = "${var.name_prefix}-github-deploy"
  assume_role_policy = data.aws_iam_policy_document.github_oidc_assume.json
  tags               = merge(var.tags, { Name = "${var.name_prefix}-github-deploy" })
}

data "aws_iam_policy_document" "github_deploy" {
  # ── ECR : pousser l'image construite par le pipeline ──
  statement {
    sid       = "EcrAuth"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
      "ecr:PutImage",
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:DescribeRepositories",
    ]
    resources = [var.ecr_repository_arn]
  }

  # ── ECS : mise à jour du service + suivi du déploiement ──
  statement {
    sid = "EcsDeploy"
    actions = [
      "ecs:UpdateService",
      "ecs:DescribeServices",
      "ecs:DescribeTasks",
      "ecs:ListTasks",
      "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"]
  }

  statement {
    sid     = "PassTaskRoles"
    actions = ["iam:PassRole"]
    # Le pipeline ne peut passer QUE les rôles de ce module (jamais rôles
    # administratifs ou rôles d'autres services).
    resources = [
      aws_iam_role.task.arn,
      aws_iam_role.execution.arn,
    ]
  }

  # ── Supervision post-déploiement ──
  statement {
    sid = "DeployObservability"
    actions = [
      "cloudwatch:DescribeAlarms",
      "logs:DescribeLogGroups",
      "logs:FilterLogEvents",
      "logs:GetLogEvents",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_deploy" {
  name   = "${var.name_prefix}-github-deploy"
  role   = aws_iam_role.github_oidc.id
  policy = data.aws_iam_policy_document.github_deploy.json
}
