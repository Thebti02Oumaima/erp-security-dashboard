# Local validation — 2026-11-26

Scope: make the stack work end-to-end locally, test it, and prepare CI before
any AWS deployment. **Nothing was committed, pushed or deployed. No volume or
database was touched.**

## Where the checks ran

The work was done on an extracted copy of the project in a Linux workspace
that has Docker and Node 22, but whose network allowlist **blocks Docker Hub
and every container registry, Prisma's engine CDN (`binaries.prisma.sh`) and
HashiCorp's release/registry hosts**. Consequences:

- `docker compose up`, `docker build`, image pulls and `docker manifest
  inspect` could **not** run. Image tags were verified through the Docker Hub
  HTTP API instead.
- Prisma was generated with `prisma generate --no-engine` (types and JS
  only). That is enough for tsc, Jest with mocked Prisma, and `next build`.
  Real queries were not executed through Prisma.
- `terraform init/validate` could not run.
- PowerShell scripts could not be executed (no `pwsh`).

Everything marked ✅ below was **actually executed**.

## 1. Problems and fixes

| # | Problem | Root cause | Fix | Verified |
|---|---|---|---|---|
| 1 | `/api/health` hit PostgreSQL during `next build` ("Can't reach database server at localhost:5432") and baked a static 503 into the build | GET handler without `request` = static route in Next 14 | `export const dynamic = 'force-dynamic'` (health, dashboard/stats) | ✅ build with **no env vars**; routes listed as `ƒ`; test asserts the export |
| 2 | Every mutation behind Caddy would return 403 in the Docker image; wrong session-cookie name | `next.config.js` `env: { NEXTAUTH_URL }` inlines the **build-time** value (Dockerfile `ARG NEXTAUTH_URL=http://localhost:3000`) into server code, middleware, `lib/csrf.ts` and `lib/auth.ts` | Removed the `env` block and the Dockerfile ARG; value read at runtime | ✅ grep of compiled `.next/server` shows `process.env.NEXTAUTH_URL`; CSRF tests vary it at runtime |
| 3 | OTP codes written in plaintext to logs (`[OTP CODE SECOURS]`, `[DEV] OTP renvoyé`, `[RESET MAILER] … ${code}`) | debugging fallbacks | Removed; SMTP failure → HTTP 503; mailer throws when `SMTP_HOST` is unset | ✅ tests capture console output and assert that no code ever appears |
| 4 | Seed printed the admin TOTP secret | leftover TOTP code (not used by the email-OTP flow) | TOTP generation and printing removed | ✅ tsc/lint (seed not run: needs a Prisma engine) |
| 5 | Account enumeration by timing: unknown emails answered ~3× faster (75 ms vs 257 ms) | dummy bcrypt hash had cost 10; real hashes use cost 12 | Cost-12 dummy hash, generated once and cached | ✅ timing measured; test asserts `getRounds()==12` |
| 6 | After a 15-min lockout expired, the next single typo re-locked the account | `failedLoginAttempts` never reset on expiry | Counter restarts at 0 when the lock has expired | ✅ regression test (fails on the old code) |
| 7 | SSRF: any logged-in role could make the server fetch an arbitrary URL | `/api/settings/test-ai` only required a session | ADMIN only | ✅ API tests |
| 8 | Alert PATCH: no CSRF check, EMPLOYE could modify alerts, unknown id → 500 | missing checks | Origin check, ADMIN/ANALYSTE only, P2025 → 404 | ✅ API tests |
| 9 | Webhook secrets compared with `===`; `/webhooks/n8n` disclosed the schema before checking the secret | — | `safeSecretEquals` (SHA-256 + `timingSafeEqual`, fail-closed); secret checked first | ✅ unit + API tests |
| 10 | `/api/ai/analyze`: session only (brief requires session **or** internal key) | — | `x-internal-api-key` = `AI_INTERNAL_API_KEY`; an invalid key never falls back to the session; middleware lets the header through to that route only | ✅ tests |
| 11 | OTP generator claimed rejection sampling but never rejected (modulo bias) | `% range` loop | `crypto.randomInt(100000, 1000000)` | ✅ tests |
| 12 | Navbar would crash for EMPLOYE users | role map missing `EMPLOYE`; `UserRole` type lacked it | Type + map updated (surfaced by tsc) | ✅ tsc |
| 13 | n8n pinned to `1.123.99` while `n8n_db` was migrated by 2.30.5 | downgrade not supported by n8n | Pinned **`n8nio/n8n:2.30.5`** (compose + `terraform/modules/ecs/variables.tf`) | ✅ tag active on Docker Hub; ⬜ container start not run |
| 14 | `n8n_db` never created on a clean clone | nothing created it | `postgres/init/01-create-n8n-db.sh` (first start only, idempotent, name validated) | ✅ run against real PostgreSQL 16.15 |
| 15 | Hard-coded Caddy bcrypt placeholder; deprecated `basicauth` | — | `basic_auth { {$N8N_PROXY_USER} {$N8N_PROXY_PASSWORD_HASH} }`; Caddyfile now tracked (no secret) | ✅ `caddy validate` (2.11.9); real Caddy served 200/308/401/200 to the smoke test |
| 16 | `$` in the bcrypt hash mangled by Compose | `.env` interpolation | Documented single quotes | ✅ `docker compose config`: quoted value preserved exactly; unquoted value triggers "variable is not set" |
| 17 | No migrations in Docker | — | `migrator` Dockerfile stage + one-shot `migrate` service; `web`/`log-generator` wait for `service_completed_successfully` | ✅ 5 migrations applied in order on PostgreSQL 16.15, no schema drift; ⬜ container not run |
| 18 | PostgreSQL unreachable from host Prisma CLI | `expose` only (kept) | `docker-compose.override.yml(.example)` → `127.0.0.1:5432`, gitignored | ✅ compose config |
| 19 | Unpinned/floating images (`postgres:16`, `caddy:2-alpine`, `node:22-alpine`, `node:20-alpine`) | — | `postgres:16.15`, `caddy:2.11.9-alpine`, `node:22.23.5-alpine3.24` | ✅ tags verified active on Docker Hub |
| 20 | Missing healthchecks (n8n, caddy), log-generator as root with `npm install` | — | Healthchecks; non-root `node` user; lockfile + `npm ci` | ✅ compose config; log-generator run against real PostgreSQL |
| 21 | n8n `WEBHOOK_URL` deprecated in 2.x | — | `N8N_WEBHOOK_URL` (checked in n8n 2.30.5 source) | ✅ source check |
| 22 | `next lint` skipped `middleware.ts`, `prisma/` and tests | default lint dirs | `eslint.dirs: ['.']` | ✅ 0 warnings |
| 23 | CD: `secrets` in `environment.url` (invalid); failed without AWS; deployed `github.sha` instead of the tested commit; owner not lowercased | — | Rewritten (see README) | ✅ actionlint confirms the original error; new files have 0 issues |
| 24 | `dependabot.yml` invalid | `reviewers` was removed by GitHub (Aug 2025) | Removed → `.github/CODEOWNERS`; grouped npm/docker/compose/actions updates | ✅ validated against the SchemaStore schema (original fails) |
| 25 | `.sh` files broken by CRLF on Windows checkouts | autocrlf | `.gitattributes` (`*.sh` LF, `*.ps1` CRLF) | ✅ |
| 26 | PS 5.1 would mis-parse the new `.ps1` files | UTF-8 without BOM read as cp1252; the em-dash byte 0x94 becomes a quote | Saved as UTF-8 **with BOM** | ✅ byte check |
| — | **Open:** `next@14.2.35` has a critical advisory (DoS); fix requires Next 16 | major upgrade | **Not fixed** (no `audit fix --force`); reported by `security.yml` | — |

## 2. Test results (executed)

| Check | Result |
|---|---|
| `npm ci --legacy-peer-deps` | ✅ 751 packages |
| `npx prisma generate` | ✅ with `--no-engine` (engine CDN blocked) |
| `npx tsc --noEmit` | ✅ 0 errors (code + tests) |
| `npx next lint --max-warnings 0` | ✅ 0 warnings, whole project |
| Jest (`npm test -- --ci --coverage`) | ✅ **310 passed, 0 failed, 0 skipped**, 14 suites (unit: 191 in 11; API: 119 in 3) |
| Coverage (lib, API routes, middleware) | statements 98.21 %, branches 85.71 %, functions 92.46 %, lines 99.51 % (thresholds 80/70/80/80) |
| Mutation check | 3 original bugs re-injected → exactly 3 tests failed |
| `npm run build` | ✅ with no environment variables at all |
| Prisma migrations on PostgreSQL 16.15 | ✅ 5/5 applied, 10 tables, no drift |
| `caddy validate` (2.11.9) | ✅ |
| Smoke test (`smoke-test.sh`) vs real Caddy + stub backends | ✅ 4/4; detects a wrong password, an untrusted CA and a stopped stack (exit 1) |
| `docker compose config` (+ `--profile test`) | ✅ |
| actionlint 1.7.12 + shellcheck | ✅ 0 issues |
| Gitleaks 8.30.1 (history + all trackable files + patch) | ✅ no leaks |
| Playwright E2E | ⬜ **11 tests written and listed, not executed** (needs the Docker stack) |
| `docker build ./web`, `docker compose up`, health status | ⬜ not executed (registries blocked) |
| `terraform init -backend=false && validate` | ⬜ not executed (HashiCorp hosts blocked) |
| PowerShell scripts | ⬜ not executed (no pwsh) |

## 3. Can only be verified on GitHub

CodeQL, actions/cache, GHCR push, OIDC → AWS, the `production` environment
gate, Dependabot runs, and the `ci.yml` jobs that need Docker images
(docker-build, compose-validate, e2e, db-integration's service container).
