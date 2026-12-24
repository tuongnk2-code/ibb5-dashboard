#!/usr/bin/env bash
# Sao lưu dữ liệu + tệp tải lên + cấu hình, giữ 14 bản. Bản sao nằm cùng máy chủ: cần chép thêm ra nơi khác.
set -euo pipefail
umask 077; D=/opt/ibb5/sao-luu; SB=/opt/ibb5/supabase; T=$(TZ=Asia/Ho_Chi_Minh date +%Y%m%d-%H%M); mkdir -p $D; rm -f $D/*.tam
docker exec supabase-db pg_dump -U supabase_admin -d postgres -Fc > "$D/$T.dump.tam"
# đọc hết danh mục rồi mới tìm: grep -q thoát sớm làm pg_restore báo lỗi oan (pipefail)
MUC=$(docker exec -i supabase-db pg_restore -l < "$D/$T.dump.tam")
grep -q 'TABLE DATA public profiles' <<<"$MUC" || { echo "$T: bản sao lưu HỎNG"; exit 1; }
mv "$D/$T.dump.tam" "$D/$T.dump"
tar -C $SB -czf "$D/$T.tep.tgz" volumes/storage .env
for k in dump tep.tgz; do ls -1t $D/*.$k | tail -n +15 | xargs -r rm --; done
echo "$T: đã sao lưu $(du -h "$D/$T.dump" | cut -f1) dữ liệu, $(du -h "$D/$T.tep.tgz" | cut -f1) tệp"
