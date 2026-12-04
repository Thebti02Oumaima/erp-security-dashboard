provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "erp-security-dashboard"
      Environment = "dev"
      ManagedBy   = "terraform"
      Repository  = var.github_repository
    }
  }
}
