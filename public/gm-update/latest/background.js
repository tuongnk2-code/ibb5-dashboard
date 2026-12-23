// Service worker: điều phối việc quét bằng nhiều tab Google Maps (trong 1 cửa sổ) chạy song song.
import { db } from './db.js';
import { pageState, scrollStep, listItems, clickPlace, readPlace } from './scraper.js';
import { placeIdFromHref, shortLink, parseCard, wardMatches, keywordMatches, latLngFromHref, sleep, rand, onStreet } from './util.js';
import { verifyLicense, getLicense, getMachineId, api } from './auth.js';
import { locateWard } from './geo.js';
import { classifyPlace } from './classify.js';
import { checkReplies, ensureWatcher } from './outreach.js';
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'outreach-watch') checkReplies(); });
// Có bản GM Scanner mới: hiện chữ "MỚI" trên biểu tượng + báo 1 lần vào Telegram của nhân viên
import { checkUpdate } from './update.js';
async function updateBadge() {
  try {
    const u = await checkUpdate();
    await chrome.action.setBadgeText({ text: u.available ? 'MỚI' : '' });
    if (u.available) {
      await chrome.action.setBadgeBackgroundColor({ color: '#f47a20' });
      const { updNotified, updSeen, remoteOwner } = await chrome.storage.local.get(['updNotified', 'updSeen', 'remoteOwner']);
      const boss = remoteOwner && remoteOwner.role === 'manager';
      const seen = updSeen && updSeen.v === u.latest ? updSeen : { v: u.latest, at: Date.now() };
      if (seen !== updSeen) await chrome.storage.local.set({ updSeen: seen });
      // Trưởng phòng: báo bấm nâng cấp cả phòng. Nhân viên: máy tự lên khi Trưởng phòng duyệt nên không báo. Quá 2 giờ vẫn chưa có trong thư mục cài: máy chưa bật tự cập nhật.
      if (updNotified !== u.latest && ((boss && u.ready) || (!u.ready && Date.now() - seen.at > 2 * 3600e3))) {
        deviceCall('event', { kind: 'update', text: `⬆ GM Scanner có bản mới ${u.latest} (máy đang dùng ${u.current}).\n` + (u.ready ? 'Mở GM Scanner trên máy tính, bấm nút "⟳ Nâng cấp cả phòng": máy anh lên trước, chạy ổn thì các máy nhân viên tự lên theo.' : 'Máy này chưa bật tự cập nhật. Trên máy tính: mở thư mục cài GM Scanner → bấm đúp file CAP-NHAT-GM-SCANNER → bấm nút "⟳ Nâng cấp" trong GM Scanner. Từ lần sau máy tự lên khi Trưởng phòng duyệt.'), log: 'Có bản GM Scanner ' + u.latest })
          .then(() => chrome.storage.local.set({ updNotified: u.latest })).catch(() => {});
      }
    }
  } catch (e) { /* mất mạng */ }
}
chrome.alarms.get('gm-update').then(x => { if (!x || x.periodInMinutes !== 30) chrome.alarms.create('gm-update', { periodInMinutes: 30, delayInMinutes: 1 }); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'gm-update') updateBadge(); });
chrome.runtime.onStartup.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);
// Trưởng phòng duyệt bản mới → máy này tự nâng cấp khi rảnh (release.js)
const relTick = () => releaseTick({ call: deviceCall, isBusy: async () => { await loadJob(); return (JOB && JOB.status === 'running') || V.running || remoteBusy(); } }).catch(() => {});
chrome.alarms.get('gm-release').then(x => { if (!x) chrome.alarms.create('gm-release', { periodInMinutes: 5, delayInMinutes: 0.5 }); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'gm-release') relTick(); });
setTimeout(relTick, 15000);
ensureWatcher();
const classFields = (rec) => { const c = classifyPlace(rec); return { segment: c.segment, model: c.model, offer: c.offer, zalo: c.zalo, classReason: c.reason }; };
import { initRemote, ensureRemote, remoteOnJob, deviceCall, remoteBusy } from './remote.js';
import { releaseTick } from './release.js';

// Các mã xã/phường thuộc địa bàn đã chọn của phiên hiện tại
let SEL = { jobId: null, set: null };
function selectedWards() {
  if (SEL.jobId !== JOB.id) SEL = { jobId: JOB.id, set: new Set(JOB.config.area.flatMap(p => p.wards.map(w => w.c))) };
  return SEL.set;
}

// ---------- Trang quản lý ----------
// Bấm biểu tượng extension => mở (hoặc chuyển tới) tab trang quản lý.
const APP_URL = chrome.runtime.getURL('app.html');
async function openApp() {
  const tabs = await chrome.tabs.query({ url: APP_URL + '*' });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true }).catch(() => {});
    return;
  }
  await chrome.tabs.create({ url: APP_URL });
}
chrome.action.onClicked.addListener(() => { openApp(); });
chrome.runtime.onInstalled.addListener(() => { openApp(); });

async function requireLicense(force) {
  const v = await verifyLicense({ force });
  if (!v.ok) throw new Error('Tài khoản: ' + v.reason + ' Hãy bấm F5 tải lại trang rồi đăng nhập lại.');
  return v;
}

// ---------- Trạng thái ----------
let JOB = null;            // lưu trong chrome.storage.local
const S = {
  queue: null,             // danh sách task đang chờ (trong bộ nhớ)
  alive: {},               // slot -> true khi worker đang chạy
  current: {},             // slot -> câu tìm đang quét
  slots: {},               // slot -> { tabId }
  winId: null,             // cửa sổ quét chung chứa các tab
  winPromise: null,
  spareTab: null,          // tab trống có sẵn khi vừa tạo cửa sổ
  log: [],
  detail: [],              // hàng đợi đọc trang chi tiết dùng chung giữa các tab
  collecting: 0,           // số tab đang cuộn danh sách (tab rảnh chờ để giúp đọc chi tiết)
  prev: {},                // slot -> tên địa điểm vừa đọc (để nhận ra khung chi tiết đã đổi)
};

async function loadJob() {
  if (!JOB) {
    JOB = (await chrome.storage.local.get('job')).job || null;
    if (JOB) await reconcileJob();
  }
  return JOB;
}

// Đối soát phiên hiện tại với kho dữ liệu thật: số địa điểm luôn đếm từ dữ liệu đang lưu,
// và phiên luôn có mặt trong Lịch sử (phiên quét từ bản cũ có thể thiếu mã phiên hoặc chưa có trong Lịch sử).
async function reconcileJob() {
  try {
    if (!JOB.id) JOB.id = JOB.startedAt || Date.now();
    const count = await db.countByIndex('places', 'jobId', JOB.id);
    if (JOB.status !== 'running' && count !== JOB.places) {
      JOB.placesBefore = JOB.places;
      JOB.places = count;
      if (!count && JOB.placesBefore) {
        JOB.dataLost = true;
        JOB.lostAt = Date.now();
        log(`⚠ Phát hiện mất dữ liệu: phiên ghi ${JOB.placesBefore} địa điểm nhưng kho trên máy còn 0. Bản ${chrome.runtime.getManifest().version}, mã extension ${chrome.runtime.id}.`);
      }
    }
    chrome.storage.local.set({ job: JOB });
    await db.put('jobs', JSON.parse(JSON.stringify(JOB)));
  } catch (e) { /* bỏ qua, lần sau thử lại */ }
}

let saveTimer = null;
function saveJob(immediate) {
  if (!JOB) return;
  JOB.updatedAt = Date.now();
  const doSave = () => {
    saveTimer = null;
    chrome.storage.local.set({ job: JOB });
    db.put('jobs', JSON.parse(JSON.stringify(JOB))).catch((e) => log('⚠ Lỗi ghi kho dữ liệu (jobs): ' + (e && e.message || e)));
    broadcast();
    reportJob(immediate);
    remoteOnJob(JOB).catch(() => {}); // báo Telegram khi trạng thái đổi (nếu bật điều khiển từ xa)
  };
  if (immediate) { clearTimeout(saveTimer); return doSave(); }
  if (!saveTimer) saveTimer = setTimeout(doSave, 400);
}

let logTimer = null;
function log(msg) {
  const t = new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit' });
  S.log.push(`[${t}] ${msg}`);
  if (S.log.length > 300) S.log.splice(0, S.log.length - 300);
  broadcast();
  // lưu nhật ký để không mất khi extension / trình duyệt khởi động lại
  clearTimeout(logTimer);
  logTimer = setTimeout(() => chrome.storage.local.set({ scanLog: S.log }).catch(() => {}), 500);
}
chrome.storage.local.get('scanLog').then(({ scanLog }) => {
  if (Array.isArray(scanLog) && !S.log.length) { S.log = scanLog.concat(S.log); broadcast(); }
}).catch(() => {});

function snapshot() {
  return { job: JOB, current: S.current, log: S.log.slice(-80), workers: Object.keys(S.alive).length, verify: vSnapshot() };
}

let bcTimer = null;
function broadcast() {
  if (bcTimer) return;
  bcTimer = setTimeout(() => {
    bcTimer = null;
    chrome.runtime.sendMessage({ type: 'state', state: snapshot() }).catch(() => {});
  }, 300);
}

// ---------- Báo chiến dịch về máy chủ (Trưởng phòng xem ai quét chiến dịch nào) ----------
let lastReport = 0, lastReportStatus = '';
function jobSummary(j) {
  const v = j.verify;
  return {
    id: j.id, startedAt: j.startedAt, status: j.status,
    keywords: (j.config.keywords || []).map(k => k.label).join(', '),
    area: (j.config.area || []).map(p => p.s + (p.wards.length < 6 ? ': ' + p.wards.map(w => w.n).join(', ') : '')).join(' | '),
    wards: (j.config.area || []).reduce((a, p) => a + p.wards.length, 0),
    done: j.done, total: j.total, places: j.places, errors: j.errors,
    verify: v && !v.error ? `${v.accuracy}% khớp (${v.checked} điểm)${v.searches ? `, sót ${v.missing}/${v.foundInSearches}` : ''}` : '',
  };
}
async function reportJob(force, job = JOB) {
  try {
    if (!job || !job.id || !job.config) return;
    const now = Date.now();
    // đang chạy: tối đa 2 phút báo 1 lần; đổi trạng thái hoặc kết thúc: báo ngay
    if (!force && job.status === lastReportStatus && now - lastReport < 120000) return;
    lastReport = now; lastReportStatus = job.status;
    const lic = await getLicense();
    if (!lic) return;
    const machineId = await getMachineId();
    await api('logJob', { username: lic.username, token: lic.token, machineId, job: jobSummary(job) });
  } catch (e) { /* mất mạng: lần báo sau sẽ gửi lại trạng thái mới nhất */ }
}

// ---------- Tạo việc ----------
async function startJob(config) {
  await loadJob();
  if (JOB && JOB.status === 'running') throw new Error('Đang có phiên quét chạy.');
  if (Object.keys(S.alive).length) throw new Error('Các tab cũ đang dừng lại, vui lòng thử lại sau vài giây.');
  await requireLicense(true);
  await closeAllWindows();
  await db.clear('tasks');
  // Phiên cũ (nếu dừng giữa chừng) vẫn giữ trong Lịch sử với trạng thái "Đã dừng"
  if (JOB && ['paused', 'captcha'].includes(JOB.status)) { JOB.status = 'stopped'; saveJob(true); }

  const tasks = [];
  let id = 0;
  for (const p of config.area) {
    for (const w of p.wards) {
      for (const kw of config.keywords) {
        for (const q of kw.queries) {
          tasks.push({
            id: ++id, keyword: kw.label, query: `${q} ${w.n}, ${p.s}`,
            provinceCode: p.c, province: p.s, wardCode: w.c, ward: w.n, street: w.street || '',
            status: 'pending', tries: 0,
          });
        }
      }
    }
  }
  if (!tasks.length) throw new Error('Chưa chọn từ khóa hoặc địa bàn.');
  await db.putMany('tasks', tasks);

  S.queue = tasks.slice();
  S.detail = [];
  S.log = [];
  S.warnedHidden = false;
  const lic = await getLicense().catch(() => null);
  JOB = {
    id: Date.now(), status: 'running', config, createdBy: lic ? lic.username : '',
    total: tasks.length, done: 0, errors: 0, places: 0,
    startedAt: Date.now(), runMs: 0, runSince: Date.now(), updatedAt: Date.now(),
  };
  saveJob(true);
  log(`Bắt đầu: ${tasks.length} lượt tìm, ${config.concurrency} ${config.windowMode === 'single' ? 'tab trong 1 cửa sổ (chạy lần lượt)' : 'cửa sổ chạy song song'}.`);
  launch();
}

async function rebuildQueue() {
  const all = await db.getAll('tasks');
  S.queue = all.filter(t => t.status === 'pending' || t.status === 'running')
    .sort((a, b) => a.id - b.id);
}

async function resume() {
  await loadJob();
  if (!JOB) throw new Error('Chưa có phiên quét.');
  await requireLicense(true);
  if (!S.queue || Object.keys(S.alive).length === 0) await rebuildQueue();
  if (!S.queue.length) { JOB.status = 'done'; saveJob(true); return; }
  JOB.status = 'running';
  JOB.runSince = Date.now();
  saveJob(true);
  log('Tiếp tục quét.');
  launch();
}

// Bot Kiểm duyệt (dashboard) yêu cầu quét lại: chỉ chạy lại các lượt tìm lỗi / danh sách tải không hết của phiên vừa xong,
// địa điểm đã có giữ nguyên. Phiên không thu được địa điểm nào thì chạy lại toàn bộ lượt tìm.
async function rescan(jobId) {
  await loadJob();
  if (!JOB || String(JOB.id) !== String(jobId)) return { skip: true, text: 'Máy đã chuyển sang phiên quét khác.' };
  if (JOB.status === 'running') return { ok: true, n: 0 };
  if (JOB.status !== 'done') return { skip: true, text: 'Phiên quét đã được dừng.' };
  if (Object.keys(S.alive).length) throw new Error('Các tab cũ đang dừng lại, chưa quét lại được.');
  await requireLicense(true);
  const all = await db.getAll('tasks');
  const bad = JOB.places ? all.filter(t => t.status !== 'done' || t.incomplete) : all;
  if (!bad.length) return { ok: true, complete: true, n: 0 };
  for (const t of bad) { t.status = 'pending'; t.tries = 0; t.incomplete = false; t.capped = false; delete t.err; }
  await db.putMany('tasks', bad);
  const rest = all.filter(t => t.status === 'done');
  JOB.done = rest.length;
  JOB.errors = 0;
  JOB.incomplete = 0;
  JOB.capped = rest.filter(t => t.capped).length;
  JOB.rescans = (JOB.rescans || 0) + 1;
  delete JOB.finishedAt;
  S.queue = bad.sort((a, b) => a.id - b.id);
  S.detail = [];
  JOB.status = 'running';
  JOB.runSince = Date.now();
  saveJob(true);
  log(`🛡 Bot Kiểm duyệt: quét lại ${bad.length} lượt tìm còn thiếu.`);
  launch();
  return { ok: true, n: bad.length };
}

function accumulateRunTime() {
  if (JOB && JOB.runSince) { JOB.runMs = (JOB.runMs || 0) + (Date.now() - JOB.runSince); JOB.runSince = null; }
}

async function pause(reason) {
  await loadJob();
  if (!JOB || JOB.status !== 'running') return;
  accumulateRunTime();
  JOB.status = 'paused';
  saveJob(true);
  log(reason || 'Đã tạm dừng.');
}

async function stop() {
  await loadJob();
  if (!JOB) return;
  if (JOB.status === 'running') accumulateRunTime();
  if (JOB.status !== 'done') JOB.status = 'stopped';
  saveJob(true);
  log('Đã dừng và đóng các cửa sổ quét.');
  await closeAllWindows();
}

// ---------- Cửa sổ quét ----------
// Google Maps CHỈ tải dữ liệu khi trang đang hiển thị trên màn hình (tab nằm sau / cửa sổ bị che kín
// sẽ đứng im). Vì vậy mặc định mỗi tab quét nằm trong 1 cửa sổ riêng, các cửa sổ xếp so le để
// cửa sổ nào cũng lộ ra một phần => cả 3 cùng hiển thị và chạy song song thật sự.
// Chế độ 'single' (gom 1 cửa sổ) vẫn giữ để ai cần gọn, nhưng các tab phải chạy lần lượt.
const MAPS_HOME = 'https://www.google.com/maps?hl=vi';
const multiWin = () => (JOB && JOB.config && JOB.config.windowMode) !== 'single';

async function ensureTab(slot) {
  const s = S.slots[slot];
  if (s) {
    try { await chrome.tabs.get(s.tabId); return s.tabId; } catch (e) { delete S.slots[slot]; }
  }
  let tabId;
  if (multiWin()) {
    const sc = JOB.config.screen || { w: 1600, h: 900, left: 0, top: 0 };
    const n = JOB.config.concurrency || 3;
    const width = Math.max(1150, Math.min(1280, sc.w - 40 * (n - 1)));
    const height = Math.max(650, Math.min(sc.h - 40 * (n - 1), 900));
    const win = await chrome.windows.create({
      url: MAPS_HOME, type: 'normal', focused: false,
      left: Math.max(sc.left, sc.left + sc.w - width - 40 * slot), top: sc.top + 40 * slot, width, height,
    });
    tabId = win.tabs[0].id;
    S.slots[slot] = { tabId, winId: win.id };
  } else {
    const winId = await ensureWindow();
    if (S.spareTab) {
      tabId = S.spareTab;
      S.spareTab = null;
      await chrome.tabs.update(tabId, { url: MAPS_HOME });
    } else {
      const t = await chrome.tabs.create({ windowId: winId, url: MAPS_HOME, active: false });
      tabId = t.id;
    }
    S.slots[slot] = { tabId, winId };
  }
  await waitComplete(tabId, 30000);
  return tabId;
}

// Chế độ gom 1 cửa sổ: một cửa sổ quét chung chứa các tab.
async function ensureWindow() {
  if (S.winId) {
    try { await chrome.windows.get(S.winId); return S.winId; } catch (e) { S.winId = null; }
  }
  if (!S.winPromise) {
    S.winPromise = (async () => {
      const sc = JOB.config.screen || { w: 1600, h: 900, left: 0, top: 0 };
      const width = Math.max(1150, Math.min(1300, Math.round(sc.w * 0.7)));
      const height = Math.max(650, Math.round(sc.h * 0.85));
      const win = await chrome.windows.create({
        url: 'about:blank', type: 'normal', focused: false,
        left: Math.max(sc.left, sc.left + sc.w - width), top: sc.top, width, height,
      });
      S.winId = win.id;
      S.spareTab = win.tabs[0].id;
      return win.id;
    })().finally(() => { S.winPromise = null; });
  }
  return S.winPromise;
}

async function closeAllWindows() {
  const wins = new Set(Object.values(S.slots).map(s => s.winId).filter(Boolean));
  if (S.winId) wins.add(S.winId);
  for (const w of wins) { try { await chrome.windows.remove(w); } catch (e) { /* đã đóng */ } }
  S.winId = null;
  S.spareTab = null;
  for (const k of Object.keys(S.slots)) delete S.slots[k];
}

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === S.winId) { S.winId = null; S.spareTab = null; }
  for (const k of Object.keys(S.slots)) if (S.slots[k].winId === windowId) delete S.slots[k];
});
chrome.tabs.onRemoved.addListener((tabId) => {
  for (const k of Object.keys(S.slots)) if (S.slots[k].tabId === tabId) delete S.slots[k];
});

// Chế độ gom 1 cửa sổ: mỗi lần cuộn / bấm phải đưa tab lên trước (lần lượt từng tab).
// Chế độ nhiều cửa sổ: mỗi cửa sổ tự hiển thị, không cần chờ nhau.
let focusChain = Promise.resolve();
function withFocus(tabId, fn) {
  if (multiWin()) return Promise.resolve().then(fn).catch(() => null);
  const run = async () => {
    try {
      await chrome.tabs.update(tabId, { active: true });
      await sleep(120);
      const r = await fn();
      await sleep(200);
      return r;
    } catch (e) { return null; }
  };
  const p = focusChain.then(run, run);
  focusChain = p.catch(() => {});
  return p;
}

function waitComplete(tabId, timeout) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => { if (done) return; done = true; chrome.tabs.onUpdated.removeListener(l); clearTimeout(t); resolve(ok); };
    const l = (id, info) => { if (id === tabId && info.status === 'complete') finish(true); };
    chrome.tabs.onUpdated.addListener(l);
    const t = setTimeout(() => finish(false), timeout);
    chrome.tabs.get(tabId).then(tab => { if (tab.status === 'complete') finish(true); }).catch(() => finish(false));
  });
}

function navigate(tabId, url, timeout = 30000) {
  return new Promise((resolve) => {
    let done = false, sawLoading = false;
    const finish = (ok) => { if (done) return; done = true; chrome.tabs.onUpdated.removeListener(l); clearTimeout(t); resolve(ok); };
    const l = (id, info) => {
      if (id !== tabId) return;
      if (info.status === 'loading') sawLoading = true;
      if (info.status === 'complete' && sawLoading) finish(true);
    };
    chrome.tabs.onUpdated.addListener(l);
    const t = setTimeout(() => finish(false), timeout);
    chrome.tabs.update(tabId, { url }).catch(() => finish(false));
  });
}

async function exec(tabId, func, args) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return r ? r.result : undefined;
}

async function tabBlocked(tabId) {
  try { const t = await chrome.tabs.get(tabId); return /\/sorry\//.test(t.url || ''); } catch (e) { return false; }
}

// ---------- Worker ----------
function launch() {
  const n = JOB.config.concurrency;
  for (let slot = 0; slot < n; slot++) {
    if (!S.alive[slot]) worker(slot);
  }
}

const running = () => JOB && JOB.status === 'running';

async function waitWhileRunning(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!running()) return false;
    await sleep(Math.min(500, end - Date.now()));
  }
  return running();
}

async function worker(slot) {
  S.alive[slot] = true;
  // Các tab khởi động lệch nhau để không gửi yêu cầu cùng lúc
  await sleep(slot * 2500);
  try {
    while (running()) {
      const task = S.queue && S.queue.shift();
      if (!task) {
        // Hết lượt tìm mới: giúp các tab khác đọc trang chi tiết thay vì đứng chơi
        if (JOB.config.mode === 'full' && S.detail.length) {
          const j = takeDetail(slot);
          if (j) {
            S.current[slot] = '↳ đọc chi tiết: ' + (j.item.name || '');
            broadcast();
            let tabId;
            try { tabId = await ensureTab(slot); }
            catch (e) { S.detail.push(j); await sleep(1000); continue; }   // trả việc lại hàng đợi
            const r = await doDetail(slot, tabId, j);
            if (r === 'blocked') { await onBlocked(slot); break; }
            continue;
          }
        }
        if (S.collecting > 0 || S.detail.length) { await sleep(500); continue; }   // tab khác sắp có việc chia
        break;
      }
      task.status = 'running';
      await db.put('tasks', task);
      S.current[slot] = task.query;
      broadcast();

      let res;
      try { res = await runTask(slot, task); }
      catch (e) { res = { error: String(e && e.message || e) }; }

      if (res.blocked) {
        task.status = 'pending';
        await db.put('tasks', task);
        S.queue.unshift(task);
        await onBlocked(slot);
        break;
      }
      if (res.interrupted) {
        task.status = 'pending';
        await db.put('tasks', task);
        S.queue.unshift(task);
        break;
      }
      if (res.stalled && !res.error && (task.tries || 0) < 2) {
        // Danh sách đứng im giữa chừng => quét lại sau (địa điểm đã lấy được thì giữ, lần sau không mở lại)
        task.tries = (task.tries || 0) + 1;
        task.status = 'pending';
        S.queue.push(task);
        log(`⟳ ${task.query}: danh sách dừng ở ${res.found} kết quả, chưa thấy "đã xem hết" → sẽ quét lại để không bỏ sót.`);
      } else if (res.error) {
        task.tries = (task.tries || 0) + 1;
        if (task.tries < 3) {
          task.status = 'pending';
          S.queue.push(task);
          log(`Lỗi, sẽ thử lại: ${task.query} (${res.error})`);
        } else {
          task.status = 'error';
          task.err = res.error;
          JOB.errors++;
          JOB.done++;
          log(`✗ Bỏ qua sau 3 lần lỗi: ${task.query}`);
        }
      } else {
        task.status = 'done';
        task.found = res.found;
        task.added = res.added;
        task.capped = !!res.capped;
        task.incomplete = !!res.stalled;
        JOB.done++;
        if (res.capped) JOB.capped = (JOB.capped || 0) + 1;
        if (res.stalled) JOB.incomplete = (JOB.incomplete || 0) + 1;
        if (res.unverified) JOB.unverified = (JOB.unverified || 0) + res.unverified;
        const note = res.capped ? ' ⚠ chạm giới hạn ~120 kết quả của Google, có thể còn sót'
          : res.stalled ? ' ⚠ danh sách không tải hết sau 3 lần thử' : '';
        log(`✓ ${task.query}: ${res.found} kết quả, ${res.added} mới${res.unverified ? `, ${res.unverified} chưa đọc được chi tiết` : ''}${note}`);
      }
      await db.put('tasks', task);
      saveJob();
      const c = JOB.config;
      if (!(await waitWhileRunning(rand(c.searchDelay[0], c.searchDelay[1]) * 1000))) break;
    }
  } finally {
    delete S.alive[slot];
    delete S.current[slot];
    broadcast();
    if (Object.keys(S.alive).length === 0) onAllStopped();
  }
}

async function onAllStopped() {
  if (!JOB) return;
  if (JOB.status === 'running' && S.queue && S.queue.length === 0) {
    accumulateRunTime();
    JOB.status = 'done';
    JOB.finishedAt = Date.now();
    saveJob(true);
    log(`Hoàn tất. Thu được ${JOB.places} địa điểm.` +
      (JOB.capped ? ` ${JOB.capped} lượt tìm chạm giới hạn ~120 của Google (nên chia nhỏ từ khóa/địa bàn để vét thêm).` : '') +
      (JOB.unverified ? ` ${JOB.unverified} địa điểm chưa đọc được trang chi tiết (chỉ có thông tin rút gọn).` : ''));
    notify('Quét xong', `Đã thu ${JOB.places} địa điểm. Mở trang quản lý để tải file Excel.`);
    await closeAllWindows();
  } else if (JOB.status === 'stopped') {
    await closeAllWindows();
  }
}

async function onBlocked(slot) {
  if (JOB.status === 'captcha') return;
  accumulateRunTime();
  JOB.status = 'captcha';
  saveJob(true);
  log('⚠ Google yêu cầu xác minh (captcha). Đã tạm dừng tất cả các tab.');
  notify('Cần xác minh Google', 'Google đang hiện captcha. Hãy xác minh trong cửa sổ quét rồi bấm "Tiếp tục".');
  const s = S.slots[slot];
  if (s) chrome.tabs.update(s.tabId, { active: true }).catch(() => {});
  const w = (s && s.winId) || S.winId;
  if (w) chrome.windows.update(w, { focused: true, state: 'normal' }).catch(() => {});
}

function notify(title, message) {
  chrome.notifications.create({ type: 'basic', iconUrl: 'icons/icon128.png', title, message }).catch(() => {});
}

// Mở danh sách kết quả, cuộn tới hết, trả về các địa điểm.
// Chỉ coi là "đủ" khi Google hiện dòng "Bạn đã xem hết danh sách", hoặc chạm giới hạn ~120 kết quả
// của Google. Nếu danh sách đứng im giữa chừng (mạng chậm, cửa sổ bị che) => báo chưa đủ để quét lại.
const GOOGLE_CAP = 118;
async function collectList(tabId, alive = running) {
  const t0 = Date.now();
  let st;
  while (true) {
    st = await exec(tabId, pageState).catch(() => null);
    if (st) {
      if (st.blocked) return { blocked: true };
      if (st.feed) break;
      if (st.single) return { items: [{ name: st.single, href: st.url, card: '', single: true }], ended: true };
      if (st.noResult && Date.now() - t0 > 3000) return { items: [], ended: true };
    }
    if (Date.now() - t0 > 30000) return { items: [], ended: false, note: 'Không tải được danh sách' };
    if (!alive()) return { interrupted: true };
    await sleep(300);
  }
  let last = -1, lastChange = Date.now(), ended = false, capped = false, stalled = false, hidden = false;
  const t1 = Date.now();
  while (true) {
    if (!alive()) return { interrupted: true };
    const s = await withFocus(tabId, () => exec(tabId, scrollStep));
    if (s && s.blocked) return { blocked: true };
    if (s) {
      if (s.ended) { ended = true; break; }
      if (s.count !== last) { last = s.count; lastChange = Date.now(); }
      if (s.visible === false) hidden = true;
    }
    const idle = Date.now() - lastChange;
    if (last >= GOOGLE_CAP && idle > 6000) { capped = true; break; }
    // Google nghỉ 3–6 giây giữa các trang 20 kết quả; còn ô "đang tải" thì chờ lâu hơn
    if (idle > (s && s.loading ? 30000 : 15000)) { stalled = true; break; }
    if (Date.now() - t1 > 240000) { stalled = true; break; }
    await sleep(multiWin() ? 350 : 800);
  }
  const li = await exec(tabId, listItems).catch(() => null);
  if (!li) return null;
  return { items: li.items, limited: li.limited, ended, capped, stalled, hidden };
}

// Chờ khung chi tiết của ĐÚNG địa điểm hiện ra rồi đọc (tối đa 12 giây).
async function waitPlace(tabId, item, mode, prevName) {
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    await sleep(250);
    const r = await exec(tabId, readPlace, [item.name, item.href, mode, Date.now() - t0, prevName || '']).catch(() => null);
    if (r && (r.blocked || r.ready)) return r;
  }
  return null;
}

const withHl = (href) => href.includes('hl=') ? href : href + (href.includes('?') ? '&' : '?') + 'hl=vi';

async function runTask(slot, task) {
  const c = JOB.config;
  const tabId = await ensureTab(slot);
  const url = 'https://www.google.com/maps/search/' + encodeURIComponent(task.query) + '?hl=vi';
  await navigate(tabId, url);
  if (await tabBlocked(tabId)) return { blocked: true };
  if (!running()) return { interrupted: true };

  S.collecting++;
  let list;
  try { list = await collectList(tabId); } finally { S.collecting--; }
  if (!list) return { error: 'Không đọc được trang' };
  if (list.blocked) return { blocked: true };
  if (list.interrupted) return { interrupted: true };
  if (list.note && !list.items.length) return { error: list.note };
  if (list.limited && !JOB.limited) {
    JOB.limited = true;
    saveJob(true);
    log('⚠ Google Maps đang ở "chế độ bị hạn chế": mỗi lượt tìm chỉ hiện vài kết quả. Hãy đăng nhập tài khoản Google trên Chrome này.');
  }
  if (list.hidden && !S.warnedHidden) {
    S.warnedHidden = true;
    log('⚠ Cửa sổ quét đang bị che kín hoặc thu nhỏ: Google Maps sẽ đứng im. Đừng thu nhỏ / che kín các cửa sổ quét.');
  }

  const terms = (c.keywords.find(k => k.label === task.keyword) || {}).queries || [task.keyword];
  let added = 0, unverified = 0;

  const save = async (item, rec, verified) => {
    const id = placeIdFromHref(item.href);
    const key = JOB.id + '|' + id;
    if (await db.get('places', key)) return;   // tab khác vừa lưu
    const ll = latLngFromHref(item.href);
    // Phường/xã MỚI thực tế của địa điểm, xác định theo tọa độ + ranh giới hành chính sau sáp nhập
    const loc = ll ? await locateWard(ll.lat, ll.lng, task.provinceCode).catch(() => null) : null;
    await db.put('places', {
      key, jobId: JOB.id, id,
      name: rec.name, category: rec.category, address: rec.address, phone: rec.phone, status: rec.status,
      link: shortLink(item.href),
      keyword: task.keyword, keywords: [task.keyword],
      ward: task.ward, wardCode: task.wardCode, province: task.province, provinceCode: task.provinceCode,
      // quét theo tuyến đường: "khớp / trong địa bàn" = địa chỉ nằm trên đường đó
      match: task.street ? onStreet(rec.address, task.street) : loc ? loc.wardCode === task.wardCode : wardMatches(rec.address, task.ward),
      realWardCode: loc ? loc.wardCode : null, realWard: loc ? loc.ward : '',
      realProvinceCode: loc ? loc.provinceCode : null, realProvince: loc ? loc.province : '',
      inArea: task.street ? (onStreet(rec.address, task.street) || selectedWards().has(loc && loc.wardCode)) : loc ? selectedWards().has(loc.wardCode) : null,
      kwMatch: keywordMatches(terms, rec.category, rec.name),
      lat: ll ? ll.lat : null, lng: ll ? ll.lng : null,
      verified, ad: !!item.ad,
      ...classFields(rec),
      seq: Date.now() + Math.random(),
    });
    added++;
    JOB.places++;
    if (!verified) unverified++;
    saveJob();
  };
  // Đọc trang chi tiết: đưa vào hàng đợi dùng chung để các tab đang rảnh cùng đọc (nhanh gấp nhiều lần
  // khi chỉ có 1–2 lượt tìm). Tab sở hữu danh sách bấm thẳng trong danh sách; tab khác mở thẳng trang địa điểm.
  const ctx = { owner: slot, save, pending: 0, listGone: false };

  for (const item of list.items) {
    if (!running()) { dropDetail(ctx); return { interrupted: true }; }
    const key = JOB.id + '|' + placeIdFromHref(item.href);
    const existing = await db.get('places', key);
    if (existing) {
      if (!existing.keywords.includes(task.keyword)) {
        existing.keywords.push(task.keyword);
        existing.kwMatch = existing.kwMatch || keywordMatches(terms, existing.category, existing.name);
      }
      await db.put('places', existing);
      continue;
    }
    const rec = { name: item.name, ...parseCard(item.card, item.name) };
    if (c.mode !== 'full') { await save(item, rec, false); continue; }
    ctx.pending++;
    S.detail.push({ ctx, item, rec, nav: false });
  }

  // Tab này cũng đọc, đến khi mọi địa điểm của lượt tìm đã xong (tab khác có thể đang đọc phần còn lại)
  while (ctx.pending > 0) {
    if (!running()) { dropDetail(ctx); return { interrupted: true }; }
    const j = takeDetail(slot);
    if (!j) { await sleep(300); continue; }
    const r = await doDetail(slot, tabId, j);
    if (r === 'blocked') { dropDetail(ctx); return { blocked: true }; }
  }
  return { found: list.items.length, added, ended: list.ended, capped: list.capped, stalled: list.stalled, unverified };
}

// ---------- Hàng đợi đọc trang chi tiết dùng chung giữa các tab ----------
// Tab sở hữu lượt tìm lấy việc của chính nó từ đầu hàng (bấm trong danh sách, nhanh);
// tab khác lấy từ cuối hàng và mở thẳng trang địa điểm.
function takeDetail(slot) {
  const own = S.detail.findIndex(j => j.ctx.owner === slot && !j.nav && !j.ctx.listGone);
  if (own >= 0) return S.detail.splice(own, 1)[0];
  return S.detail.length ? S.detail.pop() : null;
}
function dropDetail(ctx) { S.detail = S.detail.filter(j => j.ctx !== ctx); }

async function doDetail(slot, tabId, j) {
  const { ctx, item, rec } = j;
  const c = JOB.config;
  let requeued = false;
  try {
    if (await db.get('places', JOB.id + '|' + placeIdFromHref(item.href))) return 'skip';   // tab khác vừa lưu
    let d = null;
    if (ctx.owner === slot && item.single) {
      d = await waitPlace(tabId, item, 'read', S.prev[slot]);
    } else if (ctx.owner === slot && !j.nav && !ctx.listGone) {
      const r = await withFocus(tabId, () => exec(tabId, clickPlace, [item.href]));
      if (!r || r.needNav) ctx.listGone = true;
      else d = await waitPlace(tabId, item, 'click', S.prev[slot]);
      if (d && d.blocked) return 'blocked';
      if (!(d && d.ready)) {
        // bấm trong danh sách không được => để tab nào rảnh mở thẳng trang (đúng theo mã địa điểm)
        j.nav = true; S.detail.push(j); requeued = true;
        return 'requeued';
      }
    } else {
      if (ctx.owner === slot) ctx.listGone = true;   // tab sở hữu rời danh sách
      await navigate(tabId, withHl(item.href));
      if (await tabBlocked(tabId)) return 'blocked';
      d = await waitPlace(tabId, item, 'read', S.prev[slot]);
      if (d && d.blocked) return 'blocked';
    }
    if (d && d.ready) {
      for (const k of ['name', 'category', 'address', 'phone', 'status']) if (d.data[k]) rec[k] = d.data[k];
      S.prev[slot] = d.data.name;
      await ctx.save(item, rec, true);
    } else {
      await ctx.save(item, rec, false);   // vẫn lưu thông tin rút gọn, đánh dấu "chưa đối chiếu"
    }
    return 'ok';
  } catch (e) {
    // lỗi bất ngờ (tab bị đóng...): vẫn giữ thông tin rút gọn, không để lượt tìm chờ mãi
    if (!requeued) await ctx.save(item, rec, false).catch(() => {});
    return 'error';
  } finally {
    if (!requeued) ctx.pending--;
    await waitWhileRunning(rand(c.placeDelay[0], c.placeDelay[1]) * 1000);
  }
}

// ================= KIỂM TRA CHẤT LƯỢNG =================
// 1) Đối chiếu thông tin: mở lại ĐÚNG trang của từng địa điểm (theo mã Google), đọc lại và so với dữ liệu đã lưu.
//    Khác nhau thì cập nhật theo bản mới nhất và ghi rõ trường nào đã đổi.
// 2) Đo độ đủ: quét lại một số lượt tìm (từ khóa × xã/phường) chọn ngẫu nhiên, địa điểm nào Google trả về mà
//    dữ liệu chưa có => tính là SÓT và bổ sung luôn vào phiên.
const V = { running: false, stop: false, jobId: null, phase: '', done: 0, total: 0, result: null, wins: [] };
function vSnapshot() {
  const { running, jobId, phase, done, total, result } = V;
  return { running, jobId, phase, done, total, result };
}
const vAlive = () => V.running && !V.stop;
const digitsOnly = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return d; };
const cmpText = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

async function vOpenTabs(n, screen) {
  const sc = screen || { w: 1600, h: 900, left: 0, top: 0 };
  const width = Math.max(1150, Math.min(1280, sc.w - 40 * (n - 1)));
  const height = Math.max(650, Math.min(sc.h - 40 * (n - 1), 900));
  const tabs = [];
  for (let i = 0; i < n; i++) {
    const win = await chrome.windows.create({
      url: MAPS_HOME, type: 'normal', focused: false,
      left: Math.max(sc.left, sc.left + sc.w - width - 40 * i), top: sc.top + 40 * i, width, height,
    });
    V.wins.push(win.id);
    tabs.push(win.tabs[0].id);
  }
  for (const t of tabs) await waitComplete(t, 30000);
  return tabs;
}
async function vCloseTabs() {
  for (const w of V.wins) { try { await chrome.windows.remove(w); } catch (e) { /* đã đóng */ } }
  V.wins = [];
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Đọc lại 1 địa điểm theo mã. Trả về dữ liệu mới hoặc null.
async function vRead(tabId, place, prevName) {
  await navigate(tabId, 'https://www.google.com/maps?ftid=' + place.id + '&hl=vi');
  if (await tabBlocked(tabId)) return { blocked: true };
  return waitPlace(tabId, { name: place.name, href: 'x!1s' + place.id }, 'read', prevName);
}

async function startVerify(jobId, opts) {
  await loadJob();
  if (JOB && JOB.status === 'running') throw new Error('Đang có chiến dịch quét chạy. Tạm dừng hoặc đợi quét xong rồi mới kiểm tra.');
  if (V.running) throw new Error('Đang kiểm tra một phiên khác.');
  await requireLicense(true);
  const job = await db.get('jobs', jobId);
  if (!job) throw new Error('Không tìm thấy phiên quét.');
  const places = await db.byIndex('places', 'jobId', jobId);
  if (!places.length) throw new Error('Phiên này chưa có dữ liệu.');
  Object.assign(V, { running: true, stop: false, jobId, phase: 'Mở cửa sổ kiểm tra…', done: 0, total: 0, result: null });
  broadcast();
  runVerify(job, places, opts).catch(e => { V.result = { error: String(e && e.message || e) }; })
    .finally(async () => { V.running = false; V.phase = ''; await vCloseTabs(); broadcast(); });
}

async function runVerify(job, places, opts) {
  const conc = Math.max(1, Math.min(3, opts.concurrency || 3));
  const sample = opts.sample === 'all' ? places.length : Math.min(places.length, Number(opts.sample) || 100);
  const searches = Math.max(0, Number(opts.searches) || 0);
  const picked = shuffle(places.filter(p => /^0x/i.test(p.id || ''))).slice(0, sample);
  const tabs = await vOpenTabs(conc, job.config.screen);
  const res = { checked: 0, same: 0, changed: 0, failed: 0, fields: {}, searches: 0, missing: 0, added: 0, foundInSearches: 0, at: Date.now() };

  // ---- 1) Đối chiếu thông tin ----
  V.phase = 'Đối chiếu thông tin từng địa điểm'; V.total = picked.length; V.done = 0; broadcast();
  const queue = picked.slice();
  await Promise.all(tabs.map(async (tabId) => {
    let prev = '';
    while (vAlive() && queue.length) {
      const p = queue.shift();
      const d = await vRead(tabId, p, prev).catch(() => null);
      if (d && d.blocked) { V.stop = true; res.blocked = true; break; }
      const rec = await db.get('places', p.key);
      if (!rec) { V.done++; continue; }
      res.checked++;
      if (d && d.ready) {
        prev = d.data.name;
        const diff = [];
        const n = d.data;
        if (cmpText(n.name) !== cmpText(rec.name)) diff.push('Tên');
        if (n.category && cmpText(n.category) !== cmpText(rec.category)) diff.push('Ngành');
        if (n.address && cmpText(n.address) !== cmpText(rec.address)) diff.push('Địa chỉ');
        if (digitsOnly(n.phone) !== digitsOnly(rec.phone)) diff.push('SĐT');
        if (n.status !== rec.status) diff.push('Trạng thái');
        if (diff.length) {
          res.changed++;
          for (const k of diff) res.fields[k] = (res.fields[k] || 0) + 1;
          rec.before = { name: rec.name, category: rec.category, address: rec.address, phone: rec.phone, status: rec.status };
          for (const k of ['name', 'category', 'address', 'phone', 'status']) if (n[k] || k === 'phone') rec[k] = n[k] || '';
          rec.checkResult = 'Đã sửa theo Google: ' + diff.join(', ');
        } else { res.same++; rec.checkResult = 'Khớp'; }
        rec.verified = true;
      } else { res.failed++; rec.checkResult = 'Không mở lại được'; }
      rec.checkedAt = Date.now();
      await db.put('places', rec);
      V.done++; broadcast();
      await sleep(rand(300, 700));
    }
  }));

  // ---- 2) Đo độ đủ: quét lại một số lượt tìm ----
  if (searches && vAlive()) {
    const combos = [];
    for (const p of job.config.area) for (const w of p.wards) for (const k of job.config.keywords) {
      combos.push({ p, w, k, q: (k.queries && k.queries[0]) || k.label });
    }
    const pickedSearch = shuffle(combos).slice(0, searches);
    const have = new Set((await db.byIndex('places', 'jobId', job.id)).map(x => x.id));
    const sel = new Set(job.config.area.flatMap(p => p.wards.map(w => w.c)));
    V.phase = 'Quét lại mẫu để đo độ sót'; V.total = pickedSearch.length; V.done = 0; broadcast();
    const sq = pickedSearch.slice();
    await Promise.all(tabs.map(async (tabId) => {
      let prev = '';
      while (vAlive() && sq.length) {
        const c = sq.shift();
        const query = `${c.q} ${c.w.n}, ${c.p.s}`;
        await navigate(tabId, 'https://www.google.com/maps/search/' + encodeURIComponent(query) + '?hl=vi');
        if (await tabBlocked(tabId)) { V.stop = true; res.blocked = true; break; }
        const list = await collectList(tabId, vAlive);
        if (!list || list.blocked || list.interrupted) { V.done++; continue; }
        res.searches++;
        res.foundInSearches += list.items.length;
        for (const item of list.items) {
          if (!vAlive()) break;
          const id = placeIdFromHref(item.href);
          if (have.has(id)) continue;
          have.add(id);
          res.missing++;
          // bổ sung địa điểm bị sót, đọc đúng trang chi tiết
          await navigate(tabId, withHl(item.href));
          const d = await waitPlace(tabId, item, 'read', prev);
          const rec = { name: item.name, ...parseCard(item.card, item.name) };
          if (d && d.ready) { for (const k of ['name', 'category', 'address', 'phone', 'status']) if (d.data[k]) rec[k] = d.data[k]; prev = d.data.name; }
          const ll = latLngFromHref(item.href);
          const loc = ll ? await locateWard(ll.lat, ll.lng, c.p.c).catch(() => null) : null;
          await db.put('places', {
            key: job.id + '|' + id, jobId: job.id, id,
            name: rec.name, category: rec.category, address: rec.address, phone: rec.phone, status: rec.status,
            link: shortLink(item.href), keyword: c.k.label, keywords: [c.k.label],
            ward: c.w.n, wardCode: c.w.c, province: c.p.s, provinceCode: c.p.c,
            match: c.w.street ? onStreet(rec.address, c.w.street) : loc ? loc.wardCode === c.w.c : wardMatches(rec.address, c.w.n),
            realWardCode: loc ? loc.wardCode : null, realWard: loc ? loc.ward : '',
            realProvinceCode: loc ? loc.provinceCode : null, realProvince: loc ? loc.province : '',
            inArea: c.w.street ? (onStreet(rec.address, c.w.street) || sel.has(loc && loc.wardCode)) : loc ? sel.has(loc.wardCode) : null,
            kwMatch: keywordMatches(c.k.queries || [c.k.label], rec.category, rec.name),
            lat: ll ? ll.lat : null, lng: ll ? ll.lng : null,
            verified: !!(d && d.ready), ad: !!item.ad, checkResult: 'Bổ sung khi kiểm tra (lần quét trước bị sót)',
            ...classFields(rec),
            seq: Date.now() + Math.random(),
          });
          res.added++;
        }
        V.done++; broadcast();
        await sleep(rand(1500, 3000));
      }
    }));
  }

  res.accuracy = res.checked ? Math.round((res.same / res.checked) * 1000) / 10 : 0;
  res.missRate = res.foundInSearches ? Math.round((res.missing / res.foundInSearches) * 1000) / 10 : 0;
  res.stopped = V.stop && !res.blocked;
  V.result = res;
  // lưu kết quả vào phiên
  const total = (await db.byIndex('places', 'jobId', job.id)).length;
  const upd = { ...job, places: total, verify: res };
  await db.put('jobs', upd);
  if (JOB && JOB.id === job.id) { JOB.places = total; JOB.verify = res; saveJob(true); }
  else reportJob(true, upd);
}

// ---------- Tin nhắn từ trang quản lý ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'hb') return false; // giữ service worker thức trong lúc cuộn
  (async () => {
    await loadJob();
    switch (msg.type) {
      case 'getState': break;
      case 'start': await startJob(msg.config); break;
      case 'pause': await pause(); break;
      case 'resume': await resume(); break;
      case 'stop': await stop(); break;
      case 'focusWindows': focusWindows(); break;
      case 'verify': await startVerify(msg.jobId, msg.opts || {}); break;
      case 'verifyStop': V.stop = true; break;
      case 'logout':
        // đăng xuất khi đang quét => tạm dừng
        if (JOB && JOB.status === 'running') await pause('Đã tạm dừng vì tài khoản đăng xuất.');
        break;
    }
    return snapshot();
  })().then(sendResponse, (e) => sendResponse({ error: String(e && e.message || e), ...snapshot() }));
  return true;
});

function focusWindows() {
  for (const w of new Set([S.winId, ...Object.values(S.slots).map(s => s.winId)].filter(Boolean))) {
    chrome.windows.update(w, { focused: true, state: 'normal' }).catch(() => {});
  }
}

// ---------- Tra Google Maps theo tên doanh nghiệp mới (lệnh "lookup" từ IBB5 Dashboard) ----------
// Mở 1 cửa sổ riêng, tìm lần lượt từng tên, chọn kết quả có tên giống nhất rồi đọc tên – địa chỉ – SĐT – ngành.
// Dashboard tự chấm độ khớp lần nữa; kết quả không khớp không được nhận.
const lkKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function lkScore(core, name) {
  const want = lkKey(core).split(' ').filter(w => w.length >= 2), got = ' ' + lkKey(name) + ' ';
  return want.length ? want.filter(w => got.includes(' ' + w + ' ')).length / want.length : 0;
}
// thẻ kết quả có đúng số nhà + tên đường của DN → ưu tiên hơn giống tên
function lkSameHouse(a, card) {
  return !!(a && a.no && a.street) && (' ' + lkKey(card) + ' ').includes(' ' + lkKey(a.no + ' ' + a.street) + ' ');
}
let LK = false;
async function lookupOne(tabId, it, prevName) {
  // khung bản đồ đặt ở Đà Nẵng để Google ưu tiên kết quả trong vùng (tránh quán trùng tên tỉnh khác)
  await navigate(tabId, 'https://www.google.com/maps/search/' + encodeURIComponent(it.q) + '/@' + (Array.isArray(it.center) ? it.center.map(Number).join(',') : '16.047,108.206') + ',11z?hl=vi');
  if (await tabBlocked(tabId)) return { blocked: true };
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    await sleep(400);
    const st = await exec(tabId, pageState).catch(() => null);
    if (!st) continue;
    if (st.blocked) return { blocked: true };
    if (st.single) {
      const r = await waitPlace(tabId, { name: st.single, href: st.url }, 'read', prevName);
      if (r && r.blocked) return { blocked: true };
      return r && r.ready ? { place: { ...r.data, url: st.url } } : { place: null };
    }
    if (st.feed) {
      await sleep(800);
      const li = await exec(tabId, listItems).catch(() => null);
      const best = (li && li.items || []).filter(x => !x.ad).slice(0, 8).map(x => ({ x, s: lkScore(it.core, x.name) + (lkSameHouse(it.addr, x.card) ? 2 : 0) })).sort((a, b) => b.s - a.s)[0];
      if (!best || best.s < 0.5) return { place: null, seen: best && best.x.name };
      await exec(tabId, clickPlace, [best.x.href]).catch(() => null);
      const r = await waitPlace(tabId, best.x, 'click', prevName);
      if (r && r.blocked) return { blocked: true };
      return r && r.ready ? { place: { ...r.data, url: best.x.href } } : { place: null, seen: best.x.name };
    }
    if (st.noResult && Date.now() - t0 > 2500) return { place: null };
  }
  return { place: null };
}
async function lookupPlaces(items, onBatch) {
  await loadJob();
  if (JOB && JOB.status === 'running') throw new Error('Máy đang chạy phiên quét. Đợi quét xong (hoặc /dung) rồi bấm tra lại trên dashboard.');
  if (V.running || LK) throw new Error('Máy đang bận kiểm tra/tra cứu khác.');
  LK = true;
  const out = [];
  let batch = [], prev = '', blocked = false;
  try {
    const [tabId] = await vOpenTabs(1, JOB && JOB.config && JOB.config.screen);
    for (const it of items) {
      const r = await lookupOne(tabId, it, prev);
      if (r.blocked) { blocked = true; break; }
      if (r.place) prev = r.place.name;
      const row = { id: it.id, place: r.place || null, seen: r.seen || null };
      out.push(row); batch.push(row);
      if (batch.length >= 5) { await onBatch(batch).catch(() => {}); batch = []; }
      await sleep(rand(1200, 2500));
    }
    if (batch.length) await onBatch(batch).catch(() => {});
  } finally { LK = false; await vCloseTabs(); }
  return { results: out, blocked };
}

// ---------- Điều khiển từ xa qua Telegram (remote.js) ----------
initRemote({ getJob: () => JOB, loadJob, snapshot, startJob, pause, resume, stop, rescan, focus: focusWindows, lookup: lookupPlaces });

// ---------- Tự phục hồi ----------
chrome.alarms.create('keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== 'keepalive') return;
  ensureRemote();
  await loadJob();
  // Kiểm tra lại bản quyền định kỳ trong lúc quét (máy chủ được hỏi lại mỗi 6 giờ)
  if (JOB && JOB.status === 'running') {
    const v = await verifyLicense();
    if (!v.ok) { await pause('Đã tạm dừng: ' + v.reason); return; }
  }
  if (JOB && JOB.status === 'running' && Object.keys(S.alive).length === 0) {
    // service worker vừa khởi động lại giữa chừng -> chạy tiếp
    await rebuildQueue();
    if (S.queue.length) { log('Khôi phục phiên quét sau khi bị gián đoạn.'); launch(); }
    else onAllStopped();
  }
});

chrome.runtime.onStartup.addListener(async () => {
  // Trình duyệt vừa mở lại: chuyển phiên đang chạy sang tạm dừng, chờ người dùng bấm "Tiếp tục"
  await loadJob();
  if (JOB && JOB.status === 'running') {
    accumulateRunTime();
    JOB.status = 'paused';
    saveJob(true);
  }
});
