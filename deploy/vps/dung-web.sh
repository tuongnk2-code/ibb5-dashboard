#!/usr/bin/env bash
# Dựng lại web từ mã nguồn trong /opt/ibb5/app (chạy khi cài và mỗi lần cập nhật)
set -euo pipefail
APP=/opt/ibb5/app; SB=/opt/ibb5/supabase
doc() { grep "^$1=" $SB/.env | head -1 | cut -d= -f2-; }
docker run --rm -v "$APP:/app" -w /app -e VITE_SUPABASE_URL="$(doc SUPABASE_PUBLIC_URL)" -e VITE_SUPABASE_ANON_KEY="$(doc ANON_KEY)" node:24-alpine \
  sh -c 'npm ci --no-audit --no-fund && npx vite build --outDir dist.moi --emptyOutDir'
rm -rf "$APP/dist.cu"; if [[ -d $APP/dist ]]; then mv "$APP/dist" "$APP/dist.cu"; fi; mv "$APP/dist.moi" "$APP/dist"
if docker ps -q -f name=^ibb5-app$ | grep -q .; then docker restart ibb5-app >/dev/null; fi
echo "Đã dựng web."
