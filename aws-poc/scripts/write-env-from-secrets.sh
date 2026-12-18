#!/bin/bash
# Construit /opt/erp/.env (chmod 600, root) depuis AWS Secrets Manager.
# Usage : write-env-from-secrets.sh <secret-id> <nextauth-url>
# Rien n'est affiché : les valeurs ne sortent jamais dans la console / les logs SSM.
set -euo pipefail
SECRET_ID="$1"; URL="$2"
umask 077
aws secretsmanager get-secret-value --region us-east-1 --secret-id "$SECRET_ID" \
  --query SecretString --output text \
| jq -r 'to_entries[] | "\(.key)=\(.value)"' > /opt/erp/.env
{
  echo "POSTGRES_DB=erp_security"
  echo "POSTGRES_USER=erp_app"
  echo "NEXTAUTH_URL=$URL"
  echo "ADMIN_EMAIL=admin@gmail.com"
  echo "ANALYST_EMAIL=analyste@gmail.com"
} >> /opt/erp/.env
# Relais SMTP optionnel (secret séparé erp-poc/smtp, créé par l'utilisateur) :
# seules les clés attendues sont reprises ; aucune valeur n'est affichée.
# Les espaces d'affichage du mot de passe d'application Google
# (xxxx xxxx xxxx xxxx) sont retirés à l'écriture ; le secret n'est pas modifié.
if aws secretsmanager describe-secret --region us-east-1 --secret-id erp-poc/smtp >/dev/null 2>&1; then
  aws secretsmanager get-secret-value --region us-east-1 --secret-id erp-poc/smtp \
    --query SecretString --output text \
  | jq -r 'to_entries[] | select(.key == "SMTP_RELAY_USER" or .key == "SMTP_RELAY_PASS" or .key == "OTP_RECIPIENT_MAP") | (if .key == "SMTP_RELAY_PASS" then .value |= gsub("\\s"; "") else . end) | "\(.key)=\(.value)"' >> /opt/erp/.env
  { echo "SMTP_RELAY_HOST=smtp.gmail.com"; echo "SMTP_RELAY_PORT=587"; } >> /opt/erp/.env
fi
chmod 600 /opt/erp/.env
echo ".env written ($(wc -l < /opt/erp/.env) keys, values hidden)"
