#!/usr/bin/env bash
# Chép dữ liệu từ Supabase cũ sang máy chủ này. Chỉ ĐỌC ở hệ thống cũ.
#   bash chuyen-du-lieu.sh thu    → chạy thử: tắt lịch tự động, Telegram và thông báo điện thoại để không nhắn trùng
#   bash chuyen-du-lieu.sh that   → chuyển thật: bật đầy đủ (chỉ chạy khi đã ngừng ghi ở hệ thống cũ)
# Dữ liệu trên máy chủ này bị thay hoàn toàn, nên luôn sao lưu trước. Chuỗi kết nối gõ tại chỗ, không lưu lại.
set -euo pipefail; trap 'echo "LỖI ở dòng $LINENO, đã dừng. Chụp màn hình gửi Claude."' ERR
MODE=${1:-}; [[ $MODE == thu || $MODE == that ]] || { echo "Dùng: chuyen-du-lieu.sh thu | that"; exit 1; }
umask 077; SB=/opt/ibb5/supabase; APP=/opt/ibb5/app; W=$(mktemp -d /opt/ibb5/chuyen.XXXX); trap 'rm -rf "$W"' EXIT; cd "$W"
REF=${OLD_REF:-qqmhcjoqubimhmggbtme}; OLD="postgresql://postgres.$REF@${OLD_HOST:-aws-0-eu-west-1.pooler.supabase.com}:5432/postgres?sslmode=require"; export OLD_URL="https://$REF.supabase.co"
IMG=$(docker inspect -f '{{.Config.Image}}' supabase-db)
cu()  { docker run --rm -i --network host -e PGURL="$OLD" -e PGPASSWORD -v "$W:/w" -w /w --entrypoint sh "$IMG" -c "$1"; }
moi() { docker exec -i supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

# Cửa sổ lệnh có thể bọc nội dung dán bằng ESC[200~ … ESC[201~ → lọc bỏ, kèm khoảng trắng và ký tự điều khiển
loc() { LC_ALL=C sed -E 's/\x1b\[20[01]~//g' | LC_ALL=C tr -cd '!-~'; }
echo; echo "Dán mã rồi Enter. Màn hình không hiện chữ là bình thường. Mã không được lưu lại."
for lan in 1 2 3 4 5 6; do read -rsp "Mật khẩu cơ sở dữ liệu Supabase cũ: " PGPASSWORD; echo; PGPASSWORD=$(loc <<<"$PGPASSWORD"); export PGPASSWORD; echo "   Nhận ${#PGPASSWORD} ký tự, đang thử..."; [[ -n $PGPASSWORD ]] || continue
  cu 'psql "$PGURL" -qAtc "select 1"' >/dev/null 2>"$W/loi" && { echo "   Đúng."; break; }; echo "   Chưa vào được: $(tail -1 "$W/loi" | grep -o 'FATAL.*' || echo 'lỗi kết nối')"; [[ $lan -lt 6 ]] || exit 1; sleep 3; done
OLD_KEY=""   # chạy thử không hỏi khóa (tệp tải lên chép sau); CHEP_TEP=1 hoặc chế độ thật thì hỏi
if [[ $MODE == that || "${CHEP_TEP:-}" == 1 ]]; then for lan in 1 2 3; do read -rsp "2) Khóa quản trị (service_role hoặc sb_secret) của Supabase cũ: " OLD_KEY; echo; OLD_KEY=$(loc <<<"$OLD_KEY"); export OLD_KEY
  docker exec -i -e OLD_URL -e OLD_KEY ibb5-app node --input-type=module -e "import{createClient}from'@supabase/supabase-js';const r=await createClient(process.env.OLD_URL,process.env.OLD_KEY,{auth:{persistSession:false}}).storage.listBuckets();process.exit(r.data?.length?0:1)" >/dev/null 2>&1 </dev/null && { echo "   Đúng."; break; }; echo "   Khóa chưa đúng."; [[ $lan -lt 3 ]] || exit 1; done; fi

echo "== 1/6 Đọc hệ thống cũ"
cu 'pg_dump "$PGURL" --schema-only --no-owner --schema=public --schema=private > schema.sql'
cu 'pg_dump "$PGURL" --data-only --no-owner --schema=public --schema=private > data.sql'
cu 'pg_dump "$PGURL" --data-only --no-owner --column-inserts -t auth.users -t auth.identities > auth.sql'
cu "psql \"\$PGURL\" -qAtc \"select format('insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values(%L,%L,%L,%L,%L) on conflict(id) do nothing;',id,name,public,file_size_limit,allowed_mime_types) from storage.buckets\"" > buckets.sql
cu "psql \"\$PGURL\" -qAtc \"select format('select cron.schedule(%L,%L,%L);',jobname,schedule,command) from cron.job where active\"" > cron.sql
cat > dem.sql <<'Q'
select format('select %L, count(*) from %I.%I;', schemaname||'.'||tablename, schemaname, tablename) from pg_tables where schemaname in ('public','private') union all select 'select ''auth.users'', count(*) from auth.users;' union all select 'select ''auth.identities'', count(*) from auth.identities;' order by 1
\gexec
Q
cu 'psql "$PGURL" -qAt < dem.sql' | sort > dem-cu.txt

echo "== 2/6 Sao lưu máy chủ này"
if [[ $(moi -c "select to_regclass('public.profiles') is not null") == t ]]; then bash $APP/deploy/vps/sao-luu.sh; fi

echo "== 3/6 Nạp dữ liệu"
# trigger của auth.users/storage gọi hàm trong public sẽ mất theo schema → dừng nếu hệ thống cũ có loại này
[[ $(cu "psql \"\$PGURL\" -qAtc \"select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid join pg_namespace f on f.oid=p.pronamespace where not t.tgisinternal and n.nspname in ('auth','storage') and f.nspname in ('public','private')\"") == 0 ]] || { echo "Hệ thống cũ có trigger riêng trên auth/storage, cần chuyển tay."; exit 1; }
sed -i -E '/^CREATE SCHEMA (public|private);/d; /^COMMENT ON SCHEMA public/d; /^\\(un)?restrict /d' schema.sql
sed -i -E '/^\\(un)?restrict /d' data.sql auth.sql
{
  echo "begin; create extension if not exists pg_net with schema extensions; create extension if not exists pg_cron with schema pg_catalog;"
  echo "select cron.unschedule(jobid) from cron.job;"
  echo "drop schema if exists private cascade; drop schema public cascade; create schema public authorization postgres; create schema private authorization postgres;"
  echo "grant usage on schema public to anon, authenticated, service_role;"
  # quyền mặc định của bản tự cài rộng hơn → bỏ, chỉ dùng đúng quyền ghi trong bản chép
  echo "alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;"
  echo "alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;"
  echo "alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;"
  echo "set role postgres;"; grep -v '^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin' schema.sql; echo "reset role; set search_path = '';"
  echo "set session_replication_role = replica; delete from auth.users;"
  cat auth.sql data.sql buckets.sql
  echo "set session_replication_role = origin;"
  echo "update public.push_settings set worker_url = 'http://api-gw:8000/functions/v1/ibb5-phone-push';"
  if [[ $MODE == thu ]]; then echo "delete from public.zm_secrets where key = 'telegram_bot_token'; delete from public.push_subscriptions;"; fi
  echo "commit; notify pgrst, 'reload schema';"
} > nap.sql
moi < nap.sql >/dev/null

echo "== 4/6 Chép tệp tải lên"
if [[ -n $OLD_KEY ]]; then docker exec -i -e OLD_URL -e OLD_KEY ibb5-app node deploy/vps/chuyen-tep.mjs; else echo "Bỏ qua ở lần thử này (chép sau)."; fi

echo "== 5/6 Lịch tự động"
if [[ $MODE == that ]]; then sed -i 's#https://ibb5-dashboard.vercel.app/#http://app:3000/#g' cron.sql; moi < cron.sql >/dev/null; echo "Đã bật $(moi -c 'select count(*) from cron.job') lịch."; else echo "Chạy thử: để tắt."; fi

echo "== 6/6 Đối chiếu số dòng từng bảng"
if [[ $MODE == thu ]]; then sed -i -E '/^public\.(zm_secrets|push_subscriptions)\|/d' dem-cu.txt; fi
moi < dem.sql | sort > dem-moi.txt; if [[ $MODE == thu ]]; then sed -i -E '/^public\.(zm_secrets|push_subscriptions)\|/d' dem-moi.txt; fi
if diff dem-cu.txt dem-moi.txt; then echo "KHỚP $(wc -l < dem-cu.txt) bảng."; else echo "CÓ BẢNG LỆCH (dòng < là hệ thống cũ, > là máy chủ này). Nếu hệ thống cũ còn đang chạy, lệch vài dòng mới là bình thường."; fi
