#!/bin/bash
# Cập nhật GM Scanner trên Mac: mở Terminal, gõ "bash " rồi kéo file này vào, Enter.
cd "$(dirname "$0")" || exit 1
BASE='https://ibb5-dashboard.vercel.app/gm-update/latest/'
fail() { echo; echo "CHUA CAP NHAT DUOC: $1"; read -p "Nhan Enter de dong"; exit 1; }
[ -f manifest.json ] || fail "Khong thay manifest.json – dat file nay trong thu muc cai GM Scanner."
LIST=$(curl -fsS "${BASE}files.txt?t=$(date +%s)") || fail "Khong tai duoc danh sach ban moi."
VER=$(echo "$LIST" | awk '$1=="version"{print $2}')
TMP=$(mktemp -d) || fail "Khong tao duoc thu muc tam."
echo "Ban moi: $VER"
N=0
while read -r H P; do
  [ "$H" = version ] && continue; [ -z "$P" ] && continue
  case "$P" in *..*|/*) fail "Duong dan khong hop le: $P";; esac
  if [ -f "$P" ] && [ "$(shasum -a 256 "$P" | cut -d' ' -f1)" = "$H" ]; then continue; fi
  echo "Tai: $P"
  mkdir -p "$TMP/$(dirname "$P")"
  curl -fsS "${BASE}${P}?v=$VER" -o "$TMP/$P" || fail "Khong tai duoc $P"
  [ "$(shasum -a 256 "$TMP/$P" | cut -d' ' -f1)" = "$H" ] || fail "File $P tai ve khong khop. Thu lai sau – may van giu ban cu."
  N=$((N+1))
done <<< "$LIST"
[ "$N" = 0 ] && { echo "Da la ban moi nhat."; read -p "Nhan Enter de dong"; exit 0; }
( cd "$TMP" && find . -type f ! -name manifest.json ) | while read -r F; do mkdir -p "$(dirname "$F")"; cp "$TMP/$F" "$F"; done
[ -f "$TMP/manifest.json" ] && cp "$TMP/manifest.json" manifest.json
rm -rf "$TMP"
echo; echo "XONG: da cap nhat $N file len ban $VER."
echo "Mo chrome://extensions va bam nut tai lai (vong tron) o the GM Scanner."
read -p "Nhan Enter de dong"
