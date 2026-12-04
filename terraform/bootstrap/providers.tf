provider "aws" {
  region = var.aws_region

  # Tags communs appliqués à toutes les ressources du bootstrap.
  default_tags {
    tags = var.tags
  }
}
