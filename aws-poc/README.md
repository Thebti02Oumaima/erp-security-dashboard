# Sécu-ERP — PoC sécurité AWS (us-east-1) · Runbook de déploiement

> Région **unique : `us-east-1`**. Environnement : AWS Academy Learner Lab.
> Budget : 50 $ max — cible ≤ 25 $ (estimation PoC ≈ 6 $).
> La stack locale (`docker-compose.yml`, `Caddyfile`, volumes) n'est **pas** modifiée :
> tout ce qui concerne AWS est dans ce dossier `aws-poc/`.

## 0. Résultats des vérifications Learner Lab (Step 0, lecture seule)

| Service | Statut | Utilisation |
|---|---|---|
| EC2, Security Groups, IMDSv2 | ✅ autorisé | **Déployé** (pas d'Elastic IP : l'ALB cible l'instance par son ID) |
| IAM `CreateRole` | ❌ refusé (`PassRole` limité à `LabRole`) | `LabInstanceProfile` + contrôles compensatoires ; rôle cible en JSON |
| SSM Session Manager (`AmazonSSMManagedInstanceCore` sur LabRole) | ✅ | **Déployé** — aucun port SSH |
| S3, KMS (CMK + rotation), CloudTrail, CloudWatch, SNS, EventBridge | ✅ | **Déployé** |
| WAF (regional), ALB, ACM (import) | ✅ | **Déployé** (WAF attaché à l'ALB) |
| GuardDuty | ✅ | **Déployé** (essai gratuit 30 j) |
| Secrets Manager | ✅ | **Déployé** (1 secret) |
| CloudFront | ❌ `AccessDenied` | Architecture **cible** |
| IAM Access Analyzer | ❌ `AccessDenied` | Remplacé par `iam simulate-custom-policy` |
| Security Hub, Config, AWS Backup | ✅ non activés | Architecture **cible** (option bonus) |
| RDS Multi-AZ, NAT Gateway, sous-réseaux privés | coût | Architecture **cible** |

## Architecture PoC déployée

```mermaid
flowchart LR
  U[Utilisateurs<br/>navigateur] -- HTTPS 443 --> ALB
  subgraph AWS[us-east-1]
    WAF[AWS WAF<br/>règles managées + rate-limit] -.filtre.- ALB
    subgraph VPC[VPC par défaut 172.31.0.0/16]
      ALB[ALB internet-facing<br/>SG alb: 443/80 depuis l'IP publique actuelle de l'admin /32<br/>TLS : cert ACM importé (CA privée mkcert)]
      subgraph SG[SG app: 80 depuis SG alb uniquement · 0 SSH]
        EC2[EC2 t3.medium AL2023<br/>IMDSv2 · EBS gp3 chiffré CMK]
        EC2 --- C1[caddy :80] --> C2[web Next.js] --> C3[(PostgreSQL 16)]
        C4[log-generator] --> C3
        C2 --> C5[mailpit OTP<br/>127.0.0.1 only]
        C2 -. OTP admin uniquement .-> GM[relais SMTP Gmail<br/>STARTTLS, TLS 1.2+]
      end
      ALB -- HTTP 80 --> C1
    end
    S3B[(S3 backups<br/>BPA · versioning · SSE-KMS · TLS-only)]
    SM[Secrets Manager<br/>erp-poc/app]
    KMS[KMS CMK alias/erp-poc<br/>rotation annuelle]
    CT[CloudTrail multi-région<br/>validation intégrité]
    CW[CloudWatch Logs · Dashboard · Alarmes]
    EB[EventBridge<br/>règles sécurité]
    SNS[SNS erp-poc-security-alerts]
    GD[GuardDuty]
  end
  EC2 -. pg_dump HTTPS .-> S3B
  EC2 -. GetSecretValue .-> SM
  EC2 -. awslogs .-> CW
  CT -.-> S3T[(S3 cloudtrail)] & CW
  CW -. alarme .-> SNS
  EB -. événement .-> SNS
  GD -. finding .-> EB
  SNS -. e-mail .-> ADM[Administrateur]
  ADM -. SSM Session Manager<br/>IAM + journalisé .-> EC2
  N8N[n8n<br/>hors AWS, poste local] -. option : webhook HTTPS authentifié .-> ALB
```

## Étapes (une à la fois, validation à chaque étape)

Convention : `R=us-east-1`, `ACC=$(aws sts get-caller-identity --query Account --output text)`.

| # | Étape | Service | Coût | Phase |
|---|---|---|---|---|
| 1 | Garde-fous compte : EBS chiffré par défaut, S3 Block Public Access compte, budget 25 $ | EC2, S3 Control, Budgets | 0 $ | 5, 7 |
| 2 | CMK `alias/erp-poc` (politique `policies/kms-key-policy.json`, rotation) | KMS | ≈ 0,10 $ | 5 |
| 3 | Buckets `erp-poc-backups-ACC`, `erp-poc-cloudtrail-ACC`, `erp-poc-ir-demo-ACC` (BPA, versioning, SSE-KMS + Bucket Key, politique TLS-only, lifecycle 30 j) | S3 | < 0,05 $ | 5 |
| 4 | Trail `erp-poc-trail` multi-région, validation d'intégrité, SSE-KMS, → CloudWatch Logs `/erp-poc/cloudtrail` (rôle LabRole) + data events S3 sur les buckets backups et ir-demo | CloudTrail | ≈ 0,10 $ | 6 |
| 5 | Topic SNS `erp-poc-security-alerts` + abonnement e-mail (à confirmer) | SNS | 0 $ | 6 |
| 6 | Règle EventBridge `erp-poc-security-changes` (`policies/eventbridge-security-pattern.json`) + règle GuardDuty findings → SNS | EventBridge | 0 $ | 6, 7 |
| 7 | GuardDuty (détecteur) | GuardDuty | 0 $ (essai) | 6 |
| 8 | Secret `erp-poc/app` (mots de passe générés, jamais affichés) chiffré CMK | Secrets Manager | ≈ 0,05 $ | 4, 5 |
| 9 | SG `erp-poc-alb` (443 et 80 ← IP admin /32) et `erp-poc-app` (80 ← SG alb ; **aucun** SSH) | EC2/VPC | 0 $ | 3, 4 |
| 10 | EC2 t3.medium AL2023, LabInstanceProfile, IMDSv2 obligatoire, EBS gp3 20 Go chiffré CMK, user-data `scripts/bootstrap-ec2.sh` | EC2 | ≈ 2,20 $ | 3 |
| 11 | Déploiement : archive du dépôt → S3 → EC2 (SSM Run Command), `.env` depuis Secrets Manager, `docker compose -f docker-compose.aws.yml up -d --build`, migration + seed | SSM, S3 | 0 $ | 3 |
| 12 | ALB + certificat auto-signé importé dans ACM, listener 443 (TLS 1.2+), 80 → 443, target group `/api/health` (certificat remplacé le 18/12 par un certificat mkcert, voir « Configuration actuelle ») | ELB, ACM | ≈ 1,80 $ | 3 |
| 13 | Web ACL WAF (Common, KnownBadInputs, SQLi, IpReputation + rate-based 100/5 min/IP), logs `aws-waf-logs-erp-poc` | WAF | ≈ 0,80 $ | 3, 6 |
| 14 | Sauvegarde : timer systemd 6 h → S3 ; **test de restauration** `scripts/restore-test.sh` | S3, EC2 | 0 $ | 5 |
| 15 | CloudWatch : metric filters (CloudTrail + application), alarmes (CPU, StatusCheck, ALB 5xx, UnHealthyHost, WAF Blocked, changements S3/CloudTrail), dashboard `erp-poc-security` | CloudWatch | ≈ 0,60 $ | 6 |
| 16 | Démonstrations : attaque SQLi/XSS bloquée par WAF ; GuardDuty sample findings ; connexion MFA | WAF, GuardDuty | 0 $ | 4, 6 |
| 17 | **Exercice IR** : exposition publique accidentelle du bucket `ir-demo` (voir `docs/PHASES.md` §7) | S3, CloudTrail, EventBridge, SNS | 0 $ | 7 |
| 18 | Arrêt : `stop-instances` hors démo ; après notation : suppression ALB, WAF, EC2 (sur accord) | — | — | — |

### Accès administrateur (Zero Trust, aucun port ouvert)
- Console : **EC2 → Instances → erp-poc-app → Connect → Session Manager → Connect**.
- Lire le dernier code OTP (Mailpit, jamais exposé) depuis la session SSM :
  ```bash
  curl -s http://127.0.0.1:8025/api/v1/messages | jq -r '.messages[0].Snippet'
  ```
- Mot de passe admin de démo : **Secrets Manager → erp-poc/app → Retrieve secret value** (clé `ADMIN_PASSWORD`).
  Il n'est jamais affiché dans le terminal ni dans ce dépôt.

### Coûts us-east-1 (on-demand, références officielles)

| Poste | Prix unitaire | PoC ≈ 3 jours | 1 mois 24/7 | Référence |
|---|---|---|---|---|
| EC2 t3.medium | 0,0416 $/h | 1,70 $ | 30,4 $ | aws.amazon.com/ec2/pricing/on-demand |
| EBS gp3 20 Go | 0,08 $/Go-mois | 0,16 $ | 1,60 $ | aws.amazon.com/ebs/pricing |
| IPv4 publiques (EC2 + 2 de l'ALB) | 0,005 $/h/IP | 0,36 $ | 11 $ | aws.amazon.com/vpc/pricing |
| ALB | 0,0225 $/h + 0,008 $/LCU-h | 1,80 $ | 17 $ | aws.amazon.com/elasticloadbalancing/pricing |
| WAF | 5 $/ACL-mois + 1 $/règle-mois + 0,60 $/M req | 0,80 $ | 10 $ | aws.amazon.com/waf/pricing |
| KMS CMK | 1 $/clé-mois + 0,03 $/10k req | 0,10 $ | 1 $ | aws.amazon.com/kms/pricing |
| Secrets Manager | 0,40 $/secret-mois | 0,05 $ | 0,40 $ | aws.amazon.com/secrets-manager/pricing |
| CloudTrail | 1re copie mgmt gratuite ; data events 0,10 $/100k | 0,10 $ | 1 $ | aws.amazon.com/cloudtrail/pricing |
| CloudWatch | Logs 0,50 $/Go ; alarme 0,10 $/mois ; dashboard 3 $/mois | 0,60 $ | 6 $ | aws.amazon.com/cloudwatch/pricing |
| S3 | 0,023 $/Go-mois | < 0,05 $ | < 0,5 $ | aws.amazon.com/s3/pricing |
| GuardDuty | essai 30 j | 0 $ | ≈ 4 $ | aws.amazon.com/guardduty/pricing |
| SNS / EventBridge | e-mail : 1 000 gratuits ; événements AWS gratuits | 0 $ | 0 $ | aws.amazon.com/sns/pricing |
| **Total** | | **≈ 6 $** | **≈ 83 $** ⚠️ | Vérifier sur calculator.aws |

⚠️ Le coût mensuel 24/7 dépasse le crédit : **arrêter l'EC2 hors démonstration** et
supprimer ALB + WAF après la notation (sur accord explicite).

## Configuration actuelle déployée (18/12/2026)

Cette section décrit l'état **en vigueur**. Les sections « Inventaire déployé » et « Rapport de vérification » ci-dessous sont des **instantanés historiques du 15/12/2026**, conservés comme preuves de phase.

| Élément | Configuration actuelle | Vérification |
|---|---|---|
| Listener 443 | TLS `ELBSecurityPolicy-TLS13-1-2-2021-06`, certificat ACM **importé, émis par une CA privée mkcert** (RSA-2048, SAN = nom DNS exact de l'ALB, valide jusqu'au 18/03/2029) | statut ACM ISSUED ; chaîne vérifiée avec `openssl verify -verify_hostname` |
| Confiance du certificat | Reconnu **uniquement sur le poste Windows de l'administrateur**, où la racine mkcert est installée. Tout autre appareil (correcteur, autre utilisateur) affiche un avertissement : **ce n'est pas un certificat publiquement reconnu** | test navigateur : cadenas sans avertissement sur le poste admin |
| Ancien certificat | Certificat auto-signé « ERP-Corp PoC » conservé dans ACM, non utilisé, pour retour arrière (expire le 14/01/2027) | — |
| Listener 80 | Redirection **HTTP 301** vers `HTTPS:443`, en conservant `#{host}`, `/#{path}` et `#{query}` | **testé avec succès le 18/12/2026** depuis le poste admin (voir `docs/evidence-alb-waf-tests.txt`) |
| SG `erp-poc-alb` (entrée) | TCP 80 et TCP 443 **uniquement depuis l'IP publique actuelle de l'administrateur (/32)** ; aucune règle `0.0.0.0/0` ni `::/0` | règles relues par l'API |
| SG `erp-poc-alb` (sortie) | TCP 80 uniquement vers le SG `erp-poc-app` | inchangé |
| OTP par e-mail | Compte admin : relais SMTP Gmail authentifié (STARTTLS, TLS ≥ 1.2, certificat vérifié), destination masquée à l'écran ; analyste et autres comptes : Mailpit local (127.0.0.1) | identifiants du relais dans le secret séparé `erp-poc/smtp` (CMK), jamais affichés |

**Limites assumées.**
- Un certificat **publiquement reconnu** est impossible ici : ACM et Let's Encrypt exigent la propriété du domaine (impossible pour `*.elb.amazonaws.com`), CloudFront est refusé par Learner Lab, et aucun domaine n'a été acheté. Cible : un domaine propre et un certificat ACM public.
- Ne jamais diffuser la clé privée de la CA mkcert (`rootCA-key.pem`) : elle permettrait de forger un certificat accepté par le poste admin pour n'importe quel site.
- HSTS (`max-age=63072000`) : revenir à un certificat non reconnu bloquerait l'accès dans le navigateur de l'admin (purge via `edge://net-internals/#hsts`).
- L'IP publique de l'admin est attribuée dynamiquement : quand elle change, il faut modifier les deux règles d'entrée existantes (`modify-security-group-rules`, même `/32`), jamais ouvrir à `0.0.0.0/0`.

## Inventaire déployé (15/12/2026, compte Learner Lab, us-east-1)

| Étape | Ressource | Identifiant | Vérification |
|---|---|---|---|
| 1 | Chiffrement EBS par défaut | compte | `get-ebs-encryption-by-default` = True |
| 1 | S3 Block Public Access compte | 4 × true | `s3control get-public-access-block` |
| 1 | Budget | `erp-poc-25usd` (25 $/mois) | e-mail d'alerte à ajouter |
| 2 | CMK KMS | `alias/erp-poc` (`6fa9cbaf-…`) | rotation = True (365 j) |
| 3 | Buckets S3 | `erp-poc-backups-<ACCOUNT_ID>`, `erp-poc-cloudtrail-<ACCOUNT_ID>`, `erp-poc-ir-demo-<ACCOUNT_ID>` | versioning Enabled, SSE-KMS + Bucket Key, IsPublic False, TLS-only |
| 4 | CloudTrail | `erp-poc-trail` multi-région, validation d'intégrité, SSE-KMS, data events S3 | IsLogging True ; livraison S3 + CloudWatch OK |
| 4 | Groupes de logs (CMK, 30 j) | `/erp-poc/cloudtrail`, `/erp-poc/app`, `aws-waf-logs-erp-poc` | flux présents |
| 5 | SNS | `erp-poc-security-alerts` (politique : events + cloudwatch, TLS) | abonnement e-mail à ajouter |
| 6 | EventBridge | `erp-poc-security-changes`, `erp-poc-guardduty-findings` → SNS | FailedEntryCount 0 |
| 7 | GuardDuty | détecteur `a60d172f…` | actif, 15 min |
| 8 | Secrets Manager | `erp-poc/app` (CMK) | valeurs jamais affichées |
| 9 | Security Groups | `erp-poc-alb` (sg-09dc…), `erp-poc-app` (sg-08aa… : 80 ← SG alb, **0 SSH**) | |
| 10 | EC2 | `erp-poc-app` <INSTANCE_ID>, t3.medium, IMDSv2 required, EBS 20 Go gp3 CMK, LabInstanceProfile | SSM Online |
| 11 | Application | 6 conteneurs (caddy, web, postgres, log-generator, mailpit, migrate) ; seed : 2 comptes, 247 journaux, 25 alertes | `/api/health` 200, cible ALB healthy |
| 12 | ALB | `erp-poc-alb-893092911.us-east-1.elb.amazonaws.com` ; 443 TLS13-1-2-2021-06 (cert auto-signé ACM, remplacé le 18/12 par un cert mkcert) ; 80 → 301 HTTPS ; drop invalid headers ; desync strictest | |
| 13 | WAF | `erp-poc-waf` : RateLimitPerIp (300/5 min), IpReputation, Common, KnownBadInputs, SQLi ; logs CloudWatch | associé à l'ALB |
| 14 | Sauvegarde | timer `erp-backup.timer` (toutes les 6 h) ; 1re sauvegarde `postgres/20261215T152135Z.sql.gz` (aws:kms, Bucket Key) | **restauration testée : comptages identiques, RTO 3 s** |
| 15 | CloudWatch | 13 alarmes `erp-poc-*` → SNS ; dashboard `erp-poc-security` ; 8 metric filters | |

### Preuves déjà obtenues
- **Contrôle préventif 1 (TLS-only)** : requête S3 en HTTP refusée, `explicit deny in a resource-based policy`.
- **Contrôle préventif 2 (BPA)** : `PutBucketPolicy` publique refusée, `public policies are prevented by the BlockPublicPolicy setting`.
- **Moindre privilège** : `docs/evidence-iam-simulation.txt` (simulation de la politique cible : 2 autorisées, 6 refusées).
- **Continuité** : restauration vérifiée par empreinte SHA-256 et comptages identiques.

## Rapport de vérification (15/12/2026, lecture seule)

Tout a été contrôlé par l'API AWS, et les fichiers par `bash -n`, `shellcheck 0.11` (0 remarque), `json.tool` et le parseur YAML.

| Contrôle | Résultat |
|---|---|
| Secrets dans `aws-poc/` (clés AWS, clés privées, mots de passe, `.env`) | **aucun** ; le certificat ALB versionné (`docs/alb-selfsigned.crt`, ancien certificat auto-signé) est **public** (clé privée détruite après l'import ACM) |
| Secrets dans les logs CloudWatch `/erp-poc/app` (`DATABASE_URL`, `NEXTAUTH_SECRET`, `postgresql://`, `passwordHash`) | **0 occurrence** |
| Compte : EBS chiffré par défaut, S3 BPA (4/4), budget 25 $ | ✅ |
| KMS `alias/erp-poc` : Enabled, rotation 365 j | ✅ |
| 3 buckets : BPA, versioning, SSE-KMS + Bucket Key, non publics | ✅ |
| CloudTrail : logging, multi-région, validation d'intégrité, KMS, 0 erreur de livraison | ✅ |
| Log groups `/erp-poc/app`, `/erp-poc/cloudtrail`, `aws-waf-logs-erp-poc` : 30 j, KMS | ✅ (chiffrement KMS du groupe WAF **ajouté pendant la vérification** ; livraison à reconfirmer au prochain test WAF) |
| EventBridge (2 règles ENABLED), GuardDuty ENABLED, dashboard, 13 alarmes | ✅ |
| EC2 : running, IMDSv2 required, hop limit 1, LabInstanceProfile ; EBS chiffré par la CMK | ✅ |
| SG app : **un seul** flux entrant, TCP 80 depuis le SG de l'ALB ; aucun SSH | ✅ |
| SG alb : sortie limitée au port 80 vers le SG app ; **entrée vide** (règle temporaire de test retirée) | ✅, à ouvrir à l'IP admin pour la démo (fait depuis : 80 et 443 depuis l'IP admin /32, voir « Configuration actuelle ») |
| ALB : 443 TLS13-1-2-2021-06 ; 80 → redirect ; drop_invalid_header_fields ; desync strictest ; cible healthy | ✅ |
| WAF : associé, 5 règles, journalisé ; logs BLOCK présents (SQLi, XSS, Log4Shell) | ✅ |
| Sauvegarde et restauration testées | ✅ |
| Abonnement e-mail SNS | ⏳ 0 abonné (adresse à fournir) |

### Constats
1. **Alarme `erp-poc-unauthorized_api_calls` en ALARM : vrai positif technique, faux positif métier.**
   Sur environ 75 AccessDenied, 2 viennent de nos tests (le `PutBucketPolicy` public bloqué par BPA et le `GetObject` en HTTP refusé). Les autres viennent de la console AWS, qui appelle en arrière-plan des services interdits dans Learner Lab (resource-explorer, notifications, uxc, application-signals…).
   *Leçon pour le rapport :* une règle de détection doit être ajustée à son environnement. Piste : exclure `$.sessionCredentialFromConsole = "true"` pour les services d'interface, ou relever le seuil.
2. **Security Groups hors projet avec SSH** : `facturacloud-sg-api` (22 depuis une seule IP /32) et `facturacloud-sg-db`, dans le VPC `10.0.0.0/16`. Ils ne sont attachés à aucune interface et appartiennent à un autre projet. **Non modifiés.**
3. Le bucket `backups` contient aussi `deploy/app.tar.gz`, l'archive de déploiement (code public, sans secret), purgée par le cycle de vie à 30 j. Cible : un bucket d'artefacts séparé.
4. Écarts PoC / cible assumés : pas de rotation automatique du secret, pas de logs d'accès ALB, TLS non chiffré entre l'ALB et l'instance (HTTP dans le VPC), certificat non reconnu publiquement (auto-signé au 15/12, CA privée mkcert depuis le 18/12).
