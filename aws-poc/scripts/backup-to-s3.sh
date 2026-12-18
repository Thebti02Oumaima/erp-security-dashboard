#!/bin/bash
# Sauvegarde PostgreSQL → S3 (HTTPS ; chiffrement SSE-KMS par défaut du bucket, CMK alias/erp-poc).
# Usage : backup-to-s3.sh <bucket>        (lancé par le timer systemd erp-backup)
set -euo pipefail
BUCKET="$1"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="/var/tmp/erp_security-$STAMP.sql.gz"
umask 077
docker exec erp_security_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner' | gzip -9 > "$FILE"
sha256sum "$FILE" | awk '{print $1}' > "$FILE.sha256"
aws s3 cp "$FILE" "s3://$BUCKET/postgres/$STAMP.sql.gz" --region us-east-1 --only-show-errors
aws s3 cp "$FILE.sha256" "s3://$BUCKET/postgres/$STAMP.sql.gz.sha256" --region us-east-1 --only-show-errors
rm -f "$FILE" "$FILE.sha256"
echo "backup ok: s3://$BUCKET/postgres/$STAMP.sql.gz"
