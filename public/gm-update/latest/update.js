// Tự cập nhật GM Scanner (bản cài "giải nén") từ dashboard – không cần tải zip, giải nén, chép đè.
// Lần đầu nhân viên chọn thư mục cài GM Scanner 1 lần để Chrome cho phép ghi; các lần sau chỉ bấm "Cập nhật".
// An toàn: tải đủ mọi file thay đổi + kiểm tra SHA-256 trước, chỉ khi tất cả đúng mới ghi; ghi manifest.json sau cùng.
import { DASHBOARD_URL } from './config.js';

export const UPDATE_BASE = DASHBOARD_URL + '/gm-update/latest/';

export function newer(a, b) {             // a > b ?
  const x = String(a || '').split('.').map(Number), y = String(b || '').split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async buf => hex(await crypto.subtle.digest('SHA-256', buf));
export const safePath = p => typeof p === 'string' && /^[A-Za-z0-9_\-./]+$/.test(p) && !p.split('/').some(s => !s || s === '.' || s === '..');

export async function checkUpdate() {
  const r = await fetch(UPDATE_BASE + 'update.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('Không tải được thông tin bản mới.');
  const info = await r.json();
  const current = chrome.runtime.getManifest().version;
  // ready: chương trình tự cập nhật trên máy đã tải bản mới vào thư mục cài → chỉ còn bấm ⟳
  let disk = current;
  try { disk = (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version || current; } catch { /* giữ bản đang chạy */ }
  return { current, disk, ready: newer(disk, current), latest: info.version, notes: info.notes || '', available: newer(info.version, current), info };
}

// ---- nhớ thư mục cài (FileSystemDirectoryHandle lưu trong IndexedDB riêng) ----
function idb(mode, fn) {
  return new Promise((ok, bad) => {
    const o = indexedDB.open('gm-updater', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('kv');
    o.onerror = () => bad(o.error);
    o.onsuccess = () => { const tx = o.result.transaction('kv', mode); const req = fn(tx.objectStore('kv')); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => bad(tx.error); };
  });
}
const getDir = () => idb('readonly', s => s.get('dir')).catch(() => null);
const setDir = h => idb('readwrite', s => s.put(h, 'dir'));

async function readText(dir, name) {
  try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch { return null; }
}
// Đúng thư mục đang cài: manifest.json trong đó trùng tên + phiên bản với tiện ích đang chạy
async function isInstallDir(dir) {
  const t = await readText(dir, 'manifest.json');
  if (!t) return false;
  try { const m = JSON.parse(t), me = chrome.runtime.getManifest(); return m.name === me.name && m.version === me.version; } catch { return false; }
}
async function installDir(onStep) {
  let dir = await getDir();
  if (dir) {
    let p = await dir.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted') p = await dir.requestPermission({ mode: 'readwrite' });
    if (p === 'granted' && await isInstallDir(dir)) return dir;
  }
  onStep('Chọn thư mục đang cài GM Scanner (thư mục có file manifest.json) rồi bấm "Chọn thư mục" → "Cho phép"/"Lưu thay đổi".');
  dir = await window.showDirectoryPicker({ id: 'gm-scanner', mode: 'readwrite' });
  if (!await isInstallDir(dir)) throw new Error('Thư mục vừa chọn không phải thư mục đang cài GM Scanner (phải có manifest.json phiên bản ' + chrome.runtime.getManifest().version + '). Hãy chọn lại đúng thư mục.');
  await setDir(dir);
  return dir;
}
async function writeFile(root, path, buf) {
  const parts = path.split('/');
  let d = root;
  for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s, { create: true });
  const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
  await w.write(buf); await w.close();
}

// Gọi từ một lần bấm nút (Chrome yêu cầu thao tác người dùng để chọn thư mục / cấp quyền)
export async function applyUpdate(onStep = () => {}) {
  const { info, available, latest } = await checkUpdate();
  if (!available) return { ok: true, text: 'Đang dùng bản mới nhất.' };
  const files = (info.files || []).filter(f => safePath(f.path) && /^[0-9a-f]{64}$/.test(f.sha256));
  if (!files.length || !files.some(f => f.path === 'manifest.json')) throw new Error('Gói cập nhật không hợp lệ.');
  const dir = await installDir(onStep);
  // so với file đang có: chỉ tải file khác
  onStep('Đang kiểm tra file thay đổi…');
  const changed = [];
  for (const f of files) {
    let same = false;
    try { const r = await fetch(chrome.runtime.getURL(f.path), { cache: 'no-store' }); if (r.ok) same = await sha256(await r.arrayBuffer()) === f.sha256; } catch { /* file mới */ }
    if (!same) changed.push(f);
  }
  const blobs = [];
  for (let i = 0; i < changed.length; i++) {
    const f = changed[i];
    onStep(`Đang tải ${i + 1}/${changed.length}: ${f.path}`);
    const r = await fetch(UPDATE_BASE + f.path + '?v=' + encodeURIComponent(latest), { cache: 'no-store' });
    if (!r.ok) throw new Error('Không tải được ' + f.path + '. Thử lại sau ít phút.');
    const buf = await r.arrayBuffer();
    if (await sha256(buf) !== f.sha256) throw new Error('File ' + f.path + ' tải về không khớp (máy chủ đang cập nhật?). Thử lại sau ít phút – máy vẫn chạy bản cũ.');
    blobs.push([f.path, buf]);
  }
  // ghi: manifest.json sau cùng để nếu lỡ dừng giữa chừng Chrome vẫn thấy bản cũ
  blobs.sort((a, b) => (a[0] === 'manifest.json') - (b[0] === 'manifest.json'));
  for (let i = 0; i < blobs.length; i++) { onStep(`Đang ghi ${i + 1}/${blobs.length}`); await writeFile(dir, ...blobs[i]); }
  onStep(`Đã cập nhật lên ${latest}. GM Scanner tự khởi động lại…`);
  setTimeout(() => chrome.runtime.reload(), 800);
  return { ok: true, text: `Đã cập nhật lên ${latest} (${changed.length} file).` };
}
