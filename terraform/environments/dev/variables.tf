variable "aws_region" {
  type        = string
  default     = "eu-west-1"
  description = "Région AWS de déploiement"
}

variable "github_organization" {
  type        = string
  default     = "Thebti02Oumaima"
  description = "Organisation GitHub (contrainte du rôle OIDC CI/CD)"
}

variable "github_repository" {
  type        = string
  default     = "erp-security-dashboard"
  description = "Dépôt GitHub (contrainte du rôle OIDC CI/CD)"
}

variable "github_environment" {
  type        = string
  default     = "production"
  description = "Environnement GitHub EXIGÉ pour assumer le rôle OIDC. Doit correspondre au nom d'environnement utilisé dans le workflow de déploiement (cd.yml : environment: production). Le rôle n'est assumable que via une Protection Rule d'environnement — jamais via une branche ni une pull request (fork comprise)."

  validation {
    condition     = can(regex("^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$", var.github_environment))
    error_message = "github_environment doit être un nom d'environnement GitHub valide (sans joker)."
  }
}

variable "github_workflow_ref" {
  type = string
  # Par défaut : le workflow de déploiement RÉEL (cd.yml sur main).
  # Les valeurs par défaut de github_organization/github_repository
  # (Thebti02Oumaima/erp-security-dashboard) sont intégrées ici : si l'un de
  # ces deux variables change, ce doit être mis à jour en conséquence
  # (sinon le rôle OIDC refusera l'assomption — comportement fail-closed).
  default     = "Thebti02Oumaima/erp-security-dashboard/.github/workflows/cd.yml@refs/heads/main"
  description = "job_workflow_ref exact exigé pour le rôle OIDC : le rôle n'est assumable QUE par le workflow de déploiement cd.yml sur main. null = non contrôlé (déconseillé en prod). Aucun joker autorisé."

  validation {
    condition     = var.github_workflow_ref == null || !can(regex("[*]", var.github_workflow_ref))
    error_message = "github_workflow_ref ne doit contenir aucun joker (*)."
  }
}

variable "notification_emails" {
  type        = list(string)
  default     = []
  description = "E-mails recevant les alertes de sécurité (abonnement à confirmer)"
}

variable "certificate_arn" {
  type        = string
  default     = null
  description = "ARN ACM pour HTTPS (null = HTTP, acceptable en dev)"
}

variable "public_url" {
  type        = string
  default     = "http://localhost:3000"
  description = "URL publique de l'application (NEXTAUTH_URL)"
}

variable "enable_waf" {
  type        = bool
  default     = true
  description = "Activer AWS WAF sur l'ALB (≈ 6 $/mois)"
}

variable "enable_n8n" {
  type        = bool
  default     = false
  description = "Déployer n8n (ALB interne)"
}

variable "enable_log_generator" {
  type        = bool
  default     = true
  description = "Déployer le générateur de logs simulés"
}

variable "db_instance_class" {
  type        = string
  default     = "db.t4g.micro"
  description = "Classe d'instance RDS"
}

variable "app_desired_count" {
  type        = number
  default     = 1
  description = "Nombre de tâches applicatives"
}

variable "admin_cidrs" {
  type        = list(string)
  description = "CIDRs EXPLICITEMENT APPROUVÉS pour atteindre l'ALB (ex. : [\"203.0.113.10/32\"]). Aucun défaut : 0.0.0.0/0 et ::/0 sont refusés par validation. À renseigner dans terraform.tfvars."

  validation {
    condition     = length(var.admin_cidrs) > 0
    error_message = "admin_cidrs est obligatoire et doit contenir au moins un CIDR approuvé."
  }

  validation {
    condition = alltrue([
      for c in var.admin_cidrs :
      can(cidrhost(c, 0)) && c != "0.0.0.0/0" && c != "::/0"
    ])
    error_message = "admin_cidrs doit contenir des CIDR IPv4/IPv6 valides et ne doit JAMAIS contenir 0.0.0.0/0 ni ::/0. Renseigner uniquement des plages IP explicitement approuvées dans terraform.tfvars."
  }
}

variable "image_tag" {
  type        = string
  description = "Tag d'image ECR IMMUABLE de forme sha-<commit SHA1> (ex. : sha-1a2b3c4d...). Doit correspondre exactement au tag poussé par GitHub Actions. Aucun défaut."

  validation {
    condition     = can(regex("^sha-[0-9a-f]{40}$", var.image_tag))
    error_message = "image_tag doit être de forme sha-<40 hex> (le SHA1 complet du commit Git) — les tags mouvants comme \"latest\" sont interdits."
  }
}

variable "domain_name" {
  type        = string
  default     = null
  description = "Nom de domaine public de l'application (ex. : erp.example.com). null = pas de certificat ACM créé."
}

variable "route53_zone_id" {
  type        = string
  default     = null
  description = "ID de la hosted zone Route 53 pour la validation DNS du certificat. Requis si domain_name est renseigné."
}

variable "require_https" {
  type        = bool
  default     = false
  description = "true = le module ECS exige un certificate_arn (HTTPS obligatoire, apply en échec sinon). true obligatoire en production. La présence du certificat est vérifiée par une précondition sur le listener HTTP de modules/ecs."
}
