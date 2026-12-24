// Đóng gói 2 bộ cài cho nhân sự (anh Tường yêu cầu 24/12/2026: mở zip ra là biết bấm file nào).
// Ngoài cùng mỗi zip chỉ có MỘT file để bấm (START) + một thư mục; mọi file khác nằm trong thư mục.
// Chạy: node scripts/build-installers.mjs   (publish-gm-update.mjs tự gọi sau khi ra bản GM Scanner mới)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';

export const START = '1-BAM-VAO-DAY-DE-CAI-DAT.bat', TZ_DIR = 'KHONG-BAM-file-he-thong';
const date = new Date('2026-01-01T00:00:00Z'), opt = { date, createFolders: false };
const crlf = s => s.replace(/\r?\n/g, '\r\n');

// Bấm thẳng trong file zip (chưa giải nén) thì thiếu file đi kèm: nhắc giải nén, không báo lỗi khó hiểu
const bat = ({ title, need, run, before = [] }) => crlf(`@echo off
title ${title}
if not exist "%~dp0${need}" goto CHUAGIAINEN
${before.map(l => l ? 'echo ' + l : 'echo.').join('\n')}
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0${run}"
exit /b
:CHUAGIAINEN
color 4F
echo.
echo   BAN CHUA GIAI NEN FILE ZIP
echo.
echo   1. Dong cua so nay lai.
echo   2. Bam chuot phai vao file zip vua tai, chon "Extract All..." (Giai nen tat ca).
echo   3. Mo thu muc vua giai nen, bam dup lai file nay.
echo.
pause
`);
export const TZ_BAT = bat({ title: 'Cai AI dong bo Top Zalo - IBB5', need: TZ_DIR + '\\cai-dat.ps1', run: TZ_DIR + '\\cai-dat.ps1', before: ['Cai dat AI dong bo Top Zalo - IBB5...'] });
export const GM_BAT = bat({ title: 'Cai GM Scanner - IBB5', need: 'GMScanner\\manifest.json', run: 'GMScanner\\CAP-NHAT-GM-SCANNER.ps1', before: [
  '=== CAI GM SCANNER - IBB5 ===', '', 'Cua so nay bat tu tai ban moi. Khi hien chu XONG, lam tiep tren Chrome:', '',
  '  1. Mo trang  chrome://extensions', '  2. Bat "Che do danh cho nha phat trien" o goc phai tren.', '  3. Bam "Tai tien ich da giai nen", chon thu muc GMScanner nam canh file nay.', '',
  'KHONG xoa, KHONG doi cho thu muc GMScanner sau khi cai.', ''] });

export async function buildInstallers(root = path.resolve('public')) {
  const save = async (zip, name) => fs.writeFileSync(path.join(root, 'downloads', name), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
  const tz = new JSZip(), tzSrc = path.join(root, 'downloads/TheoDoiTopZalo');
  tz.file(START, TZ_BAT, opt);
  for (const f of ['cai-dat.ps1', 'theodoi-topzalo.ps1', 'troly-topzalo.ps1', 'GO-CAI-DAT.bat']) tz.file(TZ_DIR + '/' + f, fs.readFileSync(path.join(tzSrc, f)), opt);
  await save(tz, 'TheoDoiTopZalo.zip');

  const gm = new JSZip(), src = path.join(root, 'gm-update/latest'), info = JSON.parse(fs.readFileSync(path.join(src, 'update.json'), 'utf8'));
  gm.file(START, GM_BAT, opt);
  for (const f of info.files) {                      // đúng từng byte với bản đã phát (Git trên Windows có thể đổi xuống dòng)
    const sha = b => crypto.createHash('sha256').update(b).digest('hex');
    let buf = fs.readFileSync(path.join(src, f.path));
    if (sha(buf) !== f.sha256) buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    if (sha(buf) !== f.sha256) throw new Error('File không khớp bản đã phát: ' + f.path);
    gm.file('GMScanner/' + f.path, buf, opt);
  }
  await save(gm, 'QuetGoogleMaps.zip');
  return info.version;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log('Đã đóng gói 2 bộ cài, GM Scanner ' + await buildInstallers());
