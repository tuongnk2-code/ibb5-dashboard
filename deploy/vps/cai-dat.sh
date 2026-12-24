#!/usr/bin/env bash
# Cài máy chủ IBB5 trên Ubuntu 24.04. Chạy bằng root, mã nguồn đã nằm ở /opt/ibb5/app:
#   bash /opt/ibb5/app/deploy/vps/cai-dat.sh ibb5-dng.duckdns.org
set -euo pipefail; trap 'echo "LỖI ở dòng $LINENO"' ERR
DOMAIN=${1:?Thiếu tên miền, ví dụ: ibb5-dng.duckdns.org}
APP=/opt/ibb5/app; SB=/opt/ibb5/supabase
[[ $EUID -eq 0 ]] || { echo "Cần chạy bằng root."; exit 1; }
[[ $DOMAIN =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || { echo "Tên miền không hợp lệ: $DOMAIN"; exit 1; }
[[ -f $APP/package.json ]] || { echo "Chưa có mã nguồn ở $APP."; exit 1; }
MYIP=$(curl -4fsS --max-time 15 https://api.ipify.org); DNSIP=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
# CHUA_CO_TEN=1: cài trước phần nền khi tên miền chưa trỏ về, chưa bật Caddy (tránh bị khóa xin chứng chỉ HTTPS)
[[ "${CHUA_CO_TEN:-}" == 1 || "$MYIP" == "$DNSIP" ]] || { echo "Tên miền $DOMAIN đang trỏ về '${DNSIP:-chưa có}', máy chủ này là $MYIP. Sửa lại rồi chạy tiếp."; exit 1; }

echo "== 1/5 Bộ nhớ dự phòng, tường lửa"
if ! swapon --show | grep -q .; then fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq; apt-get install -qq -y ufw unattended-upgrades fail2ban curl git >/dev/null
# Mở đúng các cổng SSH đang nghe (iNET dùng 24700) TRƯỚC khi bật tường lửa, kẻo tự khóa mình ở ngoài
SSH_PORTS=$( { ss -tlnpH | awk '/sshd/{n=split($4,a,":"); print a[n]}'; echo "${SSH_CONNECTION:-}" | awk '{print $4}'; } | grep -E '^[0-9]+$' | sort -u)
[[ -n "$SSH_PORTS" ]] || { echo "Không xác định được cổng SSH, dừng để tránh mất kết nối."; exit 1; }
for p in $SSH_PORTS; do ufw allow "$p/tcp" >/dev/null; done
printf '[sshd]\nenabled = true\nbackend = systemd\nport = %s\n' "$(echo $SSH_PORTS | tr ' ' ',')" > /etc/fail2ban/jail.d/ibb5.local; systemctl restart fail2ban || true
 ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null; ufw --force enable >/dev/null

echo "== 2/5 Supabase tự cài (bộ chính thức)"
if [[ ! -f $SB/.env ]]; then
  cd /opt/ibb5; curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o supabase-setup.sh
  sh supabase-setup.sh -y --project-dir supabase
fi
cd $SB; chmod 600 .env
dat() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
dat SUPABASE_PUBLIC_URL "https://$DOMAIN"; dat API_EXTERNAL_URL "https://$DOMAIN/auth/v1"; dat SITE_URL "https://$DOMAIN"; dat PROXY_DOMAIN "$DOMAIN"
dat DISABLE_SIGNUP true; dat COMPOSE_FILE "docker-compose.yml:$APP/deploy/vps/docker-compose.ibb5.yml"

echo "== 3/5 Dựng web IBB5"
bash "$APP/deploy/vps/dung-web.sh"

echo "== 4/5 Bật hệ thống"
if [[ "${CHUA_CO_TEN:-}" == 1 ]]; then docker compose up -d --wait --wait-timeout 300 --scale caddy=0; echo "Nền đã chạy. Khi tên miền trỏ về, chạy lại lệnh này."; exit 0; fi
docker compose up -d --wait --wait-timeout 300

echo "== 5/5 Sao lưu hằng đêm"
echo "15 19 * * * root bash $APP/deploy/vps/sao-luu.sh >> /var/log/ibb5-sao-luu.log 2>&1" > /etc/cron.d/ibb5-sao-luu   # 02:15 giờ Việt Nam (máy chủ giờ UTC)
timedatectl set-timezone UTC || true
for i in $(seq 1 20); do curl -fsS --max-time 10 "https://$DOMAIN/healthz" >/dev/null 2>&1 && { echo "XONG: https://$DOMAIN đã chạy (chưa có dữ liệu)."; exit 0; }; sleep 6; done
echo "Web chưa trả lời qua HTTPS. Xem: cd $SB && docker compose logs caddy app"; exit 1
