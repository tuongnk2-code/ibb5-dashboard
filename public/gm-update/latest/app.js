// Trang quản lý: thanh menu, đăng nhập, Dữ liệu, Lịch sử, Cấp tài khoản.
import { getLicense, login, logout, verifyLicense, getMachineId, getApiUrl, setApiUrl, adminApi, adminJobs, ROLE_LABEL } from './auth.js';
import { db } from './db.js';
import { exportJob, exportMerged, loadJobPlaces } from './export.js';
import { classifyPlace, SEGMENT_TEXT } from './classify.js';
import { APP_NAME, APP_SUB } from './config.js';
import './sidepanel.js'; // phần Quét Maps (tự khởi động)
import './remote-ui.js'; // nút 📱 Telegram (điều khiển từ xa)
import { checkUpdate, newer } from './update.js';
import { deviceCall } from './remote.js';

// ================= CẬP NHẬT BẢN MỚI (1 nút) =================
let updMsgTimer = null, updReady = false, updBoss = null;   // updBoss: Trưởng phòng đang có bản chờ duyệt / theo dõi cả phòng
function updMsg(text, err) {
  let el = document.querySelector('.gm-upd-msg');
  if (!el) { el = document.createElement('div'); el.className = 'gm-upd-msg'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text; el.classList.toggle('err', !!err); el.hidden = !text;
  clearTimeout(updMsgTimer); if (err) updMsgTimer = setTimeout(() => { el.hidden = true; }, 15000);
}
async function refreshUpdate() {
  const btn = document.getElementById('gmUpdate');
  if (!btn) return;
  try {
    const u = await checkUpdate();
    btn.classList.toggle('hidden', !u.available);
    updReady = u.ready;
    btn.textContent = u.ready ? '⟳ Nâng cấp ' + u.disk : '⬆ Có bản ' + u.latest;
    btn.title = 'Đang dùng ' + u.current + '. Bấm để cập nhật lên ' + u.latest + (u.notes ? ': ' + u.notes : '');
    const { remoteOwner, relInfo } = await chrome.storage.local.get(['remoteOwner', 'relInfo']);
    updBoss = null;
    if (remoteOwner && remoteOwner.role === 'manager' && relInfo) {
      const approved = !newer(u.latest, relInfo.release || '0');
      if (!approved && (u.ready ? u.disk : u.current) === u.latest) {
        updBoss = { act: u.ready ? 'reload' : 'send', v: u.latest };
        btn.textContent = '⟳ Nâng cấp cả phòng ' + u.latest;
      } else if (approved && !u.available && relInfo.behind.length) {
        updBoss = { act: 'list', v: relInfo.release };
        btn.textContent = `⏳ ${relInfo.done}/${relInfo.total} máy đã lên ${relInfo.release}`;
      }
      if (updBoss) { btn.classList.remove('hidden'); btn.title = 'Các máy nhân viên tự lên khi rảnh, máy đang tắt sẽ lên khi mở lại.'; }
    }
  } catch (e) { /* mất mạng – thử lại lần sau */ }
}
async function bossClick() {
  if (updBoss.act === 'reload') { await chrome.storage.local.set({ pendingRelease: updBoss.v }); return false; }   // máy này lên trước, ổn mới phát lệnh (release.js)
  if (updBoss.act === 'send') updMsg('Đang phát lệnh nâng cấp cho cả phòng…');
  const r = await deviceCall('release', updBoss.act === 'send' ? { version: updBoss.v } : {}, 20000);
  await chrome.storage.local.set({ relInfo: { release: r.release || '', total: r.total || 0, done: r.done || 0, behind: r.behind || [], at: Date.now() } });
  updMsg(`Bản ${r.release}: ${r.done}/${r.total} máy đã lên.` + (r.behind.length ? ' Chưa lên: ' + r.behind.map(b => `${b.name} (${b.version || '?'})`).join(', ') + '. Máy tự lên khi rảnh, máy đang tắt sẽ lên khi mở lại.' : ' Cả phòng đã lên bản mới.'), true);
  await refreshUpdate();
  return true;
}
// Chrome trên một số máy không cho trang tiện ích ghi vào thư mục cài → cập nhật bằng file bấm đúp
document.getElementById('gmUpdate')?.addEventListener('click', async () => {
  await refreshUpdate();
  if (updBoss && !updReady) return bossClick().catch(e => updMsg('Chưa phát được lệnh: ' + e.message, true));
  if (updReady) {
    if (STATE?.job?.status === 'running' || STATE?.verify?.running) return updMsg('Đang quét dở. Đợi quét xong (hoặc bấm Tạm dừng) rồi bấm ⟳ Nâng cấp.', true);
    if (updBoss) await bossClick();
    updMsg('Đang nâng cấp… GM Scanner sẽ khởi động lại, mở lại từ biểu tượng trên Chrome.');
    return setTimeout(() => chrome.runtime.reload(), 900);
  }
  updMsg('Bản mới chưa tải về máy (máy tự tải trong 10 phút nếu đã bật tự cập nhật). Muốn có ngay: mở thư mục cài GM Scanner → bấm đúp file CAP-NHAT-GM-SCANNER (Mac: mở Terminal, gõ "bash " rồi kéo file CAP-NHAT-GM-SCANNER.command vào, Enter) → xong thì bấm lại nút này.', true);
});
refreshUpdate();
setInterval(refreshUpdate, 10 * 60e3);

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const fmtTime = (ms) => ms ? new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const show = (el, on = true) => el.classList.toggle('hidden', !on);

let LIC = null;
let STATE = null;
let CURRENT_VIEW = 'scan';

// ================= HỘP THOẠI =================
function modal(title, bodyHtml, actions) {
  return new Promise((resolve) => {
    $('mTitle').textContent = title;
    $('mBody').innerHTML = bodyHtml;
    const act = $('mAct');
    act.innerHTML = '';
    for (const a of actions) {
      const b = document.createElement('button');
      b.textContent = a.label;
      if (a.cls) b.className = a.cls;
      b.onclick = () => { show($('modal'), false); resolve(typeof a.value === 'function' ? a.value() : a.value); };
      act.appendChild(b);
    }
    show($('modal'));
    const inp = $('mBody').querySelector('input');
    if (inp) {
      inp.focus(); inp.select();
      inp.onkeydown = (e) => { if (e.key === 'Enter') act.querySelector('.primary')?.click(); };
    }
  });
}
const confirmBox = (title, text, okLabel = 'Đồng ý', danger = false) =>
  modal(title, `<p>${esc(text)}</p>`, [{ label: 'Hủy', value: false }, { label: okLabel, cls: danger ? 'danger' : 'primary', value: true }]);
const promptBox = (title, label, def = '', type = 'text') =>
  modal(title, `<p>${esc(label)}</p><input id="mInput" type="${type}" value="${esc(def)}">`,
    [{ label: 'Hủy', value: null }, { label: 'Lưu', cls: 'primary', value: () => $('mInput').value }]);

// ================= ĐIỀU HƯỚNG =================
const isAdmin = () => !!(LIC && LIC.role === 'admin');
function setView(name) {
  if (!LIC) name = 'login';
  else if (name === 'login' || !['scan', 'data', 'history', 'admin'].includes(name)) name = 'scan';
  if (name === 'admin' && !isAdmin()) name = 'scan';
  CURRENT_VIEW = name;
  for (const v of ['login', 'scan', 'data', 'history', 'admin']) show($('view-' + v), v === name);
  document.querySelectorAll('.mi').forEach(a => a.classList.toggle('active', a.dataset.view === name));
  if (name === 'data') loadDataView();
  if (name === 'history') loadHistory();
  if (name === 'admin') { loadUsers(); loadTeamJobs(); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => setView(location.hash.slice(1) || 'scan'));

function renderUser() {
  document.querySelectorAll('.mi').forEach(a => a.classList.toggle('disabled', !LIC));
  show($('navAdmin'), isAdmin());
  show($('btnLogout'), !!LIC);
  if (!LIC) {
    $('uName').textContent = 'Chưa đăng nhập';
    $('uRole').innerHTML = '';
    return;
  }
  $('uName').textContent = LIC.username;
  $('uRole').innerHTML = `<span class="days ${isAdmin() ? '' : 'staff'}">${esc(ROLE_LABEL[LIC.role] || 'Nhân viên')}</span>`;
}

// ================= ĐĂNG NHẬP =================
async function initAuth() {
  $('appName').textContent = APP_NAME;
  $('appSub').textContent = APP_SUB;
  try {
    const mf = chrome.runtime.getManifest();
    $('appSub').textContent = `${APP_SUB} · v${mf.version}`;
    $('appSub').title = `Mã extension: ${chrome.runtime.id}. Chỉ nên có 1 bản "Quét Google Maps" trong chrome://extensions.`;
  } catch (e) { /* xem thử ngoài extension */ }
  $('machineId').textContent = await getMachineId();
  const url = await getApiUrl();
  $('apiUrl').value = url;

  LIC = await getLicense();
  if (LIC) {
    const v = await verifyLicense();
    if (!v.ok) { LIC = null; showErr('loginErr', v.reason); } else LIC = v.lic;
  }
  renderUser();
  setView(location.hash.slice(1) || 'scan');
}

function showErr(id, text) { const el = $(id); el.textContent = text; show(el, !!text); }

$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  showErr('loginErr', '');
  const btn = $('btnLogin');
  btn.disabled = true; btn.textContent = 'Đang kiểm tra…';
  try {
    LIC = await login($('lUser').value, $('lPass').value);
    $('lPass').value = '';
    $('msg').classList.add('hidden'); // xóa thông báo cũ (vd "Chưa đăng nhập") còn sót lại ở mục Tiến trình
    renderUser();
    location.hash = '#scan';
    setView('scan');
  } catch (err) {
    showErr('loginErr', err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Đăng nhập';
  }
};

$('btnLogout').onclick = async () => {
  const running = STATE && STATE.job && STATE.job.status === 'running';
  const ok = await confirmBox('Đăng xuất', running ? 'Đang có phiên quét chạy. Đăng xuất sẽ tạm dừng phiên quét. Tiếp tục?' : 'Đăng xuất khỏi tài khoản này?', 'Đăng xuất', true);
  if (!ok) return;
  await chrome.runtime.sendMessage({ type: 'logout' }).catch(() => {});
  await logout();
  LIC = null;
  renderUser();
  setView('login');
};

$('copyMachine').onclick = () => navigator.clipboard.writeText($('machineId').textContent);
$('saveApi').onclick = async () => {
  await setApiUrl($('apiUrl').value);
  $('apiUrl').value = await getApiUrl();
};

// ================= TRẠNG THÁI QUÉT (thanh menu) =================
let wasVerifying = false;
window.addEventListener('gm-state', async (e) => {
  STATE = e.detail;
  const vs = STATE.verify;
  if (vs && vs.running) {
    wasVerifying = true;
    if (CURRENT_VIEW === 'history') { $('hMsg').textContent = `🔎 Đang kiểm tra: ${vs.phase} ${vs.done}/${vs.total}`; show($('hMsg')); }
  } else if (wasVerifying) {
    wasVerifying = false;
    if (CURRENT_VIEW === 'history') {
      $('hMsg').textContent = vs && vs.result && !vs.result.error
        ? `✅ Kiểm tra xong: ${vs.result.accuracy}% thông tin khớp; ${vs.result.changed} địa điểm đã sửa; ${vs.result.missing || 0} địa điểm sót đã bổ sung.`
        : 'Kiểm tra đã dừng.';
      loadHistory();
    }
  }
  const job = STATE.job;
  show($('navLive'), !!(job && job.status === 'running'));
  $('navData').textContent = job ? Number(job.places || 0).toLocaleString('vi-VN') : '0';
  if (job && job.status !== 'running') {
    // đếm lại từ kho dữ liệu thật để menu luôn khớp với trang Dữ liệu
    const real = await db.countByIndex('places', 'jobId', job.id).catch(() => null);
    if (real !== null) $('navData').textContent = real.toLocaleString('vi-VN');
  }
});
async function refreshHistCount() {
  const jobs = await db.getAll('jobs').catch(() => []);
  $('navHist').textContent = jobs.length;
}

// ================= DỮ LIỆU =================
const D = { jobs: [], rows: [], filtered: [], page: 0, size: 100, jobId: null };
const STATUS_TEXT = { running: 'Đang quét', paused: 'Tạm dừng', captcha: 'Cần xác minh', stopped: 'Đã dừng', done: 'Hoàn tất' };
const STATUS_CLS = { running: 'ok', paused: 'warn', captcha: 'bad', stopped: 'warn', done: 'info' };

function jobLabel(j) {
  const kw = (j.config?.keywords || []).map(k => k.label).join(', ');
  const area = (j.config?.area || []).map(p => p.s).join(', ');
  return `${fmtTime(j.startedAt)} — ${kw} — ${area.length > 40 ? area.slice(0, 40) + '…' : area}`;
}

async function loadJobs() {
  D.jobs = (await db.getAll('jobs')).sort((a, b) => b.startedAt - a.startedAt);
  $('navHist').textContent = D.jobs.length;
  return D.jobs;
}

async function loadDataView(jobId) {
  await loadJobs();
  const sel = $('dJob');
  sel.innerHTML = D.jobs.map(j => `<option value="${j.id}">${esc(jobLabel(j))} (${j.places || 0})</option>`).join('') ||
    '<option value="">Chưa có phiên quét nào</option>';
  if (jobId) D.jobId = jobId;
  if (!D.jobs.some(j => j.id === D.jobId)) D.jobId = D.jobs[0]?.id || null;
  if (D.jobId) sel.value = D.jobId;
  await loadRows();
}

async function loadRows() {
  D.rows = D.jobId ? await loadJobPlaces(D.jobId) : [];
  for (const r of D.rows) if (!r.segment) { const c = classifyPlace(r); Object.assign(r, { segment: c.segment, model: c.model, offer: c.offer, zalo: c.zalo }); }
  D.rows.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const kws = [...new Set(D.rows.map(r => r.keyword))];
  const kwSel = $('dKw');
  const cur = kwSel.value;
  kwSel.innerHTML = '<option value="">Tất cả từ khóa</option>' + kws.map(k => `<option>${esc(k)}</option>`).join('');
  if (kws.includes(cur)) kwSel.value = cur;
  D.page = 0;
  applyFilter();
}

function applyFilter() {
  const q = $('dSearch').value.trim().toLowerCase();
  const seg = $('dSeg').value, kw = $('dKw').value, st = $('dStatus').value, m = $('dMatch').value, km = $('dKwm').value, phone = $('dPhone').checked;
  D.filtered = D.rows.filter(r =>
    (!q || `${r.name} ${r.address} ${r.phone} ${r.category}`.toLowerCase().includes(q)) &&
    (!seg || r.segment === seg) && (!kw || r.keyword === kw) && (!st || r.status === st) &&
    (m === '' || String(r.inArea === false ? 0 : 1) === m) && (km === '' || String(r.kwMatch ? 1 : 0) === km) && (!phone || r.phone));
  renderRows();
}

function renderRows() {
  const pages = Math.max(1, Math.ceil(D.filtered.length / D.size));
  D.page = Math.min(D.page, pages - 1);
  const start = D.page * D.size;
  const rows = D.filtered.slice(start, start + D.size);
  const stCls = { 'Đang hoạt động': 'ok', 'Tạm thời đóng cửa': 'warn', 'Đóng cửa vĩnh viễn': 'bad' };
  $('dTable').tBodies[0].innerHTML = rows.map((r, i) => `<tr>
    <td class="muted">${start + i + 1}</td>
    <td><span class="st ${r.segment === 'partner' ? 'info' : r.segment === 'exclude' ? 'bad' : 'ok'}">${esc(SEGMENT_TEXT[r.segment] || '')}</span><div class="muted">${esc(r.model || '')}</div></td>
    <td><b>${esc(r.name)}</b></td><td>${esc(r.category)}</td>
    <td>${esc(r.address)}</td><td style="white-space:nowrap">${esc(r.phone)}</td>
    <td><span class="st ${stCls[r.status] || ''}">${esc(r.status)}</span></td>
    <td>${esc(r.realWard || r.ward)}${r.realWard && r.realWard !== r.ward ? `<div class="muted">tìm: ${esc(r.ward)}</div>` : ''}</td><td>${esc(r.realProvince || r.province)}</td>
    <td>${r.inArea == null ? '<span class="muted">?</span>' : r.inArea ? '<span class="st ok">Trong</span>' : '<span class="st warn">Ngoài</span>'}</td>
    <td>${r.kwMatch === undefined ? '' : r.kwMatch ? '<span class="st ok">Đúng</span>' : '<span class="st bad">Khác</span>'}</td>
    <td>${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">Mở</a>` : ''}</td></tr>`).join('') ||
    '<tr><td colspan="12" class="empty">Không có dữ liệu.</td></tr>';
  $('dInfo').textContent = `${D.filtered.length.toLocaleString('vi-VN')} / ${D.rows.length.toLocaleString('vi-VN')} địa điểm`;
  $('dPage').textContent = `Trang ${D.page + 1}/${pages}`;
  $('dPrev').disabled = D.page === 0;
  $('dNext').disabled = D.page >= pages - 1;
}

$('dJob').onchange = () => { D.jobId = Number($('dJob').value); loadRows(); };
for (const id of ['dSeg', 'dKw', 'dStatus', 'dMatch', 'dKwm', 'dPhone']) $(id).onchange = () => { D.page = 0; applyFilter(); };
let searchT;
$('dSearch').oninput = () => { clearTimeout(searchT); searchT = setTimeout(() => { D.page = 0; applyFilter(); }, 250); };
$('dPrev').onclick = () => { D.page--; renderRows(); };
$('dNext').onclick = () => { D.page++; renderRows(); };
$('dExport').onclick = async () => {
  const job = D.jobs.find(j => j.id === D.jobId);
  if (!job) return;
  try { await exportJob(job, { saveAs: true }); }
  catch (e) { await modal('Không xuất được', `<p>${esc(e.message)}</p>`, [{ label: 'Đóng', value: null }]); }
};

// ================= LỊCH SỬ =================
async function loadHistory() {
  const jobs = await loadJobs();
  const curId = STATE?.job?.id;
  $('hTable').tBodies[0].innerHTML = jobs.map(j => {
    const kw = (j.config?.keywords || []).map(k => k.label).join(', ');
    const area = (j.config?.area || []);
    const wards = area.reduce((a, p) => a + p.wards.length, 0);
    const areaTxt = area.length > 3 ? `${area.length} tỉnh/thành` : area.map(p => p.s).join(', ');
    const isCur = j.id === curId;
    const v = j.verify;
    const vTxt = !v ? '<span class="muted">chưa</span>'
      : `<span class="st ${v.accuracy >= 99 ? 'ok' : v.accuracy >= 95 ? 'warn' : 'bad'}">${v.accuracy}% đúng</span><div class="muted">${v.checked} địa điểm${v.searches ? ` · sót ${v.missing}/${v.searches} lượt` : ''}</div>`;
    return `<tr>
      <td><input type="checkbox" class="hsel" data-id="${j.id}" ${H_SEL.has(j.id) ? 'checked' : ''}></td>
      <td>${esc(j.createdBy || (LIC ? LIC.username : ''))}</td>
      <td>${esc(fmtTime(j.startedAt))}${isCur ? ' <span class="st info">hiện tại</span>' : ''}</td>
      <td>${esc(kw)}</td>
      <td>${esc(areaTxt)}<div class="muted">${wards.toLocaleString('vi-VN')} xã/phường</div></td>
      <td>${(j.done || 0).toLocaleString('vi-VN')}/${(j.total || 0).toLocaleString('vi-VN')}</td>
      <td><b>${(j.places || 0).toLocaleString('vi-VN')}</b></td>
      <td><span class="st ${STATUS_CLS[j.status] || ''}">${STATUS_TEXT[j.status] || esc(j.status)}</span></td>
      <td>${vTxt}</td>
      <td><div class="acts">
        <button data-act="view" data-id="${j.id}">Xem dữ liệu</button>
        <button data-act="xlsx" data-id="${j.id}">⬇ Excel</button>
        <button data-act="verify" data-id="${j.id}" ${j.status === 'running' ? 'disabled' : ''}>🔎 Kiểm tra</button>
        <button data-act="del" data-id="${j.id}" class="del" ${isCur && j.status === 'running' ? 'disabled' : ''}>Xóa</button>
      </div></td></tr>`;
  }).join('');
  show($('hEmpty'), !jobs.length);
  updateSel();
}

// ---- Gộp nhiều phiên thành 1 file tổng ----
const H_SEL = new Set();
function updateSel() {
  for (const id of [...H_SEL]) if (!D.jobs.some(j => j.id === id)) H_SEL.delete(id);
  const n = H_SEL.size;
  const places = D.jobs.filter(j => H_SEL.has(j.id)).reduce((a, j) => a + (j.places || 0), 0);
  $('hMerge').disabled = n < 1;
  $('hSelInfo').textContent = n ? `Đã chọn ${n} phiên · ${places.toLocaleString('vi-VN')} địa điểm (trước khi lọc trùng).`
    : 'Tích các phiên muốn gộp thành 1 file tổng (tự lọc trùng giữa các phiên).';
  $('hAll').checked = n > 0 && n === D.jobs.length;
}
$('hTable').addEventListener('change', (e) => {
  const c = e.target.closest('.hsel');
  if (!c) return;
  const id = Number(c.dataset.id);
  c.checked ? H_SEL.add(id) : H_SEL.delete(id);
  updateSel();
});
$('hAll').onchange = () => {
  H_SEL.clear();
  if ($('hAll').checked) D.jobs.forEach(j => H_SEL.add(j.id));
  document.querySelectorAll('.hsel').forEach(c => { c.checked = $('hAll').checked; });
  updateSel();
};
$('hMerge').onclick = async () => {
  const jobs = D.jobs.filter(j => H_SEL.has(j.id));
  const btn = $('hMerge');
  btn.disabled = true; btn.textContent = 'Đang gộp…';
  try {
    const r = await exportMerged(jobs, { saveAs: true });
    $('hMsg').textContent = `Đã tạo ${r.name}: ${r.count.toLocaleString('vi-VN')} địa điểm duy nhất ` +
      `(từ ${r.raw.toLocaleString('vi-VN')} bản ghi; gộp ${r.sameId} trùng mã giữa các phiên, ${r.sameListing} tin đăng lặp` +
      (r.outside ? `; loại ${r.outside} ngoài địa bàn` : '') + ').';
    show($('hMsg'));
  } catch (err) {
    await modal('Không gộp được', `<p>${esc(err.message)}</p>`, [{ label: 'Đóng', value: null }]);
  } finally {
    btn.textContent = '⬇ Gộp các phiên đã chọn → 1 file Excel tổng';
    updateSel();
  }
};

$('hTable').onclick = async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const id = Number(b.dataset.id);
  const job = D.jobs.find(j => j.id === id);
  if (!job) return;
  if (b.dataset.act === 'view') {
    location.hash = '#data';
    D.jobId = id;
  } else if (b.dataset.act === 'xlsx') {
    try { await exportJob(job, { saveAs: true }); }
    catch (err) { await modal('Không xuất được', `<p>${esc(err.message)}</p>`, [{ label: 'Đóng', value: null }]); }
  } else if (b.dataset.act === 'verify') {
    const ok = await modal('Kiểm tra chất lượng', `<p>Kiểm tra phiên <b>${esc(fmtTime(job.startedAt))}</b>:</p>
      <p>• Mở lại đúng trang của <b>100</b> địa điểm ngẫu nhiên để đối chiếu thông tin (sai thì sửa).<br>
      • Quét lại <b>5</b> lượt tìm ngẫu nhiên để đo độ sót (sót thì bổ sung).</p>
      <p class="muted">Cần vài phút. Các cửa sổ Google Maps sẽ mở ra, không thu nhỏ hay che kín chúng.</p>`,
      [{ label: 'Hủy', value: false }, { label: 'Kiểm tra toàn bộ', value: 'all' }, { label: 'Bắt đầu', cls: 'primary', value: true }]);
    if (!ok) return;
    const res = await chrome.runtime.sendMessage({ type: 'verify', jobId: id, opts: { sample: ok === 'all' ? 'all' : 100, searches: 5 } }).catch(e => ({ error: e.message }));
    if (res && res.error) await modal('Không kiểm tra được', `<p>${esc(res.error)}</p>`, [{ label: 'Đóng', value: null }]);
    else { $('hMsg').textContent = 'Đang kiểm tra… tiến độ hiện ở đây và ở mục Quét Maps.'; show($('hMsg')); }
  } else if (b.dataset.act === 'del') {
    if (!(await confirmBox('Xóa phiên quét', `Xóa phiên ${fmtTime(job.startedAt)} và ${job.places || 0} địa điểm của phiên này? Không khôi phục được.`, 'Xóa', true))) return;
    await db.deleteByIndex('places', 'jobId', id);
    await db.delete('jobs', id);
    loadHistory();
  }
};

// ================= CẤP TÀI KHOẢN (chỉ trưởng phòng) =================
let USERS = [];

async function loadUsers() {
  if (!isAdmin()) return;
  showErr('listErr', '');
  try {
    const r = await adminApi('list');
    USERS = r.users;
    renderUsers();
  } catch (e) { showErr('listErr', e.message); }
}

function renderUsers() {
  const q = $('uSearch').value.trim().toLowerCase();
  const list = USERS.filter(u => !q || `${u.username} ${u.note} ${u.machine}`.toLowerCase().includes(q))
    .sort((a, b) => (a.role === 'admin' ? -1 : 0) - (b.role === 'admin' ? -1 : 0));
  $('uCount').textContent = USERS.length;
  $('uTable').tBodies[0].innerHTML = list.map(u => {
    const locked = u.status === 'locked';
    const adm = u.role === 'admin';
    const acts = adm
      ? `<button data-op="setPassword">Đổi MK</button><button data-op="setNote">Ghi chú</button>`
      : `<button data-op="resetMachine" ${u.machine ? '' : 'disabled'}>Reset máy</button>
         <button data-op="setStatus" data-st="${locked ? 'active' : 'locked'}">${locked ? 'Mở khóa' : 'Khóa'}</button>
         <button data-op="setPassword">Đổi MK</button>
         <button data-op="setNote">Ghi chú</button>
         <button data-op="delete" class="del">Xóa</button>`;
    return `<tr>
      <td><b>${esc(u.username)}</b><div class="muted">tạo ${esc(fmtDate(u.created))}</div></td>
      <td><span class="st ${adm ? 'info' : ''}">${adm ? 'Quản trị (toàn quyền)' : 'Nhân viên'}</span></td>
      <td>${adm ? '<span class="muted">mọi máy</span>' : u.machine ? `<code>${esc(u.machine)}</code>` : '<span class="muted">chưa đăng nhập</span>'}</td>
      <td><span class="st ${locked ? 'bad' : 'ok'}">${locked ? 'Đã khóa' : 'Hoạt động'}</span></td>
      <td>${esc(u.note)}</td>
      <td class="muted">${u.lastLogin ? esc(new Date(u.lastLogin).toLocaleString('vi-VN')) : ''}</td>
      <td><div class="acts" data-u="${esc(u.username)}">${acts}</div></td></tr>`;
  }).join('') || '<tr><td colspan="7" class="empty">Chưa có tài khoản nào.</td></tr>';
}
$('uSearch').oninput = renderUsers;
$('uRefresh').onclick = loadUsers;

$('uTable').onclick = async (e) => {
  const b = e.target.closest('button[data-op]');
  if (!b) return;
  const target = b.closest('[data-u]').dataset.u;
  const u = USERS.find(x => x.username === target) || {};
  const op = b.dataset.op;
  const data = { target };
  if (op === 'resetMachine') {
    if (!(await confirmBox('Reset mã máy', `Cho phép "${target}" đăng nhập trên máy khác? Máy đang dùng sẽ bị đăng xuất.`, 'Reset'))) return;
  } else if (op === 'setStatus') {
    data.status = b.dataset.st;
    if (data.status === 'locked' && !(await confirmBox('Khóa tài khoản', `Khóa "${target}"? Nhân viên này sẽ không dùng được công cụ nữa.`, 'Khóa', true))) return;
  } else if (op === 'setPassword') {
    const pw = await promptBox(`Đổi mật khẩu: ${target}`, 'Mật khẩu mới (tối thiểu 6 ký tự):', u.role === 'admin' ? '' : randomPass());
    if (!pw) return;
    data.password = pw;
  } else if (op === 'setNote') {
    const note = await promptBox(`Ghi chú: ${target}`, 'Ghi chú:', u.note || '');
    if (note === null) return;
    data.note = note;
  } else if (op === 'delete') {
    if (!(await confirmBox('Xóa tài khoản', `Xóa vĩnh viễn tài khoản "${target}" khỏi Google Sheets?`, 'Xóa', true))) return;
  }
  b.disabled = true;
  try {
    await adminApi(op, data);
    if (op === 'setPassword') {
      if (target.toLowerCase() === LIC.username.toLowerCase()) {
        await modal('Đã đổi mật khẩu', '<p>Đã đổi mật khẩu quản trị. Lần đăng nhập sau dùng mật khẩu mới.</p>', [{ label: 'Đóng', value: null }]);
      } else {
        await modal('Đã đổi mật khẩu', `<p>Tài khoản: <b>${esc(target)}</b><br>Mật khẩu mới: <b>${esc(data.password)}</b></p>`, [{ label: 'Đóng', value: null }]);
      }
    }
    await loadUsers();
  } catch (err) {
    await modal('Lỗi', `<p>${esc(err.message)}</p>`, [{ label: 'Đóng', value: null }]);
    b.disabled = false;
  }
};

// ---- Chiến dịch của nhân sự (Trưởng phòng) ----
let TEAM_JOBS = [];
async function loadTeamJobs() {
  if (!isAdmin()) return;
  showErr('jErr', '');
  try {
    TEAM_JOBS = (await adminJobs()).jobs || [];
    const users = [...new Set(TEAM_JOBS.map(x => x.username))].sort();
    const cur = $('jUser').value;
    $('jUser').innerHTML = '<option value="">Tất cả nhân sự</option>' + users.map(u => `<option>${esc(u)}</option>`).join('');
    if (users.includes(cur)) $('jUser').value = cur;
    renderTeamJobs();
  } catch (e) { showErr('jErr', e.message); }
}
function renderTeamJobs() {
  const u = $('jUser').value, st = $('jStatus').value, q = $('jSearch').value.trim().toLowerCase();
  const list = TEAM_JOBS.filter(x => (!u || x.username === u) && (!st || x.status === st) &&
    (!q || `${x.keywords} ${x.area}`.toLowerCase().includes(q)));
  $('jCount').textContent = TEAM_JOBS.length;
  const t = (s) => s ? new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const stale = (x) => x.status === 'running' && Date.now() - Date.parse(x.updatedAt) > 10 * 60000;
  $('jTable').tBodies[0].innerHTML = list.map(x => `<tr>
    <td><b>${esc(x.username)}</b></td>
    <td>${esc(t(x.startedAt))}</td>
    <td>${esc(x.keywords)}</td>
    <td>${esc(x.area.length > 80 ? x.area.slice(0, 80) + '…' : x.area)}<div class="muted">${x.wards} xã/phường</div></td>
    <td>${x.done.toLocaleString('vi-VN')}/${x.total.toLocaleString('vi-VN')}</td>
    <td><b>${x.places.toLocaleString('vi-VN')}</b></td>
    <td><span class="st ${STATUS_CLS[x.status] || ''}">${STATUS_TEXT[x.status] || esc(x.status)}</span>${stale(x) ? '<div class="muted">quá 10 phút chưa báo – có thể đã tắt máy</div>' : ''}</td>
    <td>${esc(x.verify) || '<span class="muted">chưa</span>'}</td>
    <td class="muted">${esc(t(x.updatedAt))}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">Chưa có chiến dịch nào được báo về.</td></tr>';
  $('jInfo').textContent = `${list.length} chiến dịch · ${list.reduce((a, x) => a + x.places, 0).toLocaleString('vi-VN')} địa điểm (cộng theo từng chiến dịch, chưa lọc trùng giữa các nhân sự).`;
}
$('jUser').onchange = renderTeamJobs;
$('jStatus').onchange = renderTeamJobs;
$('jSearch').oninput = renderTeamJobs;
$('jRefresh').onclick = loadTeamJobs;

function randomPass() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = crypto.getRandomValues(new Uint32Array(10));
  return [...a].map(n => chars[n % chars.length]).join('');
}
$('genPass').onclick = () => { $('cPass').value = randomPass(); };

$('createForm').onsubmit = async (e) => {
  e.preventDefault();
  show($('createOk'), false); showErr('createErr', '');
  const target = $('cUser').value.trim(), password = $('cPass').value, note = $('cNote').value.trim();
  try {
    await adminApi('create', { target, password, note });
    const text = `Tài khoản: ${target}\nMật khẩu: ${password}`;
    const ok = $('createOk');
    ok.innerHTML = `${esc(text).replace(/\n/g, '<br>')}<br><button type="button" class="link" id="copyCred">Sao chép gửi nhân viên</button>`;
    show(ok);
    $('copyCred').onclick = () => navigator.clipboard.writeText(text);
    $('cUser').value = ''; $('cPass').value = ''; $('cNote').value = '';
    loadUsers();
  } catch (err) { showErr('createErr', err.message); }
};

// ================= KHỞI ĐỘNG =================
initAuth();
refreshHistCount();
