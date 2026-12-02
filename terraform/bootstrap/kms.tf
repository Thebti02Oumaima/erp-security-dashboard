# ─────────────────────────────────────────────────────────────────────────────
# bootstrap — clé KMS du state bucket (alias terraform-state)
#
# Le backend S3 référence kms_key_id = "alias/terraform-state" (backend.hcl).
# Politique de clé en deux statements :
#   1. administration complète par le compte racine (standard AWS)
#   2. utilisation par le service S3 uniquement, conditionnée à ce compte
# ─────────────────────────────────────────────────────────────────────────────

data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

locals {
  account_id       = data.aws_caller_identity.current.account_id
  partition        = data.aws_partition.current.partition
  account_root_arn = "arn:${local.partition}:iam::${local.account_id}:root"

  # Nom déterministe si non fourni : unique au niveau global grâce à l'ID de compte.
  state_bucket_name = coalesce(
    var.state_bucket_name,
    "erp-security-terraform-state-${local.account_id}"
  )
}

data "aws_iam_policy_document" "kms" {
  statement {
    sid    = "RootAccountFullAdministration"
    effect = "Allow"

    principals {
      type        = "AWS"
      identifiers = [local.account_root_arn]
    }

    actions   = ["kms:*"]
    resources = ["*"]
  }

  statement {
    sid    = "AllowS3ServiceUseOfTheKey"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["s3.amazonaws.com"]
    }

    actions = [
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:ReEncrypt*",
      "kms:GenerateDataKey*",
      "kms:DescribeKey",
      "kms:CreateGrant",
    ]

    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

resource "aws_kms_key" "state" {
  description             = "Chiffrement du state bucket Terraform (erp-security-dashboard)"
  deletion_window_in_days = var.kms_deletion_window_days
  enable_key_rotation     = true
  policy                  = data.aws_iam_policy_document.kms.json
  tags                    = { Name = "terraform-state" }
}

resource "aws_kms_alias" "state" {
  name          = "alias/terraform-state"
  target_key_id = aws_kms_key.state.key_id
}
