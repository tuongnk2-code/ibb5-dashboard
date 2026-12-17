// Màn hình Quét Maps: tạo chiến dịch (ngành nghề → địa bàn → bắt đầu) và theo dõi chiến dịch đang chạy.
import { KEYWORD_GROUPS, ALL_KEYWORDS } from './data/keywords.js';
import { exportJob } from './export.js';
import { norm } from './util.js';

const $ = (id) => document.getElementById(id);
const hasExt = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let PROVINCES = [];
const ui = {
  keywords: [], syn: true, sel: {}, conc: 3, mode: 'full',
  sd: [2, 4], pd: [0.3, 0.8], split: 'keyword', summary: true, saveAs: true, win: 'multi', onlyArea: true, ver: 3,
};
const UI_VER = 3;
let STATE = { job: null, current: {}, log: [] };
let forceSetup = false;   // người dùng bấm "Tạo chiến dịch mới"
let activeGroup = 0;      // nhóm ngành đang mở
let activeProv = null;    // mã tỉnh đang xem xã/phường

// ---------- Lưu / nạp lựa chọn ----------
async function loadUi() {
  if (!hasExt) return;
  const { ui: saved } = await chrome.storage.local.get('ui');
  if (saved) {
    // bản cũ có thời gian nghỉ dài (chậm) => chuyển sang mặc định mới
    if ((saved.ver || 0) < UI_VER) { delete saved.sd; delete saved.pd; delete saved.win; saved.ver = UI_VER; }
    Object.assign(ui, saved);
  }
}
let uiTimer;
function saveUi() {
  if (!hasExt) return;
  clearTimeout(uiTimer);
  uiTimer = setTimeout(() => chrome.storage.local.set({ ui }), 200);
}

// ================= 1. NGÀNH NGHỀ =================
const kwIndex = new Map(ALL_KEYWORDS.map(k => [norm(k.k), k]));
// So khớp theo đầu chữ: "an khe" khớp "Phường An Khê" nhưng không khớp "Xã Thần Khê"
const wordHas = (text, q) => !q || (' ' + norm(text)).includes(' ' + q);
const hasKw = (k) => ui.keywords.some(x => norm(x) === norm(k));

function addKeyword(text) {
  const t = String(text || '').trim().replace(/\s+/g, ' ');
  if (!t) return;
  const known = kwIndex.get(norm(t));
  const label = known ? known.k : t;
  if (!hasKw(label)) ui.keywords.push(label);
  renderKeywords(); saveUi(); renderEstimate();
}
function removeKeyword(label) {
  ui.keywords = ui.keywords.filter(k => norm(k) !== norm(label));
  renderKeywords(); saveUi(); renderEstimate();
}
function queriesFor(label) {
  const known = kwIndex.get(norm(label));
  const list = [label];
  if (ui.syn && known) for (const s of known.syn) if (!list.some(x => norm(x) === norm(s))) list.push(s);
  return list;
}

function renderKeywords() {
  const chips = $('kwChips');
  chips.innerHTML = '';
  for (const k of ui.keywords) {
    const el = document.createElement('span');
    el.className = 'chip';
    const extra = queriesFor(k).length - 1;
    el.title = 'Sẽ tìm: ' + queriesFor(k).join(' · ');
    el.textContent = k + (extra > 0 ? ` +${extra}` : '');
    const x = document.createElement('button');
    x.textContent = '×'; x.title = 'Bỏ';
    x.onclick = () => removeKeyword(k);
    el.appendChild(x);
    chips.appendChild(el);
  }
  if (!ui.keywords.length) chips.innerHTML = '<span class="muted">Chưa chọn ngành nghề. Gõ ở ô trên hoặc bấm gợi ý bên dưới.</span>';
  $('kwCount').textContent = ui.keywords.length ? `· đã chọn ${ui.keywords.length}` : '';
  renderGroups();
}

let suggestOpen = null;   // null = tự động: mở khi chưa có từ khóa, gọn lại khi đã có
function renderSuggestToggle() {
  const open = suggestOpen === null ? !ui.keywords.length : suggestOpen;
  $('kwSuggest').classList.toggle('hidden', !open);
  $('kwToggle').innerHTML = (open ? '▾' : '▸') + ' Gợi ý theo nhóm ngành <span class="muted">(không bắt buộc)</span>';
}
function renderGroups() {
  renderSuggestToggle();
  const tabs = $('kwTabs');
  tabs.innerHTML = '';
  KEYWORD_GROUPS.forEach((g, i) => {
    const n = g.items.filter(([k]) => hasKw(k)).length;
    const b = document.createElement('button');
    b.className = 'gtab' + (i === activeGroup ? ' on' : '');
    b.innerHTML = esc(g.group) + (n ? ` <span class="gn">${n}</span>` : '');
    b.onclick = () => { activeGroup = i; renderGroups(); };
    tabs.appendChild(b);
  });
  const wrap = $('kwGroups');
  wrap.innerHTML = '';
  for (const [k] of KEYWORD_GROUPS[activeGroup].items) {
    const b = document.createElement('span');
    b.className = 'sugg' + (hasKw(k) ? ' on' : '');
    b.textContent = k;
    b.onclick = () => (hasKw(k) ? removeKeyword(k) : addKeyword(k));
    wrap.appendChild(b);
  }
}

function buildKeywordUi() {
  $('kwList').innerHTML = ALL_KEYWORDS.map(k => `<option value="${esc(k.k)}">${esc(k.group)}</option>`).join('');
  $('kwAdd').onclick = () => { $('kwInput').value.split(/[,;\n]/).forEach(addKeyword); $('kwInput').value = ''; };
  $('kwInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('kwAdd').click(); } });
  $('kwToggle').onclick = () => {
    const open = suggestOpen === null ? !ui.keywords.length : suggestOpen;
    suggestOpen = !open; renderSuggestToggle();
  };
  $('optSyn').checked = ui.syn;
  $('optSyn').onchange = () => { ui.syn = $('optSyn').checked; renderKeywords(); saveUi(); renderEstimate(); };
}

// ================= 2. ĐỊA BÀN =================
const selSet = (code) => new Set(ui.sel[code] || []);
const provBy = (code) => PROVINCES.find(p => p.c === code);
function setProvince(p, on) { if (on) ui.sel[p.c] = p.w.map(w => w.c); else delete ui.sel[p.c]; }
function setWards(p, set) {
  if (set.size) ui.sel[p.c] = p.w.filter(x => set.has(x.c)).map(x => x.c); else delete ui.sel[p.c];
}
function areaChanged() { saveUi(); renderProvinces(); renderWardPane(); renderAreaSummary(); }

function renderProvinces() {
  const q = norm($('provSearch').value);
  const list = $('provList');
  list.innerHTML = '';
  let shown = 0;
  for (const p of PROVINCES) {
    const nameHit = !q || wordHas(p.n, q);
    const wardHits = q && !nameHit ? p.w.filter(w => wordHas(w.n, q)).length : 0;
    if (!nameHit && !wardHits) continue;
    shown++;
    const s = selSet(p.c);
    const row = document.createElement('div');
    row.className = 'prow' + (p.c === activeProv ? ' active' : '') + (s.size ? ' has' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.title = 'Chọn cả tỉnh/thành';
    cb.checked = s.size === p.w.length;
    cb.indeterminate = s.size > 0 && s.size < p.w.length;
    cb.onclick = (e) => e.stopPropagation();
    cb.onchange = () => { setProvince(p, cb.checked); activeProv = p.c; areaChanged(); };
    const name = document.createElement('span');
    name.className = 'pname';
    name.textContent = p.n;
    const cnt = document.createElement('span');
    cnt.className = 'cnt';
    cnt.textContent = wardHits ? `${wardHits} khớp` : (s.size ? `${s.size}/${p.w.length}` : `${p.w.length}`);
    const go = document.createElement('span');
    go.className = 'go';
    go.textContent = '›';
    row.append(cb, name, cnt, go);
    row.onclick = () => { activeProv = p.c; renderProvinces(); renderWardPane(); };
    list.appendChild(row);
  }
  if (!shown) list.innerHTML = '<div class="empty">Không tìm thấy tỉnh/thành hoặc xã/phường phù hợp.</div>';
  // Tìm theo tên xã/phường: cho chọn nhanh tất cả kết quả khớp ở mọi tỉnh
  const hits = q ? PROVINCES.flatMap(p => wordHas(p.n, q) ? [] : p.w.filter(w => wordHas(w.n, q)).map(w => [p, w])) : [];
  if (hits.length) {
    const allOn = hits.every(([p, w]) => selSet(p.c).has(w.c));
    const b = document.createElement('button');
    b.className = 'pickall' + (allOn ? ' on' : '');
    b.textContent = allOn ? `✓ Đã chọn ${hits.length} xã/phường khớp (bấm để bỏ)` : `+ Chọn tất cả ${hits.length} xã/phường khớp "${$('provSearch').value.trim()}"`;
    b.onclick = () => {
      for (const p of new Set(hits.map(h => h[0]))) {
        const set = selSet(p.c);
        for (const [hp, w] of hits) if (hp === p) allOn ? set.delete(w.c) : set.add(w.c);
        setWards(p, set);
      }
      areaChanged();
    };
    list.prepend(b);
  }
}

function renderWardPane() {
  const pane = $('wardPane');
  const p = provBy(activeProv);
  if (!p) {
    pane.innerHTML = '<div class="wempty">👈 Tích ô vuông để chọn <b>cả tỉnh/thành</b>.<br>Bấm vào tên tỉnh/thành để chọn <b>từng xã/phường</b>.</div>';
    return;
  }
  const q = norm($('provSearch').value);
  const preset = q && !wordHas(p.n, q) ? $('provSearch').value : '';
  const s = selSet(p.c);
  pane.innerHTML = `
    <div class="whead"><b>${esc(p.n)}</b><span class="muted">${s.size}/${p.w.length} đã chọn</span></div>
    <div class="row"><input id="wFilter" placeholder="Lọc xã/phường…" autocomplete="off" value="${esc(preset)}">
      <button id="wAll" class="ghost sm">Chọn hết</button><button id="wNone" class="ghost sm">Bỏ hết</button></div>
    <div class="wlist" id="wList"></div>`;
  const draw = () => {
    const f = norm($('wFilter').value);
    const cur = selSet(p.c);
    const wl = $('wList');
    wl.innerHTML = '';
    for (const w of p.w) {
      if (f && !wordHas(w.n, f)) continue;
      const l = document.createElement('label');
      const c = document.createElement('input');
      c.type = 'checkbox'; c.checked = cur.has(w.c);
      c.onchange = () => {
        const set = selSet(p.c);
        c.checked ? set.add(w.c) : set.delete(w.c);
        setWards(p, set); saveUi(); renderProvinces(); renderAreaSummary();
        pane.querySelector('.whead .muted').textContent = `${selSet(p.c).size}/${p.w.length} đã chọn`;
      };
      l.append(c, document.createTextNode(w.n));
      wl.appendChild(l);
    }
    if (!wl.children.length) wl.innerHTML = '<div class="empty">Không có xã/phường phù hợp.</div>';
  };
  const bulk = (on) => {
    const f = norm($('wFilter').value);
    const set = selSet(p.c);
    for (const w of p.w) if (!f || wordHas(w.n, f)) on ? set.add(w.c) : set.delete(w.c);
    setWards(p, set); areaChanged();
  };
  $('wFilter').oninput = draw;
  $('wAll').onclick = () => bulk(true);
  $('wNone').onclick = () => bulk(false);
  draw();
}

function selectedArea() {
  return PROVINCES.filter(p => ui.sel[p.c] && ui.sel[p.c].length).map(p => {
    const s = selSet(p.c);
    return { c: p.c, s: p.s, n: p.n, wards: p.w.filter(w => s.has(w.c)) };
  });
}

function renderAreaSummary() {
  const area = selectedArea();
  const wards = area.reduce((a, p) => a + p.wards.length, 0);
  $('areaSummary').textContent = area.length
    ? `Đã chọn ${area.length} tỉnh/thành · ${wards.toLocaleString('vi-VN')} xã/phường:`
    : 'Chưa chọn địa bàn.';
  const chips = $('areaChips');
  chips.innerHTML = '';
  for (const a of area) {
    const p = provBy(a.c);
    const el = document.createElement('span');
    el.className = 'chip area';
    el.textContent = a.wards.length === p.w.length
      ? `${a.s}: tất cả ${a.wards.length}`
      : a.wards.length <= 2 ? `${a.s}: ${a.wards.map(w => w.n).join(', ')}` : `${a.s}: ${a.wards.length} xã/phường`;
    el.title = 'Bấm để xem / sửa';
    el.onclick = () => { activeProv = a.c; renderProvinces(); renderWardPane(); };
    const x = document.createElement('button');
    x.textContent = '×'; x.title = 'Bỏ tỉnh/thành này';
    x.onclick = (e) => { e.stopPropagation(); delete ui.sel[a.c]; areaChanged(); };
    el.appendChild(x);
    chips.appendChild(el);
  }
  renderEstimate();
}

// ================= 3. CÀI ĐẶT & ƯỚC TÍNH =================
function bindSettings() {
  const num = (id) => Math.max(0, parseFloat($(id).value) || 0);
  $('optConc').value = ui.conc; $('optMode').value = ui.mode; $('optWin').value = ui.win;
  $('sdMin').value = ui.sd[0]; $('sdMax').value = ui.sd[1];
  $('pdMin').value = ui.pd[0]; $('pdMax').value = ui.pd[1];
  $('optSplit').value = ui.split; $('optOnlyArea').checked = ui.onlyArea !== false; $('optSummary').checked = ui.summary; $('optSaveAs').checked = ui.saveAs;
  const read = () => {
    ui.conc = parseInt($('optConc').value, 10);
    ui.mode = $('optMode').value;
    ui.win = $('optWin').value;
    ui.sd = [num('sdMin'), Math.max(num('sdMin'), num('sdMax'))];
    ui.pd = [num('pdMin'), Math.max(num('pdMin'), num('pdMax'))];
    ui.split = $('optSplit').value;
    ui.summary = $('optSummary').checked;
    ui.onlyArea = $('optOnlyArea').checked;
    ui.saveAs = $('optSaveAs').checked;
    saveUi(); renderEstimate();
  };
  for (const id of ['optConc', 'optMode', 'optWin', 'sdMin', 'sdMax', 'pdMin', 'pdMax', 'optSplit', 'optOnlyArea', 'optSummary', 'optSaveAs']) {
    $(id).addEventListener('change', read);
  }
}

function fmtDuration(sec) {
  if (!isFinite(sec) || sec <= 0) return '–';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  if (h >= 48) return `${Math.round(h / 24)} ngày`;
  if (h) return `${h} giờ ${m} phút`;
  return `${Math.max(1, m)} phút`;
}

function renderEstimate() {
  const area = selectedArea();
  const wards = area.reduce((a, p) => a + p.wards.length, 0);
  const queries = ui.keywords.reduce((a, k) => a + queriesFor(k).length, 0);
  const tasks = wards * queries;
  $('modeHint').textContent = ui.mode === 'full'
    ? 'Đầy đủ: mở đúng trang của từng địa điểm để lấy địa chỉ đầy đủ, số điện thoại, trạng thái. Không thu nhỏ hay che kín các cửa sổ quét.'
    : 'Nhanh: chỉ đọc danh sách, địa chỉ ngắn và có thể thiếu số điện thoại.';
  if (!tasks) {
    $('estimate').innerHTML = !ui.keywords.length ? 'Chưa chọn <b>ngành nghề</b> (bước 1).' : 'Chưa chọn <b>địa bàn</b> (bước 2).';
    return;
  }
  // ~15–30 giây cuộn danh sách + mỗi địa điểm mới ~1,5 giây đọc chi tiết (địa điểm trùng giữa các xã thì bỏ qua)
  const per = 22 + (ui.sd[0] + ui.sd[1]) / 2 + (ui.mode === 'full' ? 20 * (1.5 + (ui.pd[0] + ui.pd[1]) / 2) : 0);
  const sec = tasks * per / (ui.win === 'single' ? 1 : ui.conc);
  $('estimate').innerHTML = `<b>${tasks.toLocaleString('vi-VN')} lượt tìm</b> (${wards.toLocaleString('vi-VN')} xã/phường × ${queries} câu tìm) · ước tính <b>≈ ${fmtDuration(sec)}</b> với ${ui.conc} tab`;
}

// ================= ĐIỀU KHIỂN =================
let msgTimer;
function showMsg(text, kind = 'error') {
  const el = $('msg');
  el.className = 'alert ' + kind;
  el.textContent = text;
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  clearTimeout(msgTimer);
  if (kind === 'ok') msgTimer = setTimeout(() => el.classList.add('hidden'), 6000);
}
function hideMsg() { $('msg').classList.add('hidden'); }

function askConfirm(text) {
  return new Promise((resolve) => {
    const box = $('confirmBox');
    $('confirmText').textContent = text;
    box.classList.remove('hidden');
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const done = (v) => { box.classList.add('hidden'); $('confirmYes').onclick = $('confirmNo').onclick = null; resolve(v); };
    $('confirmYes').onclick = () => done(true);
    $('confirmNo').onclick = () => done(false);
  });
}

async function send(type, extra) {
  if (!hasExt) return null;
  let res;
  try {
    res = await chrome.runtime.sendMessage({ type, ...extra });
  } catch (e) {
    showMsg('Không liên lạc được với phần chạy nền của extension: ' + (e && e.message || e) +
      '. Hãy vào chrome://extensions, bấm nút tải lại (↻) của extension rồi mở lại trang này.');
    return null;
  }
  if (!res) { showMsg('Phần chạy nền không phản hồi. Hãy tải lại extension trong chrome://extensions.'); return null; }
  if (res.error) showMsg(res.error);
  applyState(res);
  return res;
}

async function start() {
  hideMsg();
  // Gõ từ khóa mà quên bấm Enter / "+ Thêm" thì vẫn nhận (có thể gõ nhiều từ khóa, cách nhau bằng dấu phẩy)
  const pending = $('kwInput').value.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
  if (pending.length) { pending.forEach(addKeyword); $('kwInput').value = ''; }
  const area = selectedArea();
  if (!ui.keywords.length) return showMsg('Chưa có từ khóa. Gõ từ khóa (vd: quán nướng) ở bước 1 rồi bấm Bắt đầu.');
  if (!area.length) return showMsg('Chưa chọn địa bàn. Hãy chọn ít nhất 1 tỉnh/thành hoặc xã/phường ở bước 2.');
  const job = STATE.job;
  if (job && ['paused', 'captcha'].includes(job.status) && job.total - job.done > 0) {
    if (!(await askConfirm(`Chiến dịch trước còn ${(job.total - job.done).toLocaleString('vi-VN')} lượt tìm chưa xong. Bắt đầu chiến dịch mới thì chiến dịch đó sẽ dừng hẳn (dữ liệu vẫn giữ trong mục Lịch sử). Tiếp tục?`))) return;
  }
  const config = {
    keywords: ui.keywords.map(label => ({ label, queries: queriesFor(label) })),
    area, concurrency: ui.conc, mode: ui.mode, windowMode: ui.win,
    searchDelay: ui.sd, placeDelay: ui.pd,
    splitBy: ui.split, summarySheet: ui.summary, onlyArea: ui.onlyArea !== false,
    screen: { w: screen.availWidth, h: screen.availHeight, left: screen.availLeft || 0, top: screen.availTop || 0 },
  };
  delete $('fileInfo').dataset.locked;
  forceSetup = false;
  const res = await send('start', { config });
  if (res && !res.error && res.job && res.job.status === 'running') {
    showMsg(`Đã bắt đầu: ${res.job.total.toLocaleString('vi-VN')} lượt tìm. Cửa sổ Google Maps sẽ mở ra.`, 'ok');
  }
}

async function newCampaign() {
  const job = STATE.job;
  if (job && job.status === 'running') {
    if (!(await askConfirm('Chiến dịch hiện tại đang chạy. Tạm dừng nó để tạo chiến dịch mới?'))) return;
    await send('pause');
  }
  hideMsg();
  forceSetup = true;
  ui.keywords = []; ui.sel = {}; activeProv = null;
  $('provSearch').value = '';
  saveUi();
  renderKeywords(); renderProvinces(); renderWardPane(); renderAreaSummary();
  applyState(STATE);
  window.scrollTo(0, 0);
  $('kwInput').focus();
}

async function exportExcel() {
  const job = STATE.job;
  if (!job) return;
  const jobForExport = { ...job, config: { ...job.config, splitBy: ui.split, summarySheet: ui.summary, onlyArea: ui.onlyArea !== false } };
  const btn = $('btnExport');
  btn.disabled = true;
  btn.textContent = 'Đang tạo file…';
  try {
    const { count, sheets, name, outside, raw, sameId, sameListing } = await exportJob(jobForExport, { saveAs: ui.saveAs });
    $('fileInfo').dataset.locked = '1';
    $('fileInfo').textContent = `Đã tạo ${name}: ${count.toLocaleString('vi-VN')} địa điểm duy nhất, ${sheets} sheet.` +
      (sameId + sameListing ? ` Đã gộp ${sameId + sameListing} bản trùng.` : '') +
      (outside ? (ui.onlyArea !== false ? ` Đã loại ${outside} địa điểm nằm ngoài địa bàn.` : ` (${outside} địa điểm nằm ngoài địa bàn)`) : '');
  } catch (e) {
    showMsg('Lỗi khi tạo file: ' + (e && e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = '⬇ Lưu & tải file Excel';
  }
}

const STATUS_TEXT = {
  running: 'Đang quét', paused: 'Tạm dừng', captcha: 'Cần xác minh', stopped: 'Đã dừng', done: 'Hoàn tất',
};

function applyState(st) {
  STATE = st;
  window.dispatchEvent(new CustomEvent('gm-state', { detail: st }));
  const job = st.job;
  const status = job ? job.status : 'idle';
  const remaining = job ? job.total - job.done : 0;
  const busy = status === 'running';

  // Chọn màn hình: tạo chiến dịch hay theo dõi chiến dịch
  const setup = !job || forceSetup;
  $('setupPane').classList.toggle('hidden', !setup);
  $('runPane').classList.toggle('hidden', setup);
  $('scanTitle').textContent = setup ? 'TẠO CHIẾN DỊCH QUÉT' : (status === 'done' ? 'CHIẾN DỊCH ĐÃ HOÀN TẤT' : 'CHIẾN DỊCH ĐANG QUÉT');
  $('scanSub').textContent = setup
    ? 'Chọn ngành nghề, chọn địa bàn, rồi bấm Bắt đầu quét.'
    : (status === 'done' ? 'Tải file Excel, hoặc bấm "Tạo chiến dịch mới" để quét tiếp.' : 'Theo dõi tiến trình. Có thể tạm dừng và tiếp tục bất cứ lúc nào.');

  const badge = $('badge');
  badge.className = 'badge ' + (setup ? 'idle' : status);
  badge.textContent = setup ? 'Chiến dịch mới' : (STATUS_TEXT[status] || 'Chưa chạy');

  $('btnStart').disabled = busy;
  $('btnStart').title = busy ? 'Đang có chiến dịch chạy. Tạm dừng hoặc dừng nó trước.' : '';
  $('btnBackRun').classList.toggle('hidden', !(setup && job));
  $('btnPause').disabled = !busy;
  $('btnResume').disabled = !(['paused', 'captcha', 'stopped'].includes(status) && remaining > 0);
  $('btnStop').disabled = !['running', 'paused', 'captcha'].includes(status);
  $('btnShow').disabled = !['running', 'paused', 'captcha'].includes(status);
  $('btnExport').disabled = !(job && job.places > 0);
  document.querySelector('.btns.ctl').classList.toggle('hidden', !['running', 'paused', 'captcha'].includes(status) && remaining <= 0);
  const newBtn = $('btnNew');
  newBtn.classList.toggle('pulse', status === 'done' || status === 'stopped');

  const alertEl = $('alert');
  let alertText = '', alertCls = 'alert';
  if (status === 'captcha') {
    alertText = 'Google đang yêu cầu xác minh "không phải robot". Hãy xử lý trong cửa sổ quét vừa bật lên, sau đó bấm "Tiếp tục". Nên tăng thời gian nghỉ hoặc giảm số tab.';
  } else if (status === 'done' && !job.dataLost) {
    alertText = `✅ Quét xong! Thu được ${job.places.toLocaleString('vi-VN')} địa điểm.` +
      (job.capped ? ` ⚠ ${job.capped} lượt tìm chạm giới hạn ~120 kết quả của Google (có thể còn sót, nên chia nhỏ từ khóa).` : '') +
      (job.incomplete ? ` ⚠ ${job.incomplete} lượt tìm không tải hết danh sách sau 3 lần thử.` : '') +
      (job.unverified ? ` ${job.unverified} địa điểm chưa đối chiếu được trang chi tiết (xem cột "Đã đối chiếu").` : '') +
      ` Bấm "Lưu & tải file Excel" bên dưới, hoặc "+ Tạo chiến dịch mới".`;
    alertCls = 'alert ok';
  } else if (job && job.dataLost) {
    alertText = `⚠ Phiên này đã ghi nhận ${job.placesBefore} địa điểm nhưng kho dữ liệu trên máy hiện không còn. Nguyên nhân hay gặp: cài 2 bản extension song song (giải nén ra thư mục mới rồi "Tải tiện ích đã giải nén" lần nữa), hoặc phần mềm dọn dẹp đã xóa dữ liệu trình duyệt. Hãy mở chrome://extensions kiểm tra chỉ còn 1 bản "Quét Google Maps", rồi bấm "+ Tạo chiến dịch mới" để quét lại.`;
  } else if (job && job.limited && status === 'running') {
    alertText = 'Google Maps đang ở "chế độ bị hạn chế", nên mỗi lượt tìm chỉ ra vài kết quả. Hãy đăng nhập tài khoản Google trên Chrome này rồi chạy lại để lấy đủ dữ liệu.';
  } else if (status === 'paused' && remaining > 0) {
    alertText = `Chiến dịch đang tạm dừng, còn ${remaining.toLocaleString('vi-VN')} lượt tìm. Bấm "Tiếp tục" để chạy tiếp.`;
  }
  alertEl.className = alertCls + (alertText ? '' : ' hidden');
  alertEl.textContent = alertText;

  if (job) {
    $('stDone').textContent = job.done.toLocaleString('vi-VN');
    $('stTotal').textContent = job.total.toLocaleString('vi-VN');
    $('stPlaces').textContent = job.places.toLocaleString('vi-VN');
    $('stErr').textContent = job.errors;
    $('bar').style.width = (job.total ? (job.done / job.total) * 100 : 0) + '%';
    const runMs = (job.runMs || 0) + (job.runSince ? Date.now() - job.runSince : 0);
    $('stEta').textContent = job.done > 0 && remaining > 0 ? fmtDuration(runMs / 1000 / job.done * remaining) : (remaining ? '–' : 'xong');
    $('runKw').innerHTML = job.config.keywords.map(k => `<span class="chip">${esc(k.label)}</span>`).join(' ');
    const area = job.config.area;
    const wards = area.reduce((a, p) => a + p.wards.length, 0);
    $('runArea').textContent = `${area.length > 4 ? area.length + ' tỉnh/thành' : area.map(p => p.s).join(', ')} · ${wards.toLocaleString('vi-VN')} xã/phường · bắt đầu ${new Date(job.startedAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}`;
    if (!$('fileInfo').dataset.locked) $('fileInfo').textContent = `${job.places.toLocaleString('vi-VN')} địa điểm (đã gộp trùng)`;
  }
  renderVerify(st.verify, job);
  const slots = $('slots');
  slots.innerHTML = '';
  for (const [k, q] of Object.entries(st.current || {})) {
    if (!q) continue;
    const d = document.createElement('div');
    d.className = 'slot';
    d.innerHTML = `<b>Tab ${+k + 1}:</b> `;
    d.appendChild(document.createTextNode(q));
    slots.appendChild(d);
  }
  const logEl = $('log');
  const atBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 10;
  logEl.textContent = (st.log || []).join('\n');
  if (atBottom) logEl.scrollTop = logEl.scrollHeight;
}

// ================= KIỂM TRA CHẤT LƯỢNG =================
export function verifySummary(v) {
  if (!v) return '';
  if (v.error) return `<b>Không kiểm tra được:</b> ${esc(v.error)}`;
  const f = Object.entries(v.fields || {}).map(([k, n]) => `${k}: ${n}`).join(', ');
  const lines = [];
  lines.push(`<div class="vbig"><span class="st ${v.accuracy >= 99 ? 'ok' : v.accuracy >= 95 ? 'warn' : 'bad'}">${v.accuracy}%</span> thông tin khớp với Google Maps khi kiểm tra lại</div>`);
  lines.push(`Đối chiếu <b>${v.checked}</b> địa điểm: <b>${v.same}</b> khớp hoàn toàn, <b>${v.changed}</b> đã sửa theo Google${f ? ` (${f})` : ''}${v.failed ? `, <b>${v.failed}</b> không mở lại được` : ''}.`);
  if (v.searches) {
    lines.push(`Quét lại <b>${v.searches}</b> lượt tìm: Google trả <b>${v.foundInSearches}</b> kết quả, <b>${v.missing}</b> địa điểm lần trước bị sót (${v.missRate}%) – <b>đã bổ sung ${v.added}</b> vào phiên.`);
  }
  if (v.blocked) lines.push('<b>⚠ Google yêu cầu xác minh (captcha), đã dừng giữa chừng.</b>');
  else if (v.stopped) lines.push('Đã dừng giữa chừng theo yêu cầu.');
  lines.push(`<span class="muted">Kiểm tra lúc ${new Date(v.at).toLocaleString('vi-VN')}. Kết quả từng địa điểm ở cột "Kiểm tra lại" trong file Excel.</span>`);
  return lines.join('<br>');
}
function renderVerify(vs, job) {
  if (!$('verifyCard')) return;
  const running = vs && vs.running;
  const mine = running && job && vs.jobId === job.id;
  $('btnVerify').disabled = !job || job.status === 'running' || running || !(job.places > 0);
  $('btnVerify').title = job && job.status === 'running' ? 'Đợi quét xong (hoặc tạm dừng) rồi mới kiểm tra.' : '';
  $('btnVerifyStop').classList.toggle('hidden', !running);
  $('vProgress').classList.toggle('hidden', !running);
  if (running) {
    $('vText').textContent = `${vs.phase}: ${vs.done}/${vs.total}${mine ? '' : ' (phiên khác)'}`;
    $('vBar').style.width = (vs.total ? vs.done / vs.total * 100 : 0) + '%';
  }
  const res = (vs && !running && vs.result && job && vs.jobId === job.id) ? vs.result : job && job.verify;
  $('vResult').classList.toggle('hidden', !res);
  if (res) $('vResult').innerHTML = verifySummary(res);
}
async function startVerifyUi() {
  const job = STATE.job;
  if (!job) return;
  hideMsg();
  await send('verify', { jobId: job.id, opts: { sample: $('vSample').value, searches: Number($('vSearch').value), concurrency: ui.conc } });
}

// ================= KHỞI ĐỘNG =================
async function init() {
  const res = await fetch('data/provinces.json');
  PROVINCES = await res.json();
  await loadUi();
  buildKeywordUi();
  renderKeywords();
  bindSettings();
  $('provSearch').oninput = () => {
    // đang tìm theo tên xã/phường: tự mở tỉnh đầu tiên có kết quả
    const q = norm($('provSearch').value);
    if (q) {
      const hit = PROVINCES.find(p => wordHas(p.n, q)) || PROVINCES.find(p => p.w.some(w => wordHas(w.n, q)));
      if (hit) activeProv = hit.c;
    }
    renderProvinces(); renderWardPane();
  };
  $('provAll').onclick = () => { PROVINCES.forEach(p => setProvince(p, true)); areaChanged(); };
  $('provNone').onclick = () => { ui.sel = {}; areaChanged(); };
  renderProvinces();
  renderWardPane();
  renderAreaSummary();

  $('btnStart').onclick = start;
  $('btnNew').onclick = newCampaign;
  $('btnBackRun').onclick = () => { forceSetup = false; hideMsg(); applyState(STATE); };
  $('btnPause').onclick = () => send('pause');
  $('btnResume').onclick = () => send('resume');
  $('btnStop').onclick = async () => { if (await askConfirm('Dừng quét và đóng các cửa sổ quét? Dữ liệu đã quét vẫn được giữ để xuất Excel.')) send('stop'); };
  $('btnShow').onclick = () => send('focusWindows');
  $('btnExport').onclick = exportExcel;
  $('btnVerify').onclick = startVerifyUi;
  $('btnVerifyStop').onclick = () => send('verifyStop');

  if (hasExt) {
    chrome.runtime.onMessage.addListener((m) => { if (m.type === 'state') applyState(m.state); });
    await send('getState');
    setInterval(() => { if (STATE.job && STATE.job.status === 'running') applyState(STATE); }, 5000);
    setInterval(() => { if (STATE.verify && STATE.verify.running) send('getState'); }, 3000);
  } else {
    applyState(STATE);
  }
}

init();
