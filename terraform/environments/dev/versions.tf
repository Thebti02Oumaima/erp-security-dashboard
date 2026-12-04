# ─────────────────────────────────────────────────────────────────────────────
# Environnement DEVELOPPEMENT
# Coût maîtrisé : 1 NAT Gateway, RDS single-AZ petit, 1 tâche, pas de n8n
# ─────────────────────────────────────────────────────────────────────────────

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # Configuration partielle : les valeurs réelles sont fournies via
  #   terraform init -backend-config=backend.hcl
  # (backend.hcl est gitignoré — ne contient aucun secret, seulement le
  #  nom du bucket/state, mais évite tout compte/region en dur)
  backend "s3" {}
}
