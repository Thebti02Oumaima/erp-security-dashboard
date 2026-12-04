<#
.SYNOPSIS
  Smoke test HTTPS de la stack locale (Caddy + web + n8n).

.DESCRIPTION
  Vérifie, AVEC validation complète de la chaîne de certificats :
    1. https://localhost:<port>/api/health → 200 et {"status":"ok"}
    2. http://localhost:<port http>        → 308 vers https://localhost:<port>/ (port conservé)
    3. https://n8n.localhost:<port>        → 401 sans identifiants (basic auth Caddy)
    4. https://n8n.localhost:<port>        → 200 avec identifiants (si -N8nUser fourni)
  Ports : -HttpsPort / -HttpPort, sinon CADDY_HTTPS_PORT / CADDY_HTTP_PORT de
  .env, sinon 443 / 80.
  Affiche le code HTTP et l'éventuelle erreur TLS de chaque requête.

  Utilise curl.exe (inclus dans Windows 10/11) avec --resolve, car le
  résolveur Windows ne résout pas *.localhost (les navigateurs, si).
  --ssl-no-revoke désactive UNIQUEMENT le contrôle de révocation de Schannel
  (une autorité mkcert locale ne publie ni CRL ni OCSP) ; la chaîne de
  confiance et le nom du certificat restent vérifiés.

.EXAMPLE
  .\scripts\smoke-test.ps1
  .\scripts\smoke-test.ps1 -N8nUser admin     # demande le mot de passe (masqué)
  .\scripts\smoke-test.ps1 -N8nUser admin -N8nPasswordFile ..\n8n-proxy-password.txt
  .\scripts\smoke-test.ps1 -HttpsPort 8443 -HttpPort 8080
#>
[CmdletBinding()]
param(
    [string]$N8nUser,
    [securestring]$N8nPassword,
    # Fichier contenant le mot de passe : dernière ligne non vide (format de
    # n8n-proxy-password.txt : en-tête puis mot de passe). Jamais affiché.
    [string]$N8nPasswordFile,
    [int]$HttpsPort = 0,
    [int]$HttpPort = 0
)

$ErrorActionPreference = 'Stop'
$curl = Get-Command curl.exe -ErrorAction SilentlyContinue
if (-not $curl) { Write-Host 'curl.exe introuvable (Windows 10 1803+ requis).' -ForegroundColor Red; exit 1 }

# Ports publics de Caddy : paramètres > .env (noms CADDY_* uniquement lus) > 443/80
$envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
function Get-EnvPort([string]$Name, [int]$Default) {
    if (Test-Path $envFile) {
        $m = Select-String -Path $envFile -Pattern "^\s*$Name\s*=\s*[`"']?(\d+)" | Select-Object -First 1
        if ($m) { return [int]$m.Matches[0].Groups[1].Value }
    }
    return $Default
}
if ($HttpsPort -le 0) { $HttpsPort = Get-EnvPort 'CADDY_HTTPS_PORT' 443 }
if ($HttpPort -le 0) { $HttpPort = Get-EnvPort 'CADDY_HTTP_PORT' 80 }
$hs = if ($HttpsPort -eq 443) { '' } else { ":$HttpsPort" }
$hp = if ($HttpPort -eq 80) { '' } else { ":$HttpPort" }
$AppUrl = "https://localhost$hs"
$N8nUrl = "https://n8n.localhost$hs"

$resolve = @('--resolve', "localhost:${HttpsPort}:127.0.0.1", '--resolve', "localhost:${HttpPort}:127.0.0.1",
             '--resolve', "n8n.localhost:${HttpsPort}:127.0.0.1")
$failures = 0

function Invoke-Check {
    param(
        [string]$Name, [string]$Url, [int]$Expected,
        [string]$BodyMustContain, [string[]]$Extra = @(), [string]$CurlConfigFile,
        [string]$LocationMustStartWith
    )
    $bodyFile = New-TemporaryFile
    try {
        $curlArgs = @('-sS', '--ssl-no-revoke', '--max-time', '15', '-o', $bodyFile.FullName,
                  '-w', '%{http_code}|%{redirect_url}') + $resolve + $Extra
        if ($CurlConfigFile) {
            $out = & $curl.Source @curlArgs '-K' $CurlConfigFile $Url 2>&1
        } else {
            $out = & $curl.Source @curlArgs $Url 2>&1
        }
        $exit = $LASTEXITCODE
        $last = [string]($out | Select-Object -Last 1)
        $code, $location = $last -split '\|', 2
        $tls = switch ($exit) {
            0 { 'TLS OK' }
            35 { 'ERREUR TLS : poignée de main échouée (curl 35)' }
            51 { 'ERREUR TLS : nom du certificat incorrect (curl 51)' }
            60 { 'ERREUR TLS : certificat non approuvé (curl 60) — relancez setup-local-https.ps1' }
            7  { 'ERREUR : connexion refusée (stack démarrée ?)' }
            default { "ERREUR curl $exit : $($out -join ' ')" }
        }
        $ok = ($exit -eq 0 -and [int]$code -eq $Expected)
        if ($ok -and $LocationMustStartWith) {
            $ok = $location.StartsWith($LocationMustStartWith)
            if (-not $ok) { $tls = "$tls — redirection vers '$location' (attendu $LocationMustStartWith…)" }
        }
        if ($ok -and $BodyMustContain) {
            $ok = (Get-Content -Raw $bodyFile.FullName) -like "*$BodyMustContain*"
        }
        $color = if ($ok) { 'Green' } else { 'Red' }
        $mark = if ($ok) { 'PASS' } else { 'FAIL' }
        Write-Host ("[{0}] {1,-38} HTTP {2} (attendu {3}) — {4}" -f $mark, $Name, $code, $Expected, $tls) -ForegroundColor $color
        if (-not $ok) { $script:failures++ }
    } finally {
        Remove-Item $bodyFile.FullName -ErrorAction SilentlyContinue
    }
}

Write-Host "Smoke test HTTPS — $(Get-Date -Format s)`n" -ForegroundColor Cyan
Write-Host "Ports : HTTPS $HttpsPort, HTTP $HttpPort`n"
Invoke-Check -Name 'App /api/health' -Url "$AppUrl/api/health" -Expected 200 -BodyMustContain '"status":"ok"'
Invoke-Check -Name 'Redirection HTTP -> HTTPS (port conservé)' -Url "http://localhost$hp/" -Expected 308 -LocationMustStartWith "$AppUrl/"
Invoke-Check -Name 'n8n sans identifiants (basic auth)' -Url "$N8nUrl/" -Expected 401

if ($N8nUser) {
    $plain = $null; $bstr = [IntPtr]::Zero; $cfgFile = $null
    try {
        if ($N8nPasswordFile) {
            if (-not (Test-Path -LiteralPath $N8nPasswordFile -PathType Leaf)) { throw "Fichier introuvable : $N8nPasswordFile" }
            # UTF-8 explicite ; dernière ligne non vide (le contenu n'est jamais affiché)
            $plain = [IO.File]::ReadAllLines((Resolve-Path -LiteralPath $N8nPasswordFile).Path, [Text.Encoding]::UTF8) |
                Where-Object { $_.Trim() -ne '' } | Select-Object -Last 1
            if (-not $plain) { throw "Aucun mot de passe dans $N8nPasswordFile" }
        } else {
            if (-not $N8nPassword) { $N8nPassword = Read-Host -AsSecureString "Mot de passe proxy n8n pour $N8nUser" }
            $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($N8nPassword)
            $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
        }
        # Retours chariot/sauts de ligne parasites (collage, fichier CRLF) retirés
        $plain = $plain.Trim([char[]]"`r`n")

        # Config curl dans un fichier temporaire (UTF-8 sans BOM) puis -K <fichier> :
        # identifiants absents de la ligne de commande et de l'écran. L'ancien
        # passage par le pipeline (… | curl -K -) dépendait de $OutputEncoding
        # de Windows PowerShell 5.1, qui n'est pas fidèle octet pour octet.
        $esc = { param($v) $v.Replace('\', '\\').Replace('"', '\"') }
        $cfgFile = [IO.Path]::GetTempFileName()
        [IO.File]::WriteAllText($cfgFile, ('user = "' + (& $esc $N8nUser) + ':' + (& $esc $plain) + '"' + "`n"),
            (New-Object Text.UTF8Encoding($false)))
        Invoke-Check -Name 'n8n avec identifiants' -Url "$N8nUrl/" -Expected 200 -CurlConfigFile $cfgFile
    } finally {
        if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
        if ($cfgFile -and (Test-Path -LiteralPath $cfgFile)) { Remove-Item -LiteralPath $cfgFile -Force }
        $plain = $null
    }
} else {
    Write-Host '[SKIP] n8n avec identifiants (relancer avec -N8nUser <utilisateur> [-N8nPasswordFile <fichier>])' -ForegroundColor Yellow
}

Write-Host "`nURLs :" -ForegroundColor Cyan
Write-Host "  Application : $AppUrl"
Write-Host "  n8n         : $N8nUrl"

if ($failures -gt 0) { Write-Host "`n$failures vérification(s) en échec." -ForegroundColor Red; exit 1 }
Write-Host "`nToutes les vérifications sont passées." -ForegroundColor Green
