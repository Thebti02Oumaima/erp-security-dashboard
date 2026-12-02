# ─────────────────────────────────────────────────────────────────────────────
# terraform/bootstrap — configuration de base (backend d'état distant)
#
# CE RÉPERTOIRE UTILISE UN ÉTAT LOCAL (backend "local") PAR DÉFAUT :
# il ne dépend d'aucune ressource AWS pour stocker son propre état — pas de
# cercle vicieux. Il s'applique UNE FOIS à la main pour créer les ressources
# qui serviront ensuite de backend aux environnements (dev, prod) :
#
#   S3 state bucket (versionné, chiffré KMS, Block Public Access)
#   KMS key + alias "terraform-state"
#   DynamoDB table "terraform-locks" (verrouillage d'état)
#   Politique IAM least-privilege d'accès à l'état
#
# Procédure détaillée : voir README.md dans ce répertoire.
# ─────────────────────────────────────────────────────────────────────────────

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }

  # Backend LOCAL explicite : terraform/bootstrap/terraform.tfstate
  # (ignoré par git via la règle *.tfstate du .gitignore racine).
  backend "local" {}
}
