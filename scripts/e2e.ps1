<#
.SYNOPSIS
  Lance les tests E2E Playwright contre la stack Docker locale.

.DESCRIPTION
  1. Lit .env (sans jamais afficher les valeurs).
  2. Démarre la stack avec le profil « test » (Mailpit) et force l'envoi des
     emails OTP vers Mailpit (SMTP_HOST=mailpit, aucun email réel envoyé).
  3. Attend que https://localhost[:CADDY_HTTPS_PORT]/api/health réponde 200.
  4. (-Seed) Exécute le seed : crée/réinitialise les comptes ADMIN_* / ANALYST_*.
  5. Lance `npx playwright test` dans web/ avec les identifiants du seed.

  Les tests créent des comptes e2e-*@e2e.local dans la base de développement
  (voir README, « Tests E2E », pour les lister/supprimer — suppression sur
  décision explicite uniquement).

.EXAMPLE
  .\scripts\e2e.ps1 -Seed          # premier lancement
  .\scripts\e2e.ps1                # lancements suivants
#>
[CmdletBinding()]
param(
    [switch]$Seed,
    [switch]$SkipBuild,
    [string[]]$PlaywrightArgs = @()
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$EnvFile = Join-Path $RepoRoot '.env'
if (-not (Test-Path $EnvFile)) { throw '.env introuvable : copiez .env.example vers .env et complétez-le.' }

# ── 1. Lecture de .env (valeurs jamais affichées) ────────────────────────────
$dotenv = @{}
foreach ($line in Get-Content $EnvFile) {
    if ($line -match '^\s*#' -or $line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { continue }
    $key = $Matches[1]; $val = $Matches[2].Trim()
    if ($val -match '^"(.*)"(\s+#.*)?$') { $val = $Matches[1] }
    elseif ($val -match "^'(.*)'(\s+#.*)?$") { $val = $Matches[1] }
    else { $val = ($val -replace '\s+#.*$', '') }
    $dotenv[$key] = $val
}
# Port HTTPS public de Caddy (8443 si 80/443 sont pris par un autre proxy)
$httpsPort = if ($dotenv['CADDY_HTTPS_PORT'] -match '^\d+$') { [int]$dotenv['CADDY_HTTPS_PORT'] } else { 443 }
$AppUrl = if ($httpsPort -eq 443) { 'https://localhost' } else { "https://localhost:$httpsPort" }

foreach ($k in 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'ANALYST_EMAIL', 'ANALYST_PASSWORD') {
    if (-not $dotenv[$k]) { throw "$k manquant dans .env (requis par le seed et les tests E2E)." }
}

# ── 2. Démarrage de la stack, emails → Mailpit ──────────────────────────────
# Les variables de l'environnement du processus priment sur .env pour Compose.
$env:SMTP_HOST = 'mailpit'
$env:SMTP_PORT = '1025'
$env:SMTP_USER = ''
$env:SMTP_PASS = ''
$env:OTP_REDIRECT_EMAIL = ''   # chaque OTP doit arriver à son vrai destinataire

Push-Location $RepoRoot
try {
    $upArgs = @('compose', '--profile', 'test', 'up', '-d')
    if (-not $SkipBuild) { $upArgs += '--build' }
    Write-Host "==> docker $($upArgs -join ' ')" -ForegroundColor Cyan
    & docker @upArgs
    if ($LASTEXITCODE -ne 0) { throw 'docker compose up a échoué (voir docker compose logs).' }

    # ── 3. Attente de l'application ─────────────────────────────────────────
    Write-Host "==> Attente de $AppUrl/api/health" -ForegroundColor Cyan
    $ok = $false
    for ($i = 0; $i -lt 60; $i++) {
        $code = & curl.exe -s -o NUL -w '%{http_code}' --ssl-no-revoke --max-time 5 "$AppUrl/api/health" 2>$null
        if ($code -eq '200') { $ok = $true; break }
        Start-Sleep -Seconds 3
    }
    if (-not $ok) { throw "L'application ne répond pas (HTTP $code). Diagnostic : docker compose ps ; docker compose logs web migrate caddy" }

    # ── 4. Seed (optionnel) ──────────────────────────────────────────────────
    if ($Seed) {
        Write-Host '==> Seed de la base (comptes ADMIN/ANALYSTE + données de démo)' -ForegroundColor Cyan
        docker compose run --rm migrate npm run db:seed
        if ($LASTEXITCODE -ne 0) { throw 'Le seed a échoué.' }
    }
} finally { Pop-Location }

# ── 5. Playwright ────────────────────────────────────────────────────────────
$env:E2E_BASE_URL = $AppUrl
$env:MAILPIT_URL = 'http://127.0.0.1:8025'
$env:E2E_ADMIN_EMAIL = $dotenv['ADMIN_EMAIL']
$env:E2E_ADMIN_PASSWORD = $dotenv['ADMIN_PASSWORD']
$env:E2E_ANALYST_EMAIL = $dotenv['ANALYST_EMAIL']
$env:E2E_ANALYST_PASSWORD = $dotenv['ANALYST_PASSWORD']

Push-Location (Join-Path $RepoRoot 'web')
try {
    if (-not (Test-Path 'node_modules')) { npm ci --legacy-peer-deps }
    npx playwright install chromium
    npx playwright test @PlaywrightArgs
    $result = $LASTEXITCODE
} finally {
    Pop-Location
    foreach ($k in 'E2E_ADMIN_PASSWORD', 'E2E_ANALYST_PASSWORD') { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
}

Write-Host "`nRapport : web\playwright-report\index.html  (npx playwright show-report)"
Write-Host 'Mailpit : http://127.0.0.1:8025'
Write-Host 'NB : la stack tourne encore avec SMTP → Mailpit. Pour revenir à votre SMTP :'
Write-Host '     docker compose up -d web   (depuis un nouveau terminal, sans les variables ci-dessus)'
exit $result
