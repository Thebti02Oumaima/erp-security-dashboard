# ACADEMIC_DEMONSTRATION_GUIDE.md — scenario for tomorrow

## Recommended minimal demonstration stack (fits the $50 credit)

Deploy ONLY:
- Terraform bootstrap (S3 state + KMS + DynamoDB locks)
- IAM + GitHub OIDC (no static keys)
- ECR (immutable SHA tags)
- ECS Fargate (1 task, 0.25 vCPU / 0.5 GB) + CloudWatch logs
- ALB (HTTP only, no cert)
- KMS (logs + secrets)
- Secrets Manager (app secrets)
- CloudTrail + CloudWatch alarms + SNS (optional, cheap-ish but noisy)

Disable for the demo (`enable_waf = false`, `enable_n8n = false`, `enable_log_generator = false`, `multi_az = false`, `enable_autoscaling = false`).

## Step-by-step scenario (≈ 15 min)

1. **Show the repo** — Terraform modules, IAM/OIDC, GitHub Actions workflows, gitleaks/CodeQL.
2. **Show GitHub** — Environment `production` protections; workflow permissions; OIDC no static keys.
3. **Show AWS console** — IAM role trust policy (OIDC sub exact), ECR repo (IMMUTABLE, sha- tag), ECS service/task (private subnet, non-root, secrets from Secrets Manager), KMS keys, CloudTrail, CloudWatch log groups.
4. **Trigger CI/CD** — push to `main`; show CI (typecheck/tests/build/docker) → CD preflight → image push ghcr+ECR → ECS deployment with circuit breaker → health check.
5. **Show security events** — CloudTrail → CloudWatch metric filter → SNS alert; WAF (if enabled) rate-limit.
6. **Show secrets handling** — task definition `secrets: valueFrom` ARNs, never in plaintext.
7. **Show network isolation** — SG chain ALB→app→DB, private subnets, no public IP on tasks, RDS not public (if deployed).

## What to emphasize (Cloud Security skills)

- Zero static AWS credentials (OIDC, short-lived tokens).
- Least privilege: ECR push + ECS deploy only; PassRole scoped to task/execution roles.
- Immutable image tags (sha-<commit>) + ECR lifecycle.
- Encryption everywhere (KMS per usage, Secrets Manager, CloudTrail, flow logs).
- Network segmentation (private subnets, SG chaining, no public DB).
- Audit & detection (CloudTrail multi-region, KMS-encrypted logs, metric filters → SNS).
- DevSecOps (gitleaks, CodeQL, npm audit, WAF, container scan on push).

## If asked "is it production-ready?"

Answer honestly: **No** — dev-only environment, HTTP (no domain/cert), single-AZ RDS, `require_https=false`, no prod Terraform env, execute-command enabled. It is a secure *demonstration* architecture; production requires the items in `FINAL_VALIDATION_REPORT.md §F`.
