#!/bin/bash
# User-data EC2 (Amazon Linux 2023) — installe Docker + Compose + Buildx, swap 2 Go.
# Aucun secret ici : les secrets sont lus plus tard dans AWS Secrets Manager.
set -euo pipefail
dnf -y update --security
dnf -y install docker jq
systemctl enable --now docker
usermod -aG docker ec2-user || true
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose \
  https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-buildx \
  https://github.com/docker/buildx/releases/download/v0.17.1/buildx-v0.17.1.linux-amd64
chmod +x /usr/local/lib/docker/cli-plugins/*
# Swap : le build Next.js peut dépasser la RAM disponible
if [ ! -f /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048 && chmod 600 /swapfile
  mkswap /swapfile && swapon /swapfile && echo '/swapfile swap swap defaults 0 0' >> /etc/fstab
fi
mkdir -p /opt/erp && chmod 750 /opt/erp
echo "bootstrap-done $(date -Is)" > /var/log/erp-bootstrap.done
