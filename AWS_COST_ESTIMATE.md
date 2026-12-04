# AWS_COST_ESTIMATE.md — $50 credit, academic demo

Estimates are **approximate USD/month**, US/EU region, on-demand, no reserved instances. Actual depends on traffic and region. $50 credit is NOT assumed to cover all usage.

## A. Full dev stack (as defined in Terraform, all optional services ON)

| Service | Qty / size | ≈ $/month |
|---|---|---|
| ECS Fargate (web, 0.5 vCPU / 1 GB, 1 task) | 24/7 | 18 |
| ECS Fargate (log-generator, 0.25 / 0.5 GB) | 24/7 | 9 |
| ECS Fargate (n8n, 0.5 / 1 GB) — if enabled | 24/7 | 18 |
| Application Load Balancer | 1 | 16 + LCU |
| NAT Gateway | 1 | 32 + data |
| RDS PostgreSQL (db.t4g.micro, single-AZ) | 1 | 13 + storage |
| WAF Web ACL + rules | 1 | 6 + requests |
| KMS (4 keys: logs, secrets, rds, state) | 4 | 4 |
| CloudTrail (multi-region) | 1 | 2 + S3 storage |
| CloudWatch Logs (ECS, flow, trail) | ~5 GB/mo | 3 |
| S3 (state + trail) | few GB | < 1 |
| ECR (images) | ~1 GB | < 1 |
| Secrets Manager (4 secrets) | 4 | 1.60 |
| SNS | low | < 1 |
| **Total (full dev)** | | **≈ $130–180/mo** |

## B. Minimal demonstration stack (recommended for the demo)

Disable: WAF, n8n, log-generator, RDS (use SQLite? app needs Postgres — keep RDS micro OR use a single small RDS), NAT Gateway (tasks need outbound for ECR/Secrets — without NAT, use public subnets with public IP for tasks, weakening posture but acceptable for a short demo; OR keep NAT for 1 day ≈ $1), ALB (keep — required for demo traffic).

| Service | ≈ $/month | Demo (1–2 days) |
|---|---|---|
| ECS Fargate (web only, 0.25 / 0.5 GB) | 9 | 0.6 |
| ALB | 16 + LCU | 1.1 |
| NAT Gateway (1 day) | 32/mo | 1.1 |
| RDS db.t4g.micro (1 day) | 13/mo | 0.4 |
| KMS (2 keys: logs, secrets) | 2 | 0.1 |
| CloudTrail (1 day) | 2/mo | 0.07 |
| CloudWatch Logs | 3/mo | 0.1 |
| S3 / ECR / Secrets / SNS | < 3/mo | 0.1 |
| **Minimal demo (1–2 days)** | | **≈ $3–4 total** |

## C. Ongoing charges to watch

- NAT Gateway is the **largest single cost** if left running (≈ $1/day + data).
- ALB charges even with zero traffic (≈ $0.5/day).
- CloudTrail multi-region + S3 storage grows with API calls.
- KMS: $1/key/month even unused.
- Secrets Manager: $0.40/secret/month.
- RDS storage + backup (1 day retention) is small but continuous.
- ECR image storage is cheap but lifecycle retains 30 tagged images.

## D. Recommendations

- Set `enable_waf = false`, `enable_n8n = false`, `enable_log_generator = false`, `multi_az = false`, `enable_autoscaling = false` for the demo.
- **Destroy everything immediately after the demonstration** (Phase 7 of checklist) — leaving the minimal stack running ~1 month ≈ $40–70, exhausting the credit.
- Never leave NAT Gateway or ALB running unattended.
- The $50 credit is sufficient for a **short demonstration only**, not for sustained operation.
- Do not disable security controls (encryption, IAM least privilege, SG isolation) to save cost.
