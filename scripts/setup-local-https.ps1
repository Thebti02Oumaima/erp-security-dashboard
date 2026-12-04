<#
.SYNOPSIS
  Certificats HTTPS locaux de confiance (mkcert) pour https://localhost et
  https://n8n.localhost, puis validation de la configuration Caddy.

.DESCRIPTION
  1. Trouve mkcert (PATH, ou mkcert.exe à la racine du dépôt).
  2. Vérifie que l'autorité mkcert existante (mkcert -CAROOT) est déjà approuvée
     par Windows (magasin « Racines de confiance », utilisateur ou machine).
     - Déjà approuvée : rien n'est fait (pas de mkcert -install).
     - Sinon : mkcert -install limité au magasin Windows (TRUST_STORES=system),
       donc sans toucher au magasin Java (cacerts) ni à Firefox/NSS.
     L'autorité existante (rootCA.pem / rootCA-key.pem) n'est jamais recréée.
  3. Génère certs/localhost.pem + certs/localhost-key.pem pour localhost,
     n8n.localhost, 127.0.0.1 et ::1 — seulement si le certificat actuel ne
     couvre pas tous ces noms, n'est pas signé par l'autorité courante ou
     expire bientôt (ou avec -Force). L'ancien certificat et sa clé sont
     d'abord copiés dans certs/backup-<horodatage>/ (rien n'est supprimé).
  4. Valide le Caddyfile avec l'image Caddy épinglée (caddy validate), avec
     les certificats montés sur /certs exactement comme dans docker-compose.yml.
  5. Indique si une entrée dans le fichier hosts est nécessaire.

  Confiance uniquement sur CETTE machine : un certificat de confiance publique
  exige un vrai nom de domaine. Ne jamais partager rootCA-key.pem.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\setup-local-https.ps1
#>
[CmdletBinding()]
param(
    # Régénère le certificat serveur même s'il est valide (l'autorité est conservée)
    [switch]$Force,
    # Ne lance pas la validation Caddy (Docker indisponible)
    [switch]$SkipCaddyValidate
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot   = Split-Path -Parent $PSScriptRoot
$CertsDir   = Join-Path $RepoRoot 'certs'
$CertFile   = Join-Path $CertsDir 'localhost.pem'
$KeyFile    = Join-Path $CertsDir 'localhost-key.pem'
$CaddyImage = 'caddy:2.11.9-alpine'   # même tag que docker-compose.yml
$DnsNames   = @('localhost', 'n8n.localhost')
$IpNames    = @('127.0.0.1', '::1')
$MinValidDays = 30

function Write-Step([string]$Message) { Write-Host "`n==> $Message" -ForegroundColor Cyan }
function Write-Ok([string]$Message)   { Write-Host "    [OK] $Message" -ForegroundColor Green }
function Write-Warn2([string]$Message){ Write-Host "    [!]  $Message" -ForegroundColor Yellow }

# Empreinte d'un certificat X.509 (PEM ou DER), $null si illisible
function Get-CertObject([string]$Path) {
    if (-not (Test-Path $Path)) { return $null }
    try { return New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $Path }
    catch { return $null }
}

# Noms (DNS + IP) présents dans l'extension Subject Alternative Name
function Get-SanNames($Cert) {
    $names = @()
    $ext = $Cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }
    if (-not $ext) { return $names }
    foreach ($part in ($ext.Format($false) -split ',\s*')) {
        $kv = $part -split '=', 2
        if ($kv.Count -eq 2) { $names += $kv[1].Trim() }
    }
    return $names
}

# ── 1. mkcert ────────────────────────────────────────────────────────────────
Write-Step '1/5 Recherche de mkcert'
$mkcert = $null
$cmd = Get-Command mkcert -ErrorAction SilentlyContinue
if ($cmd) { $mkcert = $cmd.Source }
elseif (Test-Path (Join-Path $RepoRoot 'mkcert.exe')) { $mkcert = Join-Path $RepoRoot 'mkcert.exe' }
if (-not $mkcert) {
    Write-Host @"
mkcert introuvable. Installez-le puis relancez ce script :
  winget install FiloSottile.mkcert      (ou)   choco install mkcert
"@ -ForegroundColor Red
    exit 1
}
Write-Ok "mkcert : $mkcert ($(& $mkcert -version 2>&1))"

# ── 2. Autorité locale : confiance Windows uniquement ────────────────────────
Write-Step '2/5 Autorité mkcert'
$caRoot = (& $mkcert -CAROOT).Trim()
$caFile = Join-Path $caRoot 'rootCA.pem'
$caKey  = Join-Path $caRoot 'rootCA-key.pem'
$ca = Get-CertObject $caFile
if (-not $ca -or -not (Test-Path $caKey)) {
    throw "Autorité mkcert introuvable ou incomplète dans $caRoot (rootCA.pem et rootCA-key.pem attendus). Le script ne la recrée pas automatiquement : vérifiez CAROOT."
}
Write-Ok "Autorité existante conservée : $caRoot"

$trusted = @(
    Get-ChildItem Cert:\CurrentUser\Root, Cert:\LocalMachine\Root -ErrorAction SilentlyContinue |
        Where-Object { $_.Thumbprint -eq $ca.Thumbprint }
).Count -gt 0

if ($trusted) {
    Write-Ok 'Déjà approuvée par Windows (Edge/Chrome) : mkcert -install non nécessaire.'
} else {
    Write-Host '    Ajout au magasin Windows uniquement (TRUST_STORES=system) : Java et Firefox ne sont pas touchés.'
    Write-Host '    Windows peut afficher une boîte de dialogue de sécurité : acceptez-la.'
    $savedStores = $env:TRUST_STORES
    try {
        $env:TRUST_STORES = 'system'
        & $mkcert -install
        if ($LASTEXITCODE -ne 0) { throw "mkcert -install a échoué (code $LASTEXITCODE)." }
    } finally { $env:TRUST_STORES = $savedStores }
    Write-Ok 'Autorité ajoutée aux racines de confiance Windows.'
}
Write-Warn2 'Firefox : activez security.enterprise_roots.enabled (about:config) pour qu''il utilise le magasin Windows.'

# ── 3. Certificat serveur ────────────────────────────────────────────────────
Write-Step '3/5 Certificat localhost + n8n.localhost'
New-Item -ItemType Directory -Force -Path $CertsDir | Out-Null

$reasons = @()
$current = Get-CertObject $CertFile
if ($Force) { $reasons += 'option -Force' }
if (-not $current -or -not (Test-Path $KeyFile)) {
    $reasons += 'certificat ou clé absent'
} else {
    $san = Get-SanNames $current
    $missing = @($DnsNames + $IpNames | Where-Object { $san -notcontains $_ -and $san -notcontains ($_ -replace '^::1$', '0:0:0:0:0:0:0:1') })
    if ($missing.Count -gt 0) { $reasons += "noms manquants : $($missing -join ', ')" }
    if ($current.Issuer -ne $ca.Subject) { $reasons += 'émis par une autre autorité' }
    if ($current.NotAfter -lt (Get-Date).AddDays($MinValidDays)) { $reasons += "expire le $($current.NotAfter.ToString('yyyy-MM-dd'))" }
}

if ($reasons.Count -eq 0) {
    Write-Ok "Certificat actuel valide pour $(($DnsNames + $IpNames) -join ', ') (expire le $($current.NotAfter.ToString('yyyy-MM-dd')))."
} else {
    Write-Host "    Génération nécessaire : $($reasons -join ' ; ')"
    if ((Test-Path $CertFile) -or (Test-Path $KeyFile)) {
        $backup = Join-Path $CertsDir ("backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
        New-Item -ItemType Directory -Force -Path $backup | Out-Null
        foreach ($f in @($CertFile, $KeyFile)) { if (Test-Path $f) { Copy-Item $f $backup } }
        Write-Ok "Ancien certificat et clé sauvegardés dans $backup"
    }
    # Signé par l'autorité existante ; aucune modification des magasins de confiance
    & $mkcert -cert-file $CertFile -key-file $KeyFile @DnsNames @IpNames
    if ($LASTEXITCODE -ne 0) { throw "mkcert a échoué (code $LASTEXITCODE)." }
    $current = Get-CertObject $CertFile
    $san = Get-SanNames $current
    foreach ($n in $DnsNames) { if ($san -notcontains $n) { throw "Le nouveau certificat ne couvre pas $n." } }
    Write-Ok "Nouveau certificat : $CertFile (expire le $($current.NotAfter.ToString('yyyy-MM-dd')))"
}

# Chaîne vérifiée contre le magasin Windows (aucune option permissive)
$chain = New-Object System.Security.Cryptography.X509Certificates.X509Chain
$chain.ChainPolicy.RevocationMode = [System.Security.Cryptography.X509Certificates.X509RevocationMode]::NoCheck  # autorité locale : ni CRL ni OCSP
if ($chain.Build($current)) { Write-Ok 'Chaîne de confiance Windows valide pour ce certificat.' }
else { throw "Windows n'approuve pas ce certificat : $(($chain.ChainStatus | ForEach-Object { $_.StatusInformation.Trim() }) -join ' ; ')" }

if (Get-Command git -ErrorAction SilentlyContinue) {
    Push-Location $RepoRoot
    try {
        git check-ignore -q 'certs/localhost-key.pem'
        if ($LASTEXITCODE -eq 0) { Write-Ok 'certs/ est ignoré par Git.' }
        else { Write-Warn2 'ATTENTION : certs/ n''est PAS ignoré par Git — vérifiez .gitignore.' }
    } finally { Pop-Location }
}

# ── 4. Validation Caddy (montage identique à docker-compose.yml) ─────────────
Write-Step "4/5 Validation du Caddyfile ($CaddyImage)"
if ($SkipCaddyValidate) {
    Write-Warn2 'Validation ignorée (-SkipCaddyValidate).'
} elseif (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Warn2 'Docker introuvable : validation Caddy ignorée.'
} else {
    # Identifiants jetables : le vrai hash de .env n'est ni lu ni affiché
    $tmpHash = (docker run --rm $CaddyImage caddy hash-password --plaintext 'validation-only' | Select-Object -Last 1).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $tmpHash) { throw 'Impossible d''exécuter l''image Caddy (Docker Desktop démarré ?).' }
    docker run --rm `
        -e N8N_PROXY_USER=validate `
        -e "N8N_PROXY_PASSWORD_HASH=$tmpHash" `
        -v "${RepoRoot}\Caddyfile:/etc/caddy/Caddyfile:ro" `
        -v "${CertsDir}:/certs:ro" `
        $CaddyImage caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
    if ($LASTEXITCODE -ne 0) { throw 'caddy validate a échoué.' }
    Write-Ok 'Caddyfile valide (certificats lus depuis /certs, comme dans docker-compose.yml).'
}

# ── 5. Résolution DNS / fichier hosts ────────────────────────────────────────
Write-Step '5/5 Résolution de n8n.localhost'
$resolved = $false
try {
    $r = [System.Net.Dns]::GetHostAddresses('n8n.localhost')
    $resolved = @($r | Where-Object { $_.ToString() -in @('127.0.0.1', '::1') }).Count -gt 0
} catch { $resolved = $false }
if ($resolved) {
    Write-Ok 'n8n.localhost résout vers la boucle locale : aucune entrée hosts nécessaire.'
} else {
    Write-Host @'
    Navigateurs : *.localhost est résolu nativement, AUCUNE entrée hosts nécessaire.
    Outils en ligne de commande Windows : ajouter (en administrateur) dans
    C:\Windows\System32\drivers\etc\hosts :   127.0.0.1  n8n.localhost
    (smoke-test.ps1 n'en a pas besoin : il utilise curl --resolve.)
'@
}

Write-Host "`nURLs locales :" -ForegroundColor Cyan
$envFile = Join-Path $RepoRoot '.env'
$p = $null; if (Test-Path $envFile) { $m = Select-String -Path $envFile -Pattern '^\s*CADDY_HTTPS_PORT\s*=\s*["'']?(\d+)' | Select-Object -First 1; if ($m) { $p = $m.Matches[0].Groups[1].Value } }
$hs = if ($p -and $p -ne '443') { ":$p" } else { '' }
Write-Host "  Application : https://localhost$hs"
Write-Host "  n8n         : https://n8n.localhost$hs"
Write-Host "`nCaddy lit les certificats au démarrage : docker compose up -d --force-recreate caddy"
