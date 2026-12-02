# terraform/bootstrap — Backend d'état Terraform

Ce répertoire crée **les ressources du backend distant** utilisées ensuite par
tous les environnements (`environments/dev`, `environments/prod`) :

| Ressource | Rôle |
|---|---|
| S3 bucket | Stockage de `terraform.tfstate` (versionné, chiffré KMS, accès public bloqué) |
| KMS key + `alias/terraform-state` | Chiffrement au repos de l'état (rotation annuelle) |
| DynamoDB `terraform-locks` | Verrouillage d'état (anti-collision entre opérateurs) |
| IAM `terraform-state-access` | Politique least-privilege d'accès à l'état |

**État local au départ** : le bootstrap utilise le backend `local`
(`terraform/bootstrap/terraform.tfstate`). Il n'a besoin d'aucune ressource
AWS préexistante — pas de cercle vicieux.

> ⚠️ **Le fichier `terraform.tfstate` du bootstrap contient les noms/ARN des
> ressources (aucun secret).** Il est ignoré par git (règle `*.tfstate`) mais
> doit être conservé et sauvegardé : sans lui, il faudra `terraform import`
> manuel pour retrouver le backend.

---

## Prérequis

- Terraform `>= 1.6.0`
- Des credentials AWS avec les permissions de création (voir « IAM requis »)
- Aucun secret dans le code : les credentials viennent de l'environnement
  (`AWS_PROFILE` / SSO / rôle), **jamais** de variables Terraform

---

## Procédure de déploiement (exacte)

```bash
# 1. Se placer dans le répertoire du bootstrap
cd terraform/bootstrap

# 2. Initialiser (backend LOCAL — ne touche à aucun service AWS)
terraform init

# 3. Vérifier le plan — RAS = 4 groupes de ressources à créer
terraform plan -out=tfplan
#   → aws_kms_key.state, aws_kms_alias.state
#   → aws_s3_bucket.state (+ versioning, encryption, BPA, policy, lifecycle…)
#   → aws_dynamodb_table.locks
#   → aws_iam_policy.state_access

# 4. Appliquer (nécessite votre APPROBATION EXPLICITE)
terraform apply tfplan

# 5. Récupérer les valeurs réelles du backend
terraform output backend_hcl_snippet
```

### Étape 6 — Configurer le backend des environnements

```bash
cd ../environments/dev
cp backend.hcl.example backend.hcl
# → coller la sortie de `terraform output backend_hcl_snippet`
# → adapter la ligne key : erp-security-dashboard/dev/terraform.tfstate
```

`backend.hcl` est ignoré par git.

---

## IAM requis pour appliquer le bootstrap

À attacher au rôle/opérateur qui exécute `terraform apply` :

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "BootstrapInfrastructure",
      "Effect": "Allow",
      "Action": [
        "s3:CreateBucket", "s3:GetBucketAcl", "s3:GetBucketLocation",
        "s3:PutBucketVersioning", "s3:PutBucketPublicAccessBlock",
        "s3:PutBucketOwnershipControls", "s3:PutBucketPolicy",
        "s3:PutLifecycleConfiguration", "s3:GetBucketPolicy",
        "s3:GetLifecycleConfiguration", "s3:TagResource",
        "kms:CreateKey", "kms:CreateAlias", "kms:DescribeKey",
        "kms:GetKeyPolicy", "kms:PutKeyPolicy", "kms:EnableKeyRotation",
        "kms:ListResourceTags", "kms:ScheduleKeyDeletion",
        "dynamodb:CreateTable", "dynamodb:DescribeTable",
        "dynamodb:UpdateTimeToLive", "dynamodb:TagResource",
        "iam:CreatePolicy", "iam:GetPolicy", "iam:DeletePolicy",
        "iam:TagPolicy", "iam:CreateServiceLinkedRole"
      ],
      "Resource": "*"
    }
  ]
}
```

> Ce rôle est **temporaire et distinct** du rôle CI/CD OIDC créé par le module
> `modules/iam` (qui ne peut que pousser vers ECR et déployer sur ECS).

---

## Vérifications de sécurité appliquées

- [x] Chiffrement SSE-KMS avec clé gérée par le client + rotation annuelle
- [x] `BucketOwnerEnforced` : ACL complètement désactivées
- [x] Block Public Access : les 4 flags à `true`
- [x] Bucket policy : refuse le trafic non-TLS (`aws:SecureTransport=false`)
- [x] Bucket policy : refuse toute écriture sans `sse=aws:kms`
- [x] Versioning activé (rollback d'état) + purge des versions > 90 j
- [x] DynamoDB : chiffrement au repos + PITR + `PAY_PER_REQUEST`
- [x] Politique IAM sans aucun `*` sur les ressources
- [x] Aucun secret, aucun compte, aucun credential dans le code

---

## Coût estimé

| Ressource | Coût mensuel |
|---|---|
| S3 state (quelques Ko) | < 0,01 $ |
| DynamoDB `terraform-locks` (PAY_PER_REQUEST) | ≈ 0 $ |
| KMS 1 clé + appels | ≈ 1 $ |
| **Total** | **≈ 1 $ / mois** |

---

## Destruction

```bash
cd terraform/bootstrap
terraform destroy
```

> ⚠️ Détruire le bootstrap rend inaccessible l'état de tous les environnements
> qui l'utilisent. À ne faire qu'en fin de vie du projet, après export manuel
> de l'état.
