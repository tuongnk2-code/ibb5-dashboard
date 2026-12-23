// Đưa bản GM Scanner mới lên dashboard để các máy bấm "Cập nhật" là xong.
// Cách dùng:  node scripts/publish-gm-update.mjs "C:/Users/ADMIN/Downloads/gmaps-scraper" "Ghi chú bản mới"
// Sau đó build, commit, push như thường; Vercel phục vụ tại /gm-update/latest/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JSZip from 'jszip';

const src = path.resolve(process.argv[2] || 'C:/Users/ADMIN/Downloads/gmaps-scraper');
const notes = String(process.argv[3] || '').slice(0, 300);
const out = path.resolve('public/gm-update/latest');
const SKIP = /(^|\/)(\.git|apps-script|node_modules)(\/|$)|\.bak|\.md$|(^|\/)_xem|\.zip$|(^|\/)\.DS_Store$/i;

const manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name), rel = path.relative(src, abs).split(path.sep).join('/');
    if (SKIP.test(rel)) continue;
    if (e.isDirectory()) walk(abs);
    else if (/^[A-Za-z0-9_\-./]+$/.test(rel)) files.push(rel);
    else throw new Error('Tên file không hợp lệ cho cập nhật: ' + rel);
  }
})(src);

fs.rmSync(out, { recursive: true, force: true });
const list = [], zip = new JSZip(), date = new Date('2026-01-01T00:00:00Z');   // bộ cài cho máy mới: cùng bản với gói cập nhật
for (const rel of files.sort()) {
  let buf = fs.readFileSync(path.join(src, rel));
  // chuẩn hóa xuống dòng LF cho file chữ: Git trên Windows tự đổi CRLF, làm lệch mã kiểm tra
  if (/\.(js|mjs|json|html|css|txt)$/i.test(rel)) buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
  fs.writeFileSync(path.join(out, rel), buf);
  zip.file('GMScanner/' + rel, buf, { date, createFolders: false });
  list.push({ path: rel, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
}
// danh sách dạng chữ cho file cập nhật bấm đúp (Windows .bat / Mac .command): "sha256 đường-dẫn"
fs.writeFileSync(path.join(out, 'files.txt'), ['version ' + manifest.version, ...list.map(f => f.sha256 + ' ' + f.path)].join('\n') + '\n');
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify({ version: manifest.version, name: manifest.name, notes, publishedAt: new Date().toISOString(), files: list }, null, 1));
fs.writeFileSync(path.resolve('public/downloads/QuetGoogleMaps.zip'), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } }));
console.log(`GM Scanner ${manifest.version}: ${list.length} file, ${(list.reduce((s, f) => s + f.size, 0) / 1048576).toFixed(1)} MB → ${out}`);
