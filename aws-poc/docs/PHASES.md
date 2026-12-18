# Sécu-ERP sur AWS : dossier technique (phases 1 à 7)

> Projet ING5-SSIR : « Concevoir et sécuriser une infrastructure AWS pour une PME ».
> Région : **us-east-1**. Environnement : AWS Academy Learner Lab. Budget PoC : environ 6 $ (plafond fixé à 25 $).
> Légende : ✅ = **déployé dans le PoC** · 🎯 = **architecture cible** (documentée, non déployée).

---

## Phase 1 : scénario PME et cartographie des actifs

### 1.1 L'entreprise
**ERP-Corp SARL** est une PME tunisienne de distribution (environ 80 employés, siège à Tunis, 2 dépôts). Elle exploite **Sécu-ERP**, un ERP doté d'un tableau de bord de sécurité qui centralise les journaux d'accès (connexions, VPN, fichiers, ERP), détecte les anomalies et gère les alertes.

**Besoins métier.** La direction veut :
- héberger l'application dans le cloud sans recruter d'équipe d'exploitation ;
- protéger les données clients, RH et facturation (loi organique 2004-63, et RGPD pour les clients européens) ;
- assurer une disponibilité en heures ouvrées (8 h–18 h) avec une perte de données maximale de 6 h ;
- tracer toute action d'administration ;
- tenir un budget cloud plafonné.

### 1.2 Utilisateurs et rôles

| Rôle | Personnes | Accès |
|---|---|---|
| ADMIN (RSSI / DSI) | 1–2 | Application complète, gestion des utilisateurs et des paramètres |
| ANALYSTE (SOC / IT) | 3–5 | Journaux, alertes, analyse IA (lecture et qualification) |
| Comptes de service | svc-billing, svc-hr | Production d'événements uniquement |
| Administrateur cloud | 1 | Console et CLI AWS (rôle temporaire, MFA dans la cible) |
| Auditeur | externe | Lecture seule de CloudTrail et des preuves (cible) |
| n8n (automatisation) | système | Webhooks authentifiés par secret partagé, **hors AWS** |

### 1.3 Inventaire des actifs

| ID | Actif | Type | Emplacement | Propriétaire | Classification | C/I/D |
|---|---|---|---|---|---|---|
| A1 | Base PostgreSQL `erp_security` (utilisateurs, journaux, alertes) | Données | EC2 (volume Docker sur EBS chiffré) | DSI | **Confidentiel** | 3/3/2 |
| A2 | Hachés bcrypt des mots de passe, codes OTP hachés | Données d'authentification | A1 | RSSI | **Secret** | 3/3/2 |
| A3 | Secrets applicatifs (NEXTAUTH_SECRET, LOG_INTEGRITY_SECRET, mot de passe DB) | Secrets | Secrets Manager (CMK) | RSSI | **Secret** | 3/3/2 |
| A4 | Sauvegardes `pg_dump` | Données | S3 `erp-poc-backups` | DSI | **Confidentiel** | 3/3/3 |
| A5 | Application Next.js et images Docker | Logiciel | EC2, GHCR | Dev | Interne | 1/3/2 |
| A6 | Journaux CloudTrail | Preuves | S3 + CloudWatch | RSSI | **Confidentiel** (valeur probante) | 2/3/2 |
| A7 | Clé KMS `alias/erp-poc` | Cryptographie | KMS | RSSI | **Secret** | 3/3/3 |
| A8 | Instance EC2 `erp-poc-app` | Infrastructure | us-east-1 | DSI | Interne | 2/3/3 |
| A9 | Compte AWS (rôle voclabs) | Identité | AWS | DSI | Critique | 3/3/3 |
| A10 | Workflows n8n | Automatisation | Poste local | DSI | Interne | 2/2/1 |

### 1.4 Classification des données
| Niveau | Exemples | Règles |
|---|---|---|
| **Public** | Page de connexion | Aucune |
| **Interne** | Code source, tableaux de bord agrégés | Accès authentifié |
| **Confidentiel** | Journaux nominatifs (IP, utilisateur), sauvegardes, CloudTrail | Chiffrement au repos (CMK) et en transit (TLS 1.2+), accès selon le rôle (RBAC), conservation 30 j |
| **Secret** | Secrets, hachés, clé KMS | Secrets Manager ou KMS, jamais dans Git ni dans les logs (masquage dans `lib/logger.ts`), accès nominatif et journalisé |

### 1.5 Diagramme de flux de données (DFD)
```mermaid
flowchart LR
  User((Employé)) -->|1. HTTPS identifiants + OTP| ALB[ALB + WAF]
  ALB -->|2. HTTP, VPC, SG→SG| App[Next.js API]
  App -->|3. SQL réseau Docker interne| DB[(PostgreSQL)]
  App -->|4. SMTP interne| Mail[Mailpit OTP]
  Gen[log-generator] -->|5. INSERT| DB
  DB -->|6. pg_dump HTTPS SSE-KMS| S3[(S3 backups)]
  App -->|7. JSON signé HMAC| CWL[CloudWatch Logs]
  SM[Secrets Manager] -->|8. GetSecretValue au démarrage| App
  Admin((Admin)) -->|9. SSM Session Manager| EC2[EC2]
  N8N[n8n local] -.->|10. webhook x-webhook-secret, cible| ALB
  classDef trust fill:#fee,stroke:#c00
  class ALB trust
```
Frontières de confiance : Internet → ALB (WAF + TLS), ALB → instance (Security Group vers Security Group), instance → services AWS (IAM + TLS).

---

## Phase 2 : analyse de risques

Criticité = Probabilité × Impact (échelles de 1 à 5). Seuils : 1–6 faible, 8–12 moyen, ≥ 15 élevé.

| # | Menace | Vulnérabilité | Env. | P | I | C | Mesures | Résiduel |
|---|---|---|---|---|---|---|---|---|
| R1 | Exposition publique d'un bucket S3 (erreur humaine) | Politique ou ACL permissive | AWS | 3 | 5 | **15** | Block Public Access au niveau compte et bucket ✅, EventBridge → SNS ✅, CloudTrail ✅ | 1×5 = 5 |
| R2 | Vol d'identifiants AWS (phishing, clés dans Git) | Clés longue durée, absence de MFA | AWS | 3 | 5 | **15** | Identifiants temporaires STS ✅, aucune clé sur l'EC2 (profil d'instance) ✅, IAM Identity Center + MFA 🎯 | 2×5 = 10 |
| R3 | Injection SQL / XSS sur l'application | Entrées non filtrées | AWS | 3 | 4 | **12** | Prisma (requêtes paramétrées), Zod ✅, WAF SQLi/Common ✅, CSP 🎯 | 1×4 = 4 |
| R4 | Force brute / credential stuffing | Authentification exposée | AWS | 4 | 4 | **16** | Verrouillage de compte, OTP, rate-limit applicatif ✅, règle WAF rate-based ✅ | 2×3 = 6 |
| R5 | Accès SSH non autorisé à l'EC2 | Port 22 ouvert | AWS | 4 | 5 | **20** | **Aucun port SSH**, Session Manager ✅, IMDSv2 ✅ | 1×5 = 5 |
| R6 | Ransomware ou suppression de la base | Sauvegarde absente ou effaçable | AWS | 2 | 5 | **10** | pg_dump toutes les 6 h vers S3 versionné ✅, politique refusant la suppression ✅, Object Lock / AWS Backup 🎯 | 2×3 = 6 |
| R7 | Effacement des traces d'audit | Trail modifiable | AWS | 2 | 4 | **8** | Validation d'intégrité CloudTrail ✅, alerte sur StopLogging/DeleteTrail ✅, compte de journalisation séparé 🎯 | 1×4 = 4 |
| R8 | Fuite de secrets applicatifs | `.env` en clair, secrets dans les logs | Les deux | 3 | 4 | **12** | Secrets Manager + CMK ✅, `.env` en 600 généré au boot ✅, masquage dans le logger ✅ | 1×4 = 4 |
| R9 | Panne d'une zone de disponibilité ou de l'instance | Instance unique, base sur EC2 | AWS | 2 | 4 | **8** | Alarme StatusCheck ✅, RTO 1 h par redéploiement ✅, RDS Multi-AZ + ASG 🎯 | 2×3 = 6 |
| R10 | Compromission du poste local n8n / on-premises | Poste non durci, webhook partagé | On-prem | 3 | 3 | **9** | Secret webhook comparé en temps constant ✅, n8n derrière une auth basique ✅, allow-list IP + mTLS 🎯 | 2×3 = 6 |
| R11 | Dépassement de budget (déni de portefeuille) | Ressources oubliées | AWS | 3 | 3 | **9** | AWS Budget 25 $ ✅, arrêt de l'EC2 hors démo, aucune NAT ✅ | 1×3 = 3 |
| R12 | Perte ou suppression de la clé KMS | Destruction accidentelle | AWS | 1 | 5 | **5** | Délai de suppression de 30 j, alerte ScheduleKeyDeletion ✅ | 1×5 = 5 |

---

## Phase 3 : architecture AWS

Le diagramme PoC est dans [`../README.md`](../README.md). Architecture cible :

```mermaid
flowchart LR
  U[Utilisateurs] --> CF[CloudFront + WAF + ACM]
  subgraph VPC[VPC us-east-1 · 2 AZ]
    subgraph PUB[Sous-réseaux publics]
      ALB[ALB]
    end
    subgraph APP[Sous-réseaux privés app]
      ECS[ECS Fargate ou ASG EC2]
    end
    subgraph DATA[Sous-réseaux données]
      RDS[(RDS PostgreSQL Multi-AZ KMS)]
    end
    VPCE[VPC endpoints S3, Secrets, Logs, ECR]
  end
  CF --> ALB --> ECS --> RDS
  ECS --> VPCE
  SEC[GuardDuty · Security Hub · Config · CloudTrail Org · AWS Backup] -.-> VPC
```
L'architecture cible existe déjà en Terraform dans `terraform/` (ECS, RDS, WAF, KMS, IAM OIDC).

### 3.1 Justification des services
| Service | Rôle | Contrôle de sécurité | Statut | Justification |
|---|---|---|---|---|
| EC2 t3.medium | Héberge la stack Docker | IMDSv2, EBS chiffré, aucun SSH | ✅ | Réutilise Docker Compose sans réécriture ; 4 Go pour le build Next.js |
| Security Groups | Pare-feu à état | 80 uniquement depuis le SG de l'ALB ; 80 et 443 sur l'ALB depuis l'IP publique actuelle de l'admin (/32) | ✅ | Gratuit, micro-segmentation |
| ALB | TLS, health checks | TLS 1.2+, redirection 80→443, porteur du WAF | ✅ | CloudFront refusé par Learner Lab ; WAF a besoin d'un ALB |
| WAF | Filtrage L7 | Règles managées OWASP, SQLi, réputation IP, rate-limit | ✅ | Couvre les risques R3 et R4 |
| S3 | Sauvegardes, preuves | BPA, versioning, SSE-KMS, TLS only | ✅ | Durabilité de 11 neuf |
| KMS (CMK) | Chiffrement | Rotation, politique de clé, audit de chaque usage | ✅ | Maîtrise du cycle de vie de la clé |
| Secrets Manager | Secrets applicatifs | Chiffrés par la CMK, accès via IAM | ✅ | Supprime les secrets en clair |
| CloudTrail | Audit API | Multi-région, validation d'intégrité | ✅ | Non-répudiation |
| CloudWatch | Logs, métriques, alarmes | Groupes de logs chiffrés par la CMK, conservation 30 j | ✅ | Détection |
| EventBridge + SNS | Alerte temps réel | Règles sur les API sensibles | ✅ | Pas d'IAM requis, coût nul |
| GuardDuty | Détection de menaces | Analyse CloudTrail, VPC Flow Logs et DNS | ✅ | Essai gratuit |
| SSM Session Manager | Administration | Aucun port, IAM + journalisation | ✅ | Zero Trust |
| CloudFront | CDN, bord de réseau | Shield Standard | 🎯 | Refusé (AccessDenied) |
| RDS Multi-AZ, NAT, endpoints | Haute disponibilité, réseau privé | | 🎯 | Coût supérieur au budget |
| Security Hub, Config, Backup | Conformité, sauvegarde gérée | | 🎯 | Hors périmètre 48 h |

### 3.2 Flux de communication
| N° | Source | Destination | Protocole / port | Chiffrement | Authentification | Contrôle |
|---|---|---|---|---|---|---|
| F1 | Navigateur | ALB | HTTPS 443 | TLS 1.2+ (ELBSecurityPolicy-TLS13-1-2-2021-06) | Session NextAuth + OTP | WAF, SG alb (/32) |
| F2 | ALB | EC2 (Caddy) | HTTP 80 | ✗ dans le VPC (cible : TLS de bout en bout) | — | SG app ← SG alb uniquement |
| F3 | Caddy | web | HTTP 3000 | réseau Docker isolé | — | Non publié sur l'hôte |
| F4 | web | PostgreSQL | TCP 5432 | réseau Docker isolé | Mot de passe (Secrets Manager) | Non publié |
| F5 | EC2 | S3 | HTTPS 443 | TLS + SSE-KMS | Rôle d'instance (SigV4) | Politique de bucket TLS-only |
| F6 | EC2 | Secrets Manager | HTTPS 443 | TLS + KMS | Rôle d'instance | Politique de clé |
| F7 | EC2 (Docker awslogs) | CloudWatch Logs | HTTPS 443 | TLS + CMK | Rôle d'instance | |
| F8 | Administrateur | EC2 | HTTPS 443 (SSM) | TLS | IAM (voclabs) | CloudTrail StartSession |
| F9 | CloudTrail | S3 / CloudWatch Logs | interne AWS | SSE-KMS | Principal de service | Validation d'intégrité |
| F10 | EventBridge / CloudWatch | SNS → e-mail | interne / SMTP | TLS | Politique du topic | `aws:SourceAccount` |
| F11 | n8n (local) | ALB `/api/webhooks/*` | HTTPS | TLS | `x-webhook-secret` | 🎯 allow-list IP WAF |

### 3.3 Security Groups
| SG | Sens | Proto / port | Source / destination | Justification |
|---|---|---|---|---|
| erp-poc-alb | Entrée | TCP 443 | IP publique actuelle de l'admin /32 | Démo limitée (en production : 0.0.0.0/0 + WAF) |
| erp-poc-alb | Entrée | TCP 80 | IP publique actuelle de l'admin /32 | Redirection HTTP 301 vers 443 (testée avec succès le 18/12/2026) |
| erp-poc-alb | Sortie | TCP 80 | erp-poc-app | Vers les cibles uniquement |
| erp-poc-app | Entrée | TCP 80 | **SG erp-poc-alb** | Instance inaccessible en direct |
| erp-poc-app | Entrée | — | **aucune autre** (pas de 22) | Administration via SSM |
| erp-poc-app | Sortie | TCP 443 | 0.0.0.0/0 | API AWS, registres d'images (cible : VPC endpoints) |

État au 18/12/2026 : aucune règle d'entrée `0.0.0.0/0` ni `::/0`. L'IP de l'admin étant dynamique, les deux règles d'entrée existantes sont modifiées sur place quand elle change (une seule /32 autorisée à la fois).

### 3.4 Décisions dictées par le coût
- Pas de NAT Gateway (environ 32 $/mois) : l'instance est en sous-réseau public mais **sans aucun port ouvert vers Internet**.
- Pas de RDS : PostgreSQL tourne dans un conteneur sur EBS chiffré, avec sauvegardes S3 toutes les 6 h.
- ALB + WAF limités à environ 3 jours (environ 2,60 $).
- GuardDuty pendant sa période d'essai.
- Budget AWS de 25 $.

---

## Phase 4 : IAM et Zero Trust

### 4.1 Contrainte Learner Lab et compensation
`iam:CreateRole` est refusé et `iam:PassRole` n'est permis que sur `LabRole`. L'instance utilise donc **LabInstanceProfile**, dont les permissions sont larges. Compensations ✅ :
1. **Politique de bucket** : TLS obligatoire, refus des en-têtes de chiffrement non-KMS, suppression et changement de versioning interdits à tout principal autre que l'administrateur.
2. **Politique de clé KMS** : les services n'ont accès qu'avec un contexte de chiffrement de ce compte.
3. **Aucun secret sur le disque en dehors** de `/opt/erp/.env` (600, root), généré depuis Secrets Manager.
4. **IMDSv2 obligatoire** (bloque le vol d'identifiants par SSRF).

La politique **cible** du rôle EC2 est dans [`../policies/ec2-role-least-privilege-TARGET.json`](../policies/ec2-role-least-privilege-TARGET.json). Elle est validée avec `aws iam simulate-custom-policy`, car Access Analyzer est refusé (preuve à capturer).

### 4.2 Matrice des rôles et permissions
| Action | Admin cloud | Admin ERP | Analyste | Auditeur 🎯 | Rôle EC2 | Pipeline CI 🎯 |
|---|---|---|---|---|---|---|
| Créer / modifier l'infrastructure (EC2, SG, ALB) | ✅ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Lire CloudTrail / CloudWatch | ✅ | ✗ | ✗ | ✅ lecture | ✗ | logs de déploiement |
| Écrire dans `s3://backups/postgres/*` | ✗ | ✗ | ✗ | ✗ | ✅ | ✗ |
| Supprimer des sauvegardes | ✅ (MFA) | ✗ | ✗ | ✗ | ✗ (refus par politique) | ✗ |
| Lire le secret `erp-poc/app` | ✅ | ✗ | ✗ | ✗ | ✅ | ✗ |
| Gérer la clé KMS | ✅ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Gérer les utilisateurs ERP | ✗ | ✅ | ✗ | ✗ | — | ✗ |
| Consulter journaux et alertes ERP | ✗ | ✅ | ✅ | ✗ | — | ✗ |
| Pousser une image | ✗ | ✗ | ✗ | ✗ | ✗ | ✅ (OIDC, env. protégé) |

### 4.3 Stratégie MFA
- **Application** ✅ : OTP à 6 chiffres envoyé par e-mail, haché en bcrypt, expiration courte, nombre de tentatives limité, puis jeton HMAC à usage unique (30 s).
- **AWS** 🎯 : IAM Identity Center avec MFA FIDO2 ou TOTP obligatoire ; condition `aws:MultiFactorAuthPresent` sur les actions destructrices ; alarme « console login sans MFA » (métrique `console_login_no_mfa`).

### 4.4 Séparation des tâches
- L'admin cloud (infrastructure) ≠ l'admin ERP (utilisateurs applicatifs) ≠ l'auditeur (lecture seule des preuves).
- Le pipeline CI ne peut **que** pousser l'image et mettre à jour le service, par OIDC sur un environnement GitHub protégé (voir `terraform/modules/iam`).
- Personne ne peut à la fois supprimer les sauvegardes et désactiver CloudTrail sans déclencher d'alerte.

### 4.5 Zero Trust appliqué
| Principe | Mise en œuvre dans le PoC |
|---|---|
| **Vérifier explicitement** | Chaque requête passe par le WAF, la session NextAuth, l'OTP et le contrôle CSRF par Origin. Chaque action AWS est signée (SigV4) avec des identifiants temporaires STS. L'accès administrateur passe par SSM (IAM), pas par une clé SSH |
| **Moindre privilège** | SG vers SG ; RBAC ADMIN/ANALYSTE ; politique cible sans jokers ; politique de bucket restrictive ; Mailpit et PostgreSQL non exposés |
| **Présumer la compromission** | Chiffrement CMK partout, journaux signés HMAC, CloudTrail avec validation d'intégrité, GuardDuty, alertes EventBridge, sauvegardes versionnées et protégées contre la suppression |

### 4.6 Exemple de politique lisible (extrait)
```json
{"Sid":"BackupWriteOnlyPrefix","Effect":"Allow",
 "Action":["s3:PutObject"],
 "Resource":"arn:aws:s3:::erp-poc-backups-ACCOUNT_ID/postgres/*"}
```
Le rôle peut **déposer** une sauvegarde dans `postgres/`, sans pouvoir lister d'autres préfixes, supprimer, ni modifier la politique ou le versioning.

---

## Phase 5 : protection des données et continuité

| Donnée | Au repos | En transit |
|---|---|---|
| Base PostgreSQL | EBS gp3 chiffré (CMK `alias/erp-poc`, chiffrement par défaut du compte) | Réseau Docker interne, non exposé |
| Sauvegardes | S3 SSE-KMS (CMK) + Bucket Key, versioning | HTTPS (refus si `aws:SecureTransport=false`) |
| Secrets | Secrets Manager (CMK) | HTTPS |
| Logs applicatifs, CloudTrail | CloudWatch Logs (CMK), S3 SSE-KMS | HTTPS |
| Trafic utilisateur | — | TLS 1.2+ sur l'ALB. Actuel (18/12/2026) : certificat importé émis par une CA privée mkcert, reconnu **uniquement** sur le poste Windows de l'admin (auto-signé avant cette date). Cible : certificat ACM public sur un domaine propre, TLS de bout en bout |
| Mots de passe, OTP | Hachés en bcrypt | — |

**Gestion des clés.**
- Une CMK dédiée au projet, avec rotation automatique annuelle.
- Politique de clé : administration par le compte ; usage par CloudTrail et CloudWatch Logs uniquement dans le contexte de chiffrement de ce compte.
- Suppression : délai d'attente de 30 j, avec alerte sur `ScheduleKeyDeletion` et `DisableKey`.
- Cible : une clé par usage (logs, données, secrets), comme dans `terraform/`.

**Sauvegarde et restauration.**
- Timer systemd toutes les **6 h** : `pg_dump | gzip` avec empreinte SHA-256, envoyé sur S3 en HTTPS et chiffré par la CMK.
- Versioning et conservation de 30 j par une règle de cycle de vie.
- Test : `scripts/restore-test.sh` télécharge la dernière sauvegarde, vérifie l'empreinte, restaure dans la base jetable `restore_test` et compare les comptages de tables. Le RTO mesuré est enregistré comme preuve.

| Objectif | Valeur | Justification |
|---|---|---|
| **RPO** | 6 h | Fréquence des sauvegardes (cible : PITR RDS, 5 min) |
| **RTO** | 1 h | Relance de l'instance, `compose up`, restauration (mesurée en démo) |

**Conformité.**
- Tunisie : loi organique 2004-63 (INPDP), qui encadre le traitement et le transfert de données personnelles.
- RGPD : articles 32 (chiffrement, journalisation) et 33 (notification sous 72 h, d'où la procédure de la Phase 7).
- ISO 27001 : annexe A, contrôles 8.13 (sauvegarde), 8.15 (journalisation), 8.24 (cryptographie), 5.15 (contrôle d'accès).
- us-east-1 implique un transfert hors de Tunisie : à documenter (clauses contractuelles), avec eu-west-1 ou un hébergement local comme options cibles.

---

## Phase 6 : supervision et détection

| Élément | Détail | Statut |
|---|---|---|
| CloudTrail `erp-poc-trail` | Multi-région, événements de gestion, data events S3 (backups, ir-demo), validation d'intégrité, SSE-KMS, CloudWatch Logs `/erp-poc/cloudtrail` | ✅ |
| Logs applicatifs | `/erp-poc/app` : JSON signé HMAC (`csrf_rejected`, `unauthorized_*`, `api_error`…) | ✅ |
| Metric filters (CloudTrail) | Connexion root, console sans MFA, AccessDenied, changements de SG, d'IAM ou de CloudTrail, **changements de politique S3** | ✅ |
| Metric filters (application) | `csrf_rejected`, `unauthorized_*`, `api_error` | ✅ |
| Alarmes → SNS | CPU > 80 %, StatusCheckFailed, ALB 5xx, UnHealthyHostCount, WAF BlockedRequests > 20/5 min, changements S3, sécurité applicative | ✅ |
| Événement réel détecté | Alarme `unauthorized_api_calls` déclenchée : environ 75 AccessDenied en 5 min, dont le `PutBucketPolicy` public bloqué par BPA. Analyse des faux positifs (appels de la console vers des services interdits dans Learner Lab), puis ajustement du seuil ou du filtre | ✅ |
| EventBridge | API sensibles (`policies/eventbridge-security-pattern.json`) et findings GuardDuty de sévérité ≥ 4 → SNS | ✅ |
| Dashboard `erp-poc-security` | EC2, ALB, WAF (autorisées / bloquées), alarmes, événements de sécurité | ✅ |
| Événement réel démontré | Requête `?id=1' OR '1'='1` bloquée par WAF (403), visible dans les logs WAF et le dashboard, puis alarme ; et l'exercice IR de la Phase 7 | ✅ |

---

## Phase 7 : réponse à incident, exposition publique accidentelle d'un bucket S3

**Scénario.** Un administrateur pressé désactive le Block Public Access et ajoute une politique `"Principal":"*"` sur le bucket `erp-poc-ir-demo-<compte>`. Ce bucket ne contient qu'un objet fictif (`exports/clients-demo.csv`, données synthétiques). L'exercice n'est mené que sur des ressources du compte Learner Lab.

| Étape | Actions | Preuves |
|---|---|---|
| **Préparation** | Block Public Access compte et bucket ✅ ; CloudTrail avec data events ✅ ; règle EventBridge → SNS ✅ ; ce playbook ; rôles définis (responsable incident = admin cloud, décisionnaire = DSI) | Captures de configuration |
| **0. Prévention (test)** | Tentative de `put-bucket-policy` publique **avec** BPA actif : refusée (`AccessDenied … BlockPublicPolicy`) | Erreur CLI, événement CloudTrail avec `errorCode` |
| **Détection** | Simulation : `delete-public-access-block` sur le bucket, désactivation temporaire du BPA compte, puis `put-bucket-policy` publique. EventBridge déclenche un e-mail SNS en moins d'une minute ; alarme CloudWatch `s3_policy_changes` ; le statut du bucket passe à « Public » dans la console S3 | E-mail reçu (horodaté), événements CloudTrail `PutBucketPolicy` / `DeleteBucketPublicAccessBlock` (JSON), état de l'alarme |
| **Analyse** | Qui (`userIdentity.arn`), quand, depuis où (`sourceIPAddress`), quoi (`requestParameters`). Data events : y a-t-il eu des `GetObject` anonymes (`userIdentity.type = AWSAccount/Anonymous`) ? Périmètre : un objet, données synthétiques, criticité élevée (R1) | `lookup-events`, requête CloudWatch Logs Insights |
| **Confinement** (objectif < 15 min) | 1) `put-public-access-block` (4 × true) sur le bucket ; 2) réactivation du BPA compte ; 3) `delete-bucket-policy` | Horodatages, statut « Not public » |
| **Éradication** | Revue des autres buckets (`get-bucket-policy-status`) ; revue des droits de l'auteur ; vérifier qu'aucune autre modification n'a eu lieu pendant la fenêtre | Sortie CLI |
| **Récupération** | Versioning : vérifier l'intégrité des objets (ETag / empreinte) ; restaurer une version antérieure si besoin ; retour à la normale | `list-object-versions` |
| **Conservation des preuves** | Export JSON des événements CloudTrail vers `s3://erp-poc-cloudtrail/ir-evidence/` ; `validate-logs` (intégrité des fichiers de logs) ; chronologie horodatée en UTC ; hachage SHA-256 des exports | Rapport `ir-timeline.md`, empreintes |
| **Retour d'expérience** | Cause racine : droits trop larges et absence de garde-fou organisationnel. Actions : SCP interdisant `s3:PutAccountPublicAccessBlock` sauf rôle « break-glass » 🎯 ; AWS Config `s3-bucket-public-read-prohibited` avec remédiation automatique 🎯 ; Lambda de remédiation automatique déclenchée par EventBridge 🎯 ; formation | |
| **Contrôles préventifs** | BPA compte ✅, BPA bucket ✅, politique TLS-only ✅, alerte en temps réel ✅, SCP / Config / Macie 🎯 | |
| **Notification** | Données réelles exposées : notification à l'INPDP et, si RGPD applicable, à l'autorité sous 72 h. Ici, données synthétiques : pas de notification, consigner la décision | |
