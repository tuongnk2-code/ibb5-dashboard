// Điều khiển từ xa qua Telegram – AI Zalo Maps trên IBB5 Dashboard.
// Bot Telegram chung chạy trên dashboard. Máy này hỏi lệnh của ĐÚNG nhân viên sở hữu "mã kết nối" (lấy trên dashboard →
// Nhân sự số → AI Zalo Maps) qua hàm zm_poll của Supabase, làm xong gửi kết quả về dashboard để báo Telegram.
// Mặc định TẮT; bật trong trang quản lý (nút 📱 Telegram). Không cần cài máy chủ nào trên máy nhân viên.
import { db } from './db.js';
import { makeWorkbook, loadJobPlaces, dedupe } from './export.js';
import { ALL_KEYWORDS } from './data/keywords.js';
import { norm } from './util.js';
import { DASHBOARD_URL, SUPABASE_URL, SUPABASE_ANON } from './config.js';
import { templatesText, planOutreach, confirmOutreach, cancelOutreach, hasPendingOutreach, outreachSummary, setOutreachNotifier, setOutreachSync, syncDashboard, resyncOutreach, setOutreachDevice } from './outreach.js';

const PENDING_TTL = 10 * 60 * 1000;      // lệnh /quet chờ xác nhận tối đa 10 phút
const MAX_FILE = 3 * 1024 * 1024;        // gửi qua dashboard (Vercel) tối đa ~3 MB

let H = null;           // các hàm điều khiển do background.js truyền vào
let running = false;
let pending = null;     // phiên quét đang chờ /xacnhan
let heartbeat = null;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fmtN = (n) => Number(n || 0).toLocaleString('vi-VN');
const fmtTime = (t) => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

export async function getRemoteSettings() {
  const { remote } = await chrome.storage.local.get('remote');
  const r = { enabled: false, deviceKey: '', ...(remote || {}) };
  return r;
}

// Gửi kết quả / sự kiện / file / dữ liệu lên dashboard bằng mã kết nối của máy
export async function deviceCall(op, body, timeoutMs = 35000) {
  const s = await getRemoteSettings();
  if (!s.deviceKey) throw new Error('Chưa nhập mã kết nối AI Zalo Maps');
  const res = await fetch(DASHBOARD_URL + '/api/lead-warehouse?mode=device', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-device-key': s.deviceKey },
    body: JSON.stringify({ ...(body || {}), op }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Mã kết nối không hợp lệ hoặc đã bị gỡ');
  if (!res.ok) throw new Error(j.error || 'HTTP ' + res.status);
  return j;
}
// Giữ tên cũ cho các chỗ gọi sẵn có
const PATH_OP = { '/gm/event': 'event', '/gm/file': 'file', '/gm/dash': 'ingest', '/gm/result': 'result' };
const call = (path, body, timeoutMs) => deviceCall(PATH_OP[path] || path, body, timeoutMs);

async function pollOnce(status) {
  const s = await getRemoteSettings();
  const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/zm_poll', {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: SUPABASE_ANON },
    body: JSON.stringify({ p_key: s.deviceKey, p_status: status || {}, p_version: chrome.runtime.getManifest().version }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  if (j && j.error === 'key') throw new Error('Mã kết nối không hợp lệ hoặc đã bị gỡ');
  return j || {};
}

let lastStateText = '';
async function setState(ok, text) {
  if (text === lastStateText) return;
  lastStateText = text;
  await chrome.storage.local.set({ remoteState: { ok, text, at: Date.now() } });
}

// ---------- Vòng hỏi lệnh ----------
export function initRemote(hooks) {
  H = hooks;
  // phản hồi của KHTN / đối tác từ Chốt Care => báo ngay về Telegram
  setOutreachNotifier((text, o) => call('/gm/event', { kind: (o && o.kind) || 'reply', text, log: o && o.log }, 15000).catch(() => {}));
  // chiến dịch + phản hồi => IBB5 Dashboard (tổng đài giữ khóa riêng, extension không giữ khóa nào)
  setOutreachSync((payload) => call('/gm/dash', payload, 45000));
  setOutreachDevice({ api: deviceCall });
  setTimeout(() => syncDashboard().catch(() => {}), 20000);
  ensureRemote();
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.remote) ensureRemote(); });
}

export async function ensureRemote() {
  if (running || !H) return;
  const s = await getRemoteSettings();
  if (!s.enabled || !s.deviceKey) { await setState(false, s.enabled ? 'Chưa nhập mã kết nối' : 'Đang tắt'); return; }
  running = true;
  // giữ service worker thức trong lúc chờ lệnh (gọi API của Chrome định kỳ)
  heartbeat = setInterval(() => chrome.runtime.getPlatformInfo().catch(() => {}), 20000);
  loop().catch(() => {}).finally(() => { running = false; clearInterval(heartbeat); heartbeat = null; });
}

// Hỏi lệnh: 3 giây/lần trong 2 phút sau lệnh gần nhất, bình thường 10 giây/lần (giữ dung lượng Supabase thấp).
let lastCmdAt = 0;
let greeted = '';
async function loop() {
  let fails = 0;
  for (;;) {
    const s = await getRemoteSettings();
    if (!s.enabled || !s.deviceKey) { await setState(false, 'Đang tắt'); return; }
    try {
      const r = await pollOnce(brief());
      fails = 0;
      if (r.tool) setOutreachDevice({ tool: r.tool, connected: true });
      if (greeted !== s.deviceKey) {
        greeted = s.deviceKey;
        const h = await deviceCall('hello', {}, 15000).catch(() => null);
        if (h) { await chrome.storage.local.set({ remoteOwner: { name: h.name, acc: h.acc, role: h.role || '', telegram: h.telegram } }); setOutreachDevice({ role: h.role || '' }); }
        uploadScans().catch(() => {});      // gửi bù khu vực các phiên quét cũ lên bản đồ nhiệt
      }
      const { remoteOwner } = await chrome.storage.local.get('remoteOwner');
      await setState(true, 'Đã kết nối AI Zalo Maps' + (remoteOwner && remoteOwner.name ? ' – ' + remoteOwner.name : '') + (r.tool === 'top_zalo' ? ' · gửi bằng Top Zalo' : ' · gửi bằng Chốt Care'));
      if (r.cmd) { lastCmdAt = Date.now(); handle(r.cmd); } // không chờ: lệnh dài không làm nghẽn vòng hỏi
      await sleep(Date.now() - lastCmdAt < 120000 ? 3000 : 10000);
    } catch (e) {
      fails++;
      if (/Mã kết nối/.test(e && e.message)) greeted = '';
      await setState(false, 'Không kết nối được AI Zalo Maps (' + (e && e.message || e) + ')');
      await sleep(Math.min(30000, 3000 * fails));
    }
  }
}

function brief() {
  const j = H.getJob();
  return j ? { id: j.id, status: j.status, done: j.done, total: j.total, places: j.places } : null;
}

// Đang có việc dở (lệnh Telegram, kế hoạch chờ /xacnhan, vừa ra lệnh xong): chưa được tự nâng cấp
let inflight = 0;
export const remoteBusy = () => inflight > 0 || Date.now() - lastCmdAt < 120000 || (!!pending && Date.now() - pending.at < PENDING_TTL) || hasPendingOutreach();
async function handle(cmd) {
  inflight++;
  try { await handleCmd(cmd); } finally { inflight--; }
}
async function handleCmd(cmd) {
  let result;
  try { result = await run(cmd.type, cmd.args || {}); }
  catch (e) { result = { ok: false, text: '⚠️ ' + (e && e.message || e) }; }
  try { await deviceCall('result', { id: cmd.id, result }, 30000); } catch { /* dashboard không nhận: người dùng gõ lại */ }
}

// ---------- Lệnh ----------
let quietUntil = 0;   // vừa đổi trạng thái theo lệnh Telegram => không báo trùng
async function run(type, args) {
  if (['pause', 'resume', 'stop', 'confirm'].includes(type)) quietUntil = Date.now() + 8000;
  await H.loadJob();
  const job = H.getJob();
  switch (type) {
    case 'status': return { ok: true, text: statusText() };
    case 'pause':
      if (!job || job.status !== 'running') return { ok: false, text: 'Không có phiên nào đang chạy.\n\n' + statusText() };
      await H.pause('Đã tạm dừng từ Telegram.');
      return { ok: true, text: '⏸ Đã tạm dừng.\n\n' + statusText() };
    case 'resume':
      if (!job) return { ok: false, text: 'Chưa có phiên quét nào.' };
      if (job.status === 'running') return { ok: true, text: 'Phiên đang chạy rồi.\n\n' + statusText() };
      if (job.status === 'done') return { ok: false, text: 'Phiên gần nhất đã hoàn tất. Gõ /quet để tạo phiên mới.' };
      await H.resume();
      return { ok: true, text: '▶️ Đã chạy tiếp.\n\n' + statusText() };
    case 'stop':
      if (!job || ['done', 'stopped'].includes(job.status)) return { ok: false, text: 'Không có phiên nào đang chạy hoặc tạm dừng.' };
      await H.stop();
      return { ok: true, text: '⏹ Đã dừng và đóng các cửa sổ quét. Dữ liệu vẫn giữ trong Lịch sử.\n\n' + statusText() };
    case 'plan': return plan(String(args.text || ''));
    case 'confirm': return hasPendingOutreach() ? confirmOutreach() : confirm();
    case 'templates': return { ok: true, text: await templatesText() };
    case 'outreach': return planOutreach(String(args.text || ''), await recentJobs(20), Array.isArray(args.kho) ? args.kho : null, args.sheet && Array.isArray(args.sheet.rows) ? args.sheet : null);
    case 'replies': return { ok: true, text: await outreachSummary() };
    case 'cancel':
      if (cancelOutreach()) return { ok: true, text: 'Đã hủy lệnh gửi đang chờ.' };
      if (!pending) return { ok: true, text: 'Không có lệnh quét nào đang chờ.' };
      pending = null;
      return { ok: true, text: 'Đã hủy lệnh quét đang chờ.' };
    case 'history': return { ok: true, text: await historyText() };
    case 'export': return exportToTelegram(args.n);
    case 'lookup': return lookup(args.items || []);
    case 'rescan': {                       // Bot Kiểm duyệt: quét lại phần thiếu của phiên vừa xong
      const r = await H.rescan(String(args.jobId || ''));
      if (r.ok) await forgetSent(args.jobId);   // quét xong gửi lại bản đồ nhiệt với số liệu mới
      return { ok: !!r.ok, skip: !!r.skip, complete: !!r.complete, text: r.text || '' };
    }
    case 'resync': return resyncOutreach(String(args.campaignId || ''));   // Bot Kiểm duyệt: đồng bộ lại số liệu, không gửi tin
    case 'focus':
      await H.focus();
      return { ok: true, text: 'Đã đưa các cửa sổ quét lên trước trên máy tính.' };
    default: return { ok: false, text: 'GM Scanner chưa hỗ trợ lệnh: ' + type };
  }
}

const STATUS = {
  running: '▶️ Đang quét', paused: '⏸ Tạm dừng', captcha: '⚠️ Gặp captcha — cần xác minh trên máy',
  done: '✅ Hoàn tất', stopped: '⏹ Đã dừng',
};
function fmtDur(ms) {
  const sec = Math.round(ms / 1000);
  if (!isFinite(sec) || sec <= 0) return '–';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  if (h >= 48) return `${Math.round(h / 24)} ngày`;
  if (h) return `${h} giờ ${m} phút`;
  return `${Math.max(1, m)} phút`;
}
function areaText(cfg) {
  return (cfg.area || []).map(p => p.s + (p.wards.length <= 4 ? ': ' + p.wards.map(w => w.n).join(', ') : ` (${p.wards.length} xã/phường)`)).join(' | ');
}
function statusText() {
  const snap = H.snapshot();
  const j = snap.job;
  if (!j) return '📍 GM Scanner: chưa có phiên quét nào.';
  const runMs = (j.runMs || 0) + (j.runSince ? Date.now() - j.runSince : 0);
  const pct = j.total ? Math.floor(j.done / j.total * 100) : 0;
  const lines = [
    `📍 GM Scanner — ${STATUS[j.status] || j.status}`,
    `Từ khóa: ${(j.config.keywords || []).map(k => k.label).join(', ')}`,
    `Địa bàn: ${areaText(j.config)}`,
    `Tiến độ: ${fmtN(j.done)}/${fmtN(j.total)} lượt tìm (${pct}%)`,
    `Địa điểm: ${fmtN(j.places)}${j.errors ? ` · lỗi ${fmtN(j.errors)}` : ''}`,
    `Thời gian chạy: ${fmtDur(runMs)}`,
  ];
  if (j.status === 'running' && j.done > 0 && j.total > j.done) {
    lines.push(`Ước tính còn: ${fmtDur(runMs / j.done * (j.total - j.done))}`);
  }
  const cur = Object.values(snap.current || {}).filter(Boolean);
  if (j.status === 'running' && cur.length) lines.push(`Đang tìm: ${cur.slice(0, 3).join(' · ')}`);
  const logs = (snap.log || []).slice(-2);
  if (logs.length) lines.push('Nhật ký: ' + logs.join('\n'));
  if (j.status === 'captcha') lines.push('→ Xác minh captcha trên máy rồi gõ /tieptuc');
  if (j.status === 'done') lines.push('→ Gõ /xuat để nhận file Excel');
  return lines.join('\n');
}

// Tra Google Maps theo tên doanh nghiệp mới, gửi kết quả về dashboard từng đợt 5 DN
async function lookup(items) {
  items = items.filter(x => x && x.id && x.q).slice(0, 40);
  if (!items.length) return { ok: false, text: 'Không có doanh nghiệp nào cần tra.' };
  let found = 0;
  const r = await H.lookup(items, async (batch) => { const j = await deviceCall('lookup', { results: batch }, 30000); found += j.found || 0; });
  const lines = [`🔎 Tra Google Maps xong ${fmtN(r.results.length)}/${fmtN(items.length)} doanh nghiệp mới`, `• Tìm thấy khớp tên: ${fmtN(found)}`, `• Có SĐT: ${fmtN(r.results.filter(x => x.place && x.place.phone).length)} (dashboard chỉ nhận số của địa điểm khớp tên)`];
  if (r.blocked) lines.push('⚠️ Google yêu cầu xác minh (captcha), đã dừng giữa chừng. Xác minh trên máy rồi bấm tra lại.');
  lines.push('Xem kết quả: Dashboard → Kênh khai thác → Doanh nghiệp mới.');
  return { ok: !r.blocked, text: lines.join('\n') };
}

async function recentJobs(limit = 8) {
  const all = await db.getAll('jobs');
  return all.filter(j => j && j.config).sort((a, b) => (b.startedAt || b.id) - (a.startedAt || a.id)).slice(0, limit);
}
async function historyText() {
  const list = await recentJobs();
  if (!list.length) return 'Chưa có phiên quét nào trong Lịch sử.';
  return ['🗂 Các phiên gần đây (số đầu dòng dùng cho /xuat):',
    ...list.map((j, i) => `${i + 1}. ${fmtTime(j.startedAt || j.id)} · ${(j.config.keywords || []).map(k => k.label).join(', ')} · ${(j.config.area || []).map(p => p.s).join(', ')} · ${STATUS[j.status] || j.status} · ${fmtN(j.places)} địa điểm`),
    '', 'Ví dụ: /xuat 2 để nhận file của phiên số 2.'].join('\n');
}

// ---------- Xuất Excel gửi vào Telegram ----------
function toBase64(buf) {
  const u8 = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
async function exportToTelegram(n) {
  const list = await recentJobs(20);
  const idx = Math.max(1, parseInt(n, 10) || 1) - 1;
  const job = list[idx];
  if (!job) return { ok: false, text: 'Không tìm thấy phiên số ' + (idx + 1) + '. Gõ /lichsu để xem danh sách.' };
  const places = await loadJobPlaces(job.id);
  if (!places.length) return { ok: false, text: 'Phiên này chưa có dữ liệu để xuất.' };
  const r = await makeWorkbook(places, job);
  if (r.blob.size > MAX_FILE) return { ok: false, text: `File ${(r.blob.size / 1048576).toFixed(1)} MB, quá lớn để gửi qua Telegram (tối đa 3 MB). Hãy mở GM Scanner trên máy để xuất.` };
  const caption = `${r.name}\n${fmtN(r.count)} địa điểm sau lọc trùng` + (r.outside ? ` · đã bỏ ${fmtN(r.outside)} điểm ngoài địa bàn` : '');
  await call('/gm/file', { name: r.name, base64: toBase64(await r.blob.arrayBuffer()), caption }, 100000);
  return { ok: true, text: `📎 Đã gửi file ${r.name} (${fmtN(r.count)} địa điểm).` };
}

// ---------- /quet: hiểu câu lệnh tự nhiên, dựng phiên quét, chờ xác nhận ----------
// Gõ các cụm cách nhau bằng dấu phẩy, thứ tự tùy ý, có dấu hay không dấu đều được:
//   /quet quán spa, đường Núi Thành, Đà Nẵng
//   /quet cà phê, tạp hóa, hải châu, thanh khê
//   /quet nha khoa, đà nẵng            (cả tỉnh)
// Mỗi cụm được xếp vào: tỉnh/thành · tuyến đường (bắt đầu bằng "đường"/"phố") · xã/phường (kể cả tên quận cũ) · từ khóa.
let PROVINCES = null;
async function provinces() {
  if (!PROVINCES) PROVINCES = await (await fetch(chrome.runtime.getURL('data/provinces.json'))).json();
  return PROVINCES;
}
const DEFAULT_PROVINCE = 'da nang';   // không nêu tỉnh thì hiểu là Đà Nẵng
const ALIAS = {
  'hcm': 'ho chi minh', 'tphcm': 'ho chi minh', 'tp hcm': 'ho chi minh', 'sai gon': 'ho chi minh', 'sg': 'ho chi minh',
  'hn': 'ha noi', 'dn': 'da nang', 'dng': 'da nang', 'hp': 'hai phong', 'ct': 'can tho',
};
const provKey = (s) => { const k = s.replace(/^(thanh pho|tinh|tp)\s+/, ''); return ALIAS[k] || k; };
const wardKey = (s) => s.replace(/^(phuong|xa|dac khu|p|quan|huyen|thi xa|q)\s+/, '');
const titleCase = (s) => s.replace(/\s+/g, ' ').trim().split(' ').map(w => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1)).join(' ');

function provinceExact(list, k) {
  const key = provKey(k);
  return list.find(p => norm(p.s) === key || norm(p.n).replace(/^(thanh pho|tinh)\s+/, '') === key) || null;
}
function wardsExact(p, k) {
  const key = wardKey(k);
  return key ? p.w.filter(w => wardKey(norm(w.n)) === key) : [];
}

const kwIndex = new Map(ALL_KEYWORDS.map(k => [norm(k.k), k]));
// Chỉ mục mờ: bỏ chữ cái lặp (caffe = cafe, coffee = cofe) và tính cả từ đồng nghĩa (cafe, coffee -> quán cà phê)
const fuzzy = (s) => norm(s).replace(/([a-z])\1+/g, '$1');
const fuzzyIndex = new Map();
for (const k of ALL_KEYWORDS) for (const v of [k.k, ...k.syn]) if (!fuzzyIndex.has(fuzzy(v))) fuzzyIndex.set(fuzzy(v), k);
function knownKeyword(k) {
  const bare = k.replace(/^(quan|tiem|cua hang|cho|dich vu|tim)\s+/, '');   // "quán spa" -> "spa"
  for (const c of [k, bare, 'quan ' + bare, 'tiem ' + bare, 'cua hang ' + bare]) {   // "cà phê" -> "quán cà phê"
    if (kwIndex.has(c)) return kwIndex.get(c);
    if (fuzzyIndex.has(fuzzy(c))) return fuzzyIndex.get(fuzzy(c));
  }
  return null;
}
function queriesFor(label, syn) {
  const known = kwIndex.get(norm(label));
  const list = [known ? known.k : label];
  if (syn && known) for (const s of known.syn) if (!list.some(x => norm(x) === norm(s))) list.push(s);
  return list;
}

const USAGE = [
  'Cách gõ: /quet <các cụm cách nhau bằng dấu phẩy> — hệ thống tự hiểu cụm nào là ngành nghề, phường/xã, đường, tỉnh.',
  'Ví dụ:',
  '/quet quán spa, đường Núi Thành, Đà Nẵng',
  '/quet cà phê, tạp hóa, Hải Châu, Thanh Khê',
  '/quet nha khoa, Đà Nẵng   (cả tỉnh/thành)',
  '(Không nêu tỉnh thì hiểu là Đà Nẵng. Gõ không dấu cũng được.)',
].join('\n');

// Phân loại các cụm -> { keywords[], area[], streets[], notes[], problems[] }
async function understand(text) {
  const list = await provinces();
  const parts = text.split(/[,;|\n]+/).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const provs = [], streets = [], wardQ = [], rest = [], notes = [], problems = [];

  for (const t of parts) {
    const k = norm(t);
    if (!k) continue;
    const st = t.match(/^\s*(đường|duong|đ\.|d\.|phố|pho|tuyến đường|tuyen duong)\s+(.+)$/i);
    if (st) { streets.push(titleCase(st[2])); continue; }
    const p = provinceExact(list, k);
    if (p) { if (!provs.includes(p)) provs.push(p); continue; }
    if (/^(phuong|xa|dac khu|p|q|huyen|thi xa)\s+/.test(k)) { wardQ.push({ t, k, forced: true }); continue; }
    rest.push({ t, k });
  }

  // Cụm còn lại: từ khóa đã biết -> ngành nghề; trùng tên xã/phường -> địa bàn; còn lại coi là ngành nghề
  const wardPool = provs.length ? provs : list;
  const keywords = [];
  for (const r of rest) {
    const kw = knownKeyword(r.k);
    if (kw) { keywords.push(kw.k); continue; }
    if (wardPool.some(p => wardsExact(p, r.k).length)) { wardQ.push({ ...r, forced: false }); continue; }
    keywords.push(r.t.replace(/^(quán|quan|tìm|tim)\s+(?=\S)/i, (m) => /^qu/i.test(m) ? m : ''));
  }

  // Xác định tỉnh cho xã/phường + đường khi chưa nêu tỉnh
  if (!provs.length && (wardQ.length || streets.length)) {
    const hits = new Set();
    for (const w of wardQ) for (const p of list) if (wardsExact(p, w.k).length) hits.add(p);
    const def = list.find(p => norm(p.s) === DEFAULT_PROVINCE);
    if (hits.size === 1) provs.push([...hits][0]);
    else if (hits.has(def) || !hits.size) { provs.push(def); notes.push(`Không nêu tỉnh/thành nên hiểu là ${def.s}.`); }
    else problems.push(`"${wardQ.map(w => w.t).join(', ')}" có ở nhiều tỉnh (${[...hits].slice(0, 4).map(p => p.s).join(', ')}). Thêm tên tỉnh, vd: , Đà Nẵng`);
  }
  if (!provs.length && !problems.length) {
    problems.push('Chưa có địa bàn (tỉnh, phường/xã hoặc tuyến đường).');
  }

  // Dựng danh sách địa bàn
  const area = [];
  const add = (p, w) => {
    let a = area.find(x => x.c === p.c);
    if (!a) { a = { c: p.c, s: p.s, n: p.n, wards: [] }; area.push(a); }
    if (!a.wards.some(x => x.c === w.c)) a.wards.push(w);
  };
  for (const w of wardQ) {
    let found = [];
    for (const p of provs) for (const x of wardsExact(p, w.k)) found.push([p, x]);
    if (!found.length && w.forced) {
      // gõ "phường An" => tìm theo đầu chữ
      const key = wardKey(w.k);
      for (const p of provs) for (const x of p.w) if ((' ' + norm(x.n)).includes(' ' + key)) found.push([p, x]);
      if (found.length > 3) { problems.push(`"${w.t}" khớp ${found.length} nơi (${found.slice(0, 4).map(f => f[1].n).join(', ')}…), ghi rõ hơn.`); continue; }
    }
    if (!found.length) { problems.push(`Không tìm thấy xã/phường "${w.t}" ở ${provs.map(p => p.s).join(', ')}.`); continue; }
    for (const [p, x] of found) add(p, { c: x.c, n: x.n });
  }
  for (const s of streets) {
    for (const p of provs) add(p, { c: 'st:' + norm(s).replace(/\s+/g, '-'), n: 'đường ' + s, street: s });
  }
  // Chỉ nêu tỉnh => cả tỉnh
  if (!wardQ.length && !streets.length) for (const p of provs) for (const x of p.w) add(p, { c: x.c, n: x.n });

  if (!keywords.length) problems.push('Chưa có ngành nghề cần quét (vd: spa, cà phê, tạp hóa...).');
  return { keywords: [...new Set(keywords)], area, streets, notes, problems };
}

async function plan(text) {
  if (!text.trim()) return { ok: false, text: USAGE };
  const u = await understand(text);
  if (u.problems.length) return { ok: false, text: '⚠️ ' + u.problems.join('\n⚠️ ') + '\n\n' + USAGE };

  const { ui: saved } = await chrome.storage.local.get('ui');
  const ui = { syn: true, conc: 3, mode: 'full', sd: [2, 4], pd: [0.3, 0.8], split: 'keyword', summary: true, win: 'multi', onlyArea: true, ...(saved || {}) };
  const { lastScreen } = await chrome.storage.local.get('lastScreen');
  const prev = H.getJob();
  const config = {
    keywords: u.keywords.map(label => ({ label: (kwIndex.get(norm(label)) || { k: label }).k, queries: queriesFor(label, ui.syn) })),
    area: u.area, concurrency: ui.conc, mode: ui.mode, windowMode: ui.win,
    searchDelay: ui.sd, placeDelay: ui.pd,
    splitBy: ui.split, summarySheet: ui.summary,
    // quét theo đường: luôn lọc, chỉ giữ địa điểm có địa chỉ nằm trên tuyến đường đó
    onlyArea: u.streets.length ? true : ui.onlyArea !== false,
    screen: lastScreen || (prev && prev.config && prev.config.screen) || { w: 1600, h: 900, left: 0, top: 0 },
    source: 'telegram',
  };
  const wards = config.area.reduce((a, p) => a + p.wards.length, 0);
  const queries = config.keywords.reduce((a, k) => a + k.queries.length, 0);
  const tasks = wards * queries;
  const per = 22 + (ui.sd[0] + ui.sd[1]) / 2 + (ui.mode === 'full' ? 20 * (1.5 + (ui.pd[0] + ui.pd[1]) / 2) : 0);
  const sec = tasks * per / (ui.win === 'single' ? 1 : ui.conc);
  pending = { config, at: Date.now() };

  const realWards = config.area.reduce((a, p) => a + p.wards.filter(w => !w.street).length, 0);
  const lines = [
    '🧭 Em hiểu là:',
    `• Ngành nghề: ${config.keywords.map(k => k.label + (k.queries.length > 1 ? ` (+${k.queries.length - 1} từ đồng nghĩa)` : '')).join(', ')}`,
    `• Địa bàn: ${areaText(config)}`,
  ];
  if (u.streets.length) lines.push(`• Tuyến đường: chỉ giữ địa điểm có địa chỉ trên ${u.streets.map(s => 'đường ' + s).join(', ')}`);
  for (const n of u.notes) lines.push('• ' + n);
  lines.push(
    `• Khối lượng: ${fmtN(tasks)} lượt tìm (${realWards ? fmtN(realWards) + ' xã/phường' : ''}${realWards && u.streets.length ? ' + ' : ''}${u.streets.length ? u.streets.length + ' tuyến đường' : ''} × ${queries} câu tìm)`,
    `• Ước tính: ≈ ${fmtDur(sec * 1000)} với ${ui.conc} ${ui.win === 'single' ? 'tab (1 cửa sổ)' : 'cửa sổ'}`,
  );
  const j = prev;
  if (j && j.status === 'running') lines.push('', '⚠️ Đang có phiên chạy. Gõ /dung trước rồi mới /xacnhan.');
  else if (j && ['paused', 'captcha'].includes(j.status) && j.total > j.done) {
    lines.push('', `⚠️ Phiên trước còn ${fmtN(j.total - j.done)} lượt chưa xong; bắt đầu phiên mới thì phiên đó dừng hẳn (dữ liệu vẫn giữ).`);
  }
  lines.push('', 'Đúng thì bấm /xacnhan để chạy, sai thì /huy và gõ lại.');
  return { ok: true, text: lines.join('\n') };
}

async function confirm() {
  if (!pending || Date.now() - pending.at > PENDING_TTL) { pending = null; return { ok: false, text: 'Không có lệnh quét nào đang chờ (hoặc đã quá 10 phút). Gõ lại /quet.' }; }
  const config = pending.config;
  pending = null;
  await H.startJob(config);
  return { ok: true, text: '🚀 Đã bắt đầu quét. Cửa sổ Google Maps đang mở trên máy.\n\n' + statusText() };
}

// ---------- Báo sự kiện chủ động ----------
// background.js gọi mỗi lần lưu phiên; chỉ báo khi trạng thái đổi.
const lastSeen = {};
export async function remoteOnJob(job) {
  if (!job || !job.id) return;
  const prev = lastSeen[job.id];
  lastSeen[job.id] = job.status;
  if (prev === undefined || prev === job.status) return;
  if (Date.now() < quietUntil && !['done', 'captcha'].includes(job.status)) return;
  const s = await getRemoteSettings();
  if (!s.enabled || !s.deviceKey) return;
  let text = '';
  if (['done', 'stopped'].includes(job.status)) setTimeout(() => uploadScans().catch(() => {}), 3000);
  if (job.status === 'done') text = '✅ GM Scanner quét xong\n\n' + statusText();
  else if (job.status === 'captcha') text = '⚠️ Google yêu cầu xác minh (captcha), đã tạm dừng.\nXác minh trong cửa sổ quét trên máy rồi gõ /tieptuc.';
  else if (job.status === 'paused' && prev === 'running') text = '⏸ Phiên quét đã tạm dừng.\n\n' + statusText();
  else if (job.status === 'stopped') text = '⏹ Phiên quét đã dừng.';
  if (!text) return;
  const scan = ['done', 'stopped'].includes(job.status) ? await scanFacts(job).catch(() => undefined) : undefined;
  call('/gm/event', { kind: job.status, text, scan, log: job.status === 'done' ? `Quét xong ${fmtN(job.places)} địa điểm` : undefined }, 15000).catch(() => {});
}

// Số liệu phiên cho Bot Kiểm duyệt trên dashboard (không có tên / SĐT địa điểm)
async function scanFacts(job) {
  const places = await loadJobPlaces(job.id);
  return { jobId: String(job.id), done: job.done || 0, total: job.total || 0, errors: job.errors || 0, incomplete: job.incomplete || 0, places: job.places || 0,
    outside: places.filter(p => p.inArea === false).length, inside: places.filter(p => p.inArea !== false).length,
    area: areaText(job.config || {}), source: (job.config && job.config.source) || 'app' };
}
async function forgetSent(jobId) {
  const { scansSent = {} } = await chrome.storage.local.get('scansSent');
  for (const k of Object.keys(scansSent)) scansSent[k] = scansSent[k].filter(x => x !== String(jobId));
  await chrome.storage.local.set({ scansSent });
}

async function shortHash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b).slice(0, 6)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// ---------- Bản đồ nhiệt: gửi toạ độ các điểm đã quét lên dashboard ----------
// Chỉ gửi toạ độ (làm tròn ~10 m), từ khóa, địa bàn và số lượng – không gửi tên/SĐT địa điểm.
let uploading = false;
export async function uploadScans() {
  if (uploading) return; uploading = true;
  try {
    const s = await getRemoteSettings();
    if (!s.enabled || !s.deviceKey) return;
    const tag = 'v2:' + s.deviceKey.slice(-12);   // v2: gửi lại cả phiên cũ kèm mã nhận dạng để đếm trùng
    const { scansSent = {} } = await chrome.storage.local.get('scansSent');
    const sent = scansSent[tag] || [];
    const all = await db.getAll('jobs');
    const jobs = all.filter(j => j && j.config && ['done', 'stopped'].includes(j.status) && (j.places || 0) > 0
      && Date.now() - (j.startedAt || j.id) < 90 * 86400e3 && !sent.includes(String(j.id)))
      .sort((a, b) => (a.startedAt || a.id) - (b.startedAt || b.id)).slice(-30);
    for (const j of jobs) {
      const places = dedupe(await loadJobPlaces(j.id));
      // Mỗi địa điểm: [vĩ độ, kinh độ, mã địa điểm, mã SĐT]. Mã là SHA-256 rút gọn (không đảo ngược được),
      // dashboard chỉ dùng để đếm data trùng giữa các nhân sự – không gửi tên, địa chỉ, SĐT.
      const points = [];
      for (const p of places) {
        const ok = p.lat != null && p.lng != null && isFinite(p.lat) && isFinite(p.lng);
        const pk = await shortHash('p|' + (p.id || p.key || norm(p.name || '') + '|' + norm(p.address || '')));
        const phone = String(p.phone || '').replace(/\D/g, '').replace(/^84/, '0');
        points.push([ok ? +p.lat.toFixed(4) : null, ok ? +p.lng.toFixed(4) : null, pk, phone.length >= 9 ? await shortHash('t|' + phone) : '']);
        if (points.length >= 20000) break;
      }
      const cfg = j.config;
      await deviceCall('scan', {
        jobId: String(j.id),
        keywords: (cfg.keywords || []).map(k => k.label).join(', '),
        area: areaText(cfg),
        street: (cfg.area || []).flatMap(p => (p.wards || []).filter(w => w.street).map(w => w.street)).join(', '),
        provinces: (cfg.area || []).map(p => p.s),
        wards: (cfg.area || []).flatMap(p => (p.wards || []).map(w => w.n)).slice(0, 300),
        places: places.length, phones: places.filter(p => p.phone).length, points,
        startedAt: j.startedAt || j.id, finishedAt: j.finishedAt || j.startedAt || j.id,
      }, 60000);
      sent.push(String(j.id));
      scansSent[tag] = sent.slice(-500);
      await chrome.storage.local.set({ scansSent });
    }
  } finally { uploading = false; }
}

export const __test = { understand }; // dùng cho kiểm thử
