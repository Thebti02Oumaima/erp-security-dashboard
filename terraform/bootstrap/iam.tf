# ─────────────────────────────────────────────────────────────────────────────
# bootstrap — politique IAM least-privilege d'accès à l'état
#
# Politique MANAGÉE détachée : elle est créée ici (prête à être attachée au
# rôle de déploiement/CI), mais son attachement est volontairement laissé à
# l'opérateur via var.state_access_principals + aws_iam_role_policy_attachment
# hors périmètre, afin de ne pas rattacher un rôle qui n'existe pas encore.
#
# Périmètre exact :
#   • S3  : lecture/écriture DES SEULS objets du state bucket
#   • DDB : les 4 opérations de verrouillage sur la SEULE table de locks
#   • KMS : déchiffrement/chiffrement de la SEULE clé d'état
# Aucun "*" sur les ressources.
# ─────────────────────────────────────────────────────────────────────────────

data "aws_iam_policy_document" "state_access" {
  # ── S3 : bucket (opérations de niveau bucket) ─────────────────────────────
  statement {
    sid    = "StateBucketLevelAccess"
    effect = "Allow"

    actions = [
      "s3:ListBucket",
      "s3:GetBucketVersioning",
      "s3:GetBucketLocation",
      "s3:ListBucketVersions",
      "s3:GetLifecycleConfiguration",
    ]

    resources = [aws_s3_bucket.state.arn]
  }

  # ── S3 : objets d'état (tfstate) ──────────────────────────────────────────
  statement {
    sid    = "StateObjectAccess"
    effect = "Allow"

    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
    ]

    resources = ["${aws_s3_bucket.state.arn}/*"]
  }

  # ── DynamoDB : verrouillage d'état, sur la seule table de locks ───────────
  statement {
    sid    = "StateLockAccess"
    effect = "Allow"

    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:DeleteItem",
      "dynamodb:DescribeTable",
    ]

    resources = [aws_dynamodb_table.locks.arn]
  }

  # ── KMS : uniquement la clé du state bucket ───────────────────────────────
  statement {
    sid    = "StateKmsAccess"
    effect = "Allow"

    actions = [
      "kms:Decrypt",
      "kms:Encrypt",
      "kms:GenerateDataKey*",
      "kms:DescribeKey",
      "kms:CreateGrant",
      "kms:RetireGrant",
    ]

    resources = [aws_kms_key.state.arn]
  }
}

resource "aws_iam_policy" "state_access" {
  name        = "terraform-state-access"
  description = "Least-privilege : accès au state bucket Terraform, à sa table de verrouillage et à sa clé KMS"
  policy      = data.aws_iam_policy_document.state_access.json
  tags        = { Name = "terraform-state-access" }
}
