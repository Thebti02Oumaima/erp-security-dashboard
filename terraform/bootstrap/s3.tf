# ─────────────────────────────────────────────────────────────────────────────
# bootstrap — bucket S3 de state Terraform
#
# Contrôles appliqués (conformité « state bucket » durci) :
#   • Versioning            → récupération après corruption / apply raté
#   • SSE-KMS (CMK)         → chiffrement au repos par la clé alias/terraform-state
#   • Bucket key enabled    → réduction du coût des appels KMS
#   • Block Public Access   → les 4 flags à true (aucun accès public possible)
#   • Ownership controls    → BucketOwnerEnforced (ACL désactivées)
#   • Lifecycle             → purge des versions non courantes + upload incomplets
#   • Bucket policy         → refuse tout accès non-TLS et toute écriture non chiffrée
# ─────────────────────────────────────────────────────────────────────────────

resource "aws_s3_bucket" "state" {
  bucket = local.state_bucket_name
  tags   = { Name = local.state_bucket_name }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.state.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket = aws_s3_bucket.state.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    object_ownership = "BucketOwnerEnforced" # ACL complètement désactivées
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  # Versions non courantes : conservées 90 jours (rollback possible),
  # puis passées en STANDARD_IA avant purge.
  rule {
    id     = "state-version-retention"
    status = "Enabled"
    filter {}

    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "STANDARD_IA"
    }

    noncurrent_version_expiration {
      noncurrent_days = var.noncurrent_version_expiration_days
    }
  }

  # Uploads multipart interrompus : purgés après 7 jours.
  rule {
    id     = "abort-incomplete-multipart"
    status = "Enabled"
    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

# ── Bucket policy : chiffrement + TLS obligatoires ───────────────────────────
# Refuse (Deny) tout accès non-TLS et toute écriture sans SSE-KMS.
# Les statements « Null » + « StringNotEquals » couvrent ensemble le cas où
# l'en-tête est absent et le cas où il porte une autre valeur que aws:kms.
data "aws_iam_policy_document" "state_bucket" {
  # 1. Interdit explicitement tout trafic non chiffré (AWS managed policy
  #    `awss3bucketencryption` + HTTPS-only : ici en version restrictive).
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]

    resources = [
      aws_s3_bucket.state.arn,
      "${aws_s3_bucket.state.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  # 2. Interdit toute écriture sans chiffrement SSE-KMS.
  statement {
    sid    = "DenyUnencryptedUploads"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:PutObject"]

    resources = ["${aws_s3_bucket.state.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["aws:kms"]
    }
  }

  # 3. Interdit les écritures sans en-tête de chiffrement (header absent).
  statement {
    sid    = "DenyUploadsWithoutKmsHeader"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:PutObject"]

    resources = ["${aws_s3_bucket.state.arn}/*"]

    condition {
      test     = "Null"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["true"]
    }
  }

  # 4. Accès autorisé : compte racine + rôles explicitement listés.
  #    (Least privilege : pas de "*", pas d'accès anonyme.)
  statement {
    sid    = "AllowAccountAndNamedPrincipals"
    effect = "Allow"

    principals {
      type        = "AWS"
      identifiers = concat([local.account_root_arn], var.state_access_principals)
    }

    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
      "s3:ListBucket",
      "s3:GetBucketVersioning",
      "s3:GetBucketLocation",
      "s3:ListBucketVersions",
      "s3:GetLifecycleConfiguration",
    ]

    resources = [
      aws_s3_bucket.state.arn,
      "${aws_s3_bucket.state.arn}/*",
    ]
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id
  policy = data.aws_iam_policy_document.state_bucket.json

  # La policy impose le chiffrement : la config d'encryption doit exister
  # avant l'application de la policy.
  depends_on = [
    aws_s3_bucket_public_access_block.state,
    aws_s3_bucket_server_side_encryption_configuration.state,
    aws_s3_bucket_ownership_controls.state,
  ]
}
