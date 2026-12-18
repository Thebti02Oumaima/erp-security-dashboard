#!/bin/bash
# Test de restauration (preuve RTO/RPO) : restaure la DERNIÈRE sauvegarde S3
# dans une base JETABLE "restore_test" puis compare des comptages.
# Ne touche PAS à la base de production erp_security.
set -euo pipefail
BUCKET="$1"
T0=$(date +%s)
# shellcheck disable=SC2016  # backticks = littéraux JMESPath, pas une substitution shell
KEY=$(aws s3api list-objects-v2 --bucket "$BUCKET" --prefix postgres/ --region us-east-1 \
      --query 'reverse(sort_by(Contents[?ends_with(Key, `.sql.gz`)], &LastModified))[0].Key' --output text)
aws s3 cp "s3://$BUCKET/$KEY" /var/tmp/restore.sql.gz --region us-east-1 --only-show-errors
aws s3 cp "s3://$BUCKET/$KEY.sha256" /var/tmp/restore.sha256 --region us-east-1 --only-show-errors
echo "$(cat /var/tmp/restore.sha256)  /var/tmp/restore.sql.gz" | sha256sum -c -
docker exec erp_security_postgres sh -c 'dropdb -U "$POSTGRES_USER" --if-exists restore_test && createdb -U "$POSTGRES_USER" restore_test'
gunzip -c /var/tmp/restore.sql.gz | docker exec -i erp_security_postgres sh -c 'psql -q -U "$POSTGRES_USER" -d restore_test' >/dev/null
for t in '"User"' '"Log"' '"Alert"'; do
  P=$(docker exec erp_security_postgres sh -c "psql -tA -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -c 'select count(*) from $t'")
  R=$(docker exec erp_security_postgres sh -c "psql -tA -U \"\$POSTGRES_USER\" -d restore_test -c 'select count(*) from $t'")
  echo "table $t : production=$P restaurée=$R"
done
rm -f /var/tmp/restore.sql.gz /var/tmp/restore.sha256
echo "source=$KEY  RTO mesuré=$(( $(date +%s) - T0 )) s"
