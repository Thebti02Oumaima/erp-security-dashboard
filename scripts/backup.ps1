<#
.SYNOPSIS
  Sauvegarde AVANT toute opération destructive : bases PostgreSQL
  (erp_security + n8n_db) et workflows n8n.

.DESCRIPTION
  Crée backups/<horodatage>/ (ignoré par Git) contenant :
    - pg_dumpall.sql        : dump complet du serveur PostgreSQL (toutes bases)
    - n8n-workflows/*.json  : export n8n export:workflow --all --backup
  Les credentials n8n ne sont PAS exportés en clair (ni --decrypted).
  Ne supprime et ne modifie rien. La stack doit être démarrée.

.EXAMPLE
  .\scripts\backup.ps1
#>
$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dest = Join-Path $RepoRoot "backups\$stamp"
New-Item -ItemType Directory -Force -Path $dest | Out-Null

Push-Location $RepoRoot
try {
    Write-Host '==> Dump PostgreSQL (toutes les bases)' -ForegroundColor Cyan
    # Dump écrit DANS le conteneur puis copié tel quel : pas de passage par le
    # pipeline PowerShell, qui ré-encoderait le texte (accents corrompus).
    # Variables évaluées dans le conteneur ; rien n'est affiché.
    docker compose exec -T postgres sh -c 'pg_dumpall -U "$POSTGRES_USER" > /tmp/pg_dumpall.sql'
    if ($LASTEXITCODE -ne 0) { throw 'pg_dumpall a échoué (postgres démarré ?).' }
    docker compose cp postgres:/tmp/pg_dumpall.sql (Join-Path $dest 'pg_dumpall.sql')
    if ($LASTEXITCODE -ne 0) { throw 'Copie du dump impossible.' }
    docker compose exec -T postgres rm -f /tmp/pg_dumpall.sql

    Write-Host '==> Export des workflows n8n' -ForegroundColor Cyan
    $exportDir = "/home/node/workflows/backup-$stamp"
    docker compose exec -T n8n n8n export:workflow --all --backup --output="$exportDir/"
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Export n8n impossible (n8n arrêté ou base incompatible avec l'image). Le dump PostgreSQL contient néanmoins n8n_db."
    } else {
        # ./n8n/workflows est monté sur /home/node/workflows
        Move-Item (Join-Path $RepoRoot "n8n\workflows\backup-$stamp") (Join-Path $dest 'n8n-workflows')
    }
} finally { Pop-Location }

$size = (Get-ChildItem -Recurse $dest | Measure-Object Length -Sum).Sum
Write-Host ("Sauvegarde terminée : {0} ({1:N0} octets)" -f $dest, $size) -ForegroundColor Green
Write-Host "Restauration (sur une base VIDE) : docker compose cp <dossier>\pg_dumpall.sql postgres:/tmp/r.sql ; docker compose exec postgres sh -c 'psql -U `"`$POSTGRES_USER`" -d postgres -f /tmp/r.sql'"
