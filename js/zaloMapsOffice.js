// AI Zalo Maps – văn phòng ảo của Digital Worker. Chỉ vẽ bằng HTML/CSS từ dữ liệu thật (không gọi AI, không tốn token).
// Nhân viên: thấy bàn của mình + nút liên kết Telegram / kết nối GM Scanner. Trưởng phòng: thấy cả phòng.
import { getSession } from './auth.js';
import './zaloMapsOffice.css';
import { office3d, busyOf, gateView, FLOW_LABEL } from './zaloMapsOffice3d.js';
import { CHANNELS, channelStates } from './growthModel.js';
import { rangeBar, applyRange, statsTable, exportStatsXlsx, createScanMap } from './zaloMapsReports.js';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('vi-VN');
const TOOL = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
const ago = t => { if (!t) return 'chưa kết nối'; const s = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 1000)); return s < 90 ? 'vừa xong' : s < 5400 ? Math.round(s / 60) + ' phút trước' : s < 172800 ? Math.round(s / 3600) + ' giờ trước' : Math.round(s / 86400) + ' ngày trước'; };
const hhmm = t => new Date(t).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
const short = name => String(name || '').trim().split(/\s+/).slice(-2).join(' ');

// Dây chuyền 3 bước: nguồn "maps" = quét Google Maps, "import" = nhân viên tự nạp data vào Chốt Care / Top Zalo
export function flowSteps(d) {
  const scanning = d.device?.online && d.device.status?.status === 'running';
  const f = d.flow;
  if (!f && !scanning) return null;
  const imp = !scanning && f?.source === 'import';
  const labels = imp ? ['📥 Nạp data', '📨 Gửi tin', '💬 Phản hồi'] : ['🗺 Quét Maps', '📨 Gửi Zalo', '💬 Phản hồi'];
  if (scanning) return { imp, steps: labels.map((l, i) => ({ l, s: i === 0 ? 'on' : '' })) };
  const sentDone = !f.live && f.sent != null && f.phones && f.sent >= f.phones;
  const sendTxt = f.live ? `${n(f.phones)} · đang chạy` : f.sent != null ? `${n(f.sent)}/${n(f.phones)}` : n(f.phones);
  return { imp, steps: [
    { l: labels[0], s: 'done', v: n(f.phones) + ' số' },
    { l: labels[1], s: sentDone ? 'done' : 'on', v: sendTxt },
    { l: labels[2], s: f.replies ? 'done' : '', v: n(f.replies) },
  ] };
}

export function deskState(d) {
  if (!d.device) return { cls: 'none', label: 'Chưa kết nối máy' };
  if (!d.device.online) return { cls: 'off', label: 'Nghỉ · ' + ago(d.device.last_seen) };
  const s = d.device.status || {};
  if (s.status === 'running') return { cls: 'scan', label: `Đang quét ${s.total ? Math.floor(s.done / s.total * 100) : 0}% · ${n(s.places)} điểm` };
  if (s.status === 'captcha') return { cls: 'warn', label: 'Cần xác minh captcha' };
  if (s.status === 'paused') return { cls: 'idle', label: 'Tạm dừng quét' };
  return { cls: 'idle', label: 'Sẵn sàng nhận lệnh' };
}

// Robot AI đầu mục (SVG tự vẽ, chuyển động bằng CSS): thân trắng, tai nghe xanh, mặt kính mắt cười, vẫy tay
export const HERO_BOT = `<svg class="zm-hero" viewBox="0 0 120 132" width="62" height="68">
 <defs><linearGradient id="zmhW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d7e3f4"/></linearGradient>
 <linearGradient id="zmhB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f9bff"/><stop offset="1" stop-color="#1d5fe0"/></linearGradient>
 <radialGradient id="zmhG"><stop offset="0" stop-color="#4fc3ff" stop-opacity=".55"/><stop offset="1" stop-color="#4fc3ff" stop-opacity="0"/></radialGradient></defs>
 <ellipse class="zm-hero-glow" cx="60" cy="122" rx="34" ry="7" fill="url(#zmhG)"/>
 <g class="zm-hero-body">
  <g class="zm-hero-arm-r"><rect x="82" y="84" width="12" height="28" rx="6" fill="url(#zmhW)" stroke="#c4d3ea"/><rect x="82" y="96" width="12" height="4" fill="url(#zmhB)"/><circle cx="88" cy="114" r="7" fill="url(#zmhW)" stroke="#c4d3ea"/></g>
  <ellipse cx="60" cy="101" rx="26" ry="23" fill="url(#zmhW)" stroke="#c4d3ea"/>
  <ellipse cx="60" cy="80" rx="19" ry="5" fill="url(#zmhB)"/>
  <circle cx="60" cy="102" r="9.5" fill="#fff" stroke="url(#zmhB)" stroke-width="4"/><circle class="zm-hero-core" cx="60" cy="102" r="3.5" fill="#4fc3ff"/>
  <g class="zm-hero-arm-l"><rect x="27" y="56" width="12" height="32" rx="6" fill="url(#zmhW)" stroke="#c4d3ea"/><rect x="27" y="66" width="12" height="4" fill="url(#zmhB)"/><circle cx="31" cy="52" r="8.5" fill="url(#zmhW)" stroke="#c4d3ea"/></g>
  <g class="zm-hero-head">
   <path d="M22 46 Q22 9 60 9 Q98 9 98 46" fill="none" stroke="url(#zmhB)" stroke-width="6" stroke-linecap="round"/>
   <rect x="24" y="20" width="72" height="56" rx="27" fill="url(#zmhW)" stroke="#c4d3ea"/>
   <rect x="31" y="29" width="58" height="38" rx="17" fill="#0c1631"/>
   <g class="zm-hero-eyes"><path d="M41 50 q6 -8 12 0 M67 50 q6 -8 12 0" fill="none" stroke="#5ee7ff" stroke-width="4" stroke-linecap="round"/></g>
   <path d="M53 57 q7 6 14 0" fill="none" stroke="#5ee7ff" stroke-width="3.5" stroke-linecap="round"/>
   <rect x="13" y="36" width="13" height="26" rx="6.5" fill="url(#zmhB)"/><rect x="94" y="36" width="13" height="26" rx="6.5" fill="url(#zmhB)"/>
   <path d="M19 60 Q20 75 40 74" fill="none" stroke="url(#zmhB)" stroke-width="3" stroke-linecap="round"/><circle cx="42" cy="74" r="3.5" fill="#1d5fe0"/>
  </g>
 </g></svg>`;
// viewOnly: CTV chỉ xem – không có thẻ kết nối máy/Telegram, nhật ký và danh sách khách
// canOperate = false: nhân sự chỉ xem – ẩn thẻ kết nối máy/Telegram, vẫn có danh sách và nhật ký của mình
export function installZaloMapsOffice(root, place, { viewOnly = false, canOperate = !viewOnly } = {}) {
  const section = document.createElement('section');
  section.className = 'zm-office';
  section.innerHTML = `<div class="zm-head"><div class="zm-logo" aria-hidden="true">${HERO_BOT}</div>
   <div><span class="zm-eyebrow">IBB5 · ĐIỀU HÀNH TỪ XA</span><h2>VP Digital Worker</h2></div>
   <div class="zm-kpis" data-zm-kpis></div><button type="button" data-zm="reload" title="Tải lại">↻</button></div>
   <p class="zm-msg" role="status" aria-live="polite"></p>
   <div class="zm-me" data-zm-me></div>
   <div class="zm-toprow"><nav class="zm-tabs" role="tablist">${[['3d', '🏢 Văn phòng 3D'], ['stats', '📊 Thống kê Data quét'], ['map', '🗺 Khu vực đã quét']].map(([k, l]) => `<button type="button" role="tab" data-zm-tab="${k}"${k === '3d' ? ' class="on" aria-selected="true"' : ''}>${l}</button>`).join('')}</nav><div class="zm-ch" data-zm-ch></div></div>
   <div data-zm-view="3d"><div class="zm-3d" data-zm-3d></div><div class="zm-3d-pop" data-zm-pop hidden></div></div>
   <div data-zm-view="stats" hidden><div data-zm-range="stats"></div><div class="zm-report" data-zm-stats></div></div>
   <div data-zm-view="map" hidden><div data-zm-range="map"></div><div data-zm-mapbox></div></div>
   <div class="zm-list" data-zm-list-box hidden role="dialog" aria-modal="true" aria-label="Danh sách chi tiết"><div class="zm-list-card"><div class="zm-list-head"><h4 data-zm-list-title></h4><button type="button" data-zm="list-close" aria-label="Đóng">✕ Đóng</button></div><div class="zm-list-body" data-zm-list-body></div></div></div>
   <details class="zm-feed-wrap" open data-zm-feedbox><summary>Nhật ký hoạt động</summary><ul class="zm-feed" data-zm-feed></ul></details>`;
  place(section);
  if (viewOnly) section.querySelectorAll('[data-zm-me],[data-zm-feedbox]').forEach(el => { el.style.display = 'none'; });
  if (!canOperate) section.querySelector('[data-zm-me]').style.display = 'none';
  const $ = s => section.querySelector(s), msg = t => { $('.zm-msg').textContent = t; };
  let data = null, loading = false, timer = null, secret = null, tab = '3d', pop = null, scanMap = null, statsData = null;
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const range = { from: today, to: today, who: '' };
  async function api(body, query = '') {
    const session = await getSession();
    if (!session?.access_token) throw Error('Vui lòng đăng nhập lại.');
    const r = await fetch('/api/lead-warehouse?mode=zm' + query, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) { section.hidden = true; throw Error(''); }
    if (!r.ok) throw Error(j.error || 'Chưa tải được AI Zalo Maps.');
    return j;
  }
  function drawMe() {
    const tg = data.myTelegram, devs = data.myDevices || [], bot = data.bot ? '@' + data.bot : 'bot IBB5';
    $('[data-zm-me]').innerHTML = `<div class="zm-card"><b>📱 Telegram</b>${tg ? `<span class="ok">Đã liên kết${tg.tg_name ? ' · ' + esc(tg.tg_name) : ''}</span><button type="button" data-zm="unlink">Hủy liên kết</button>`
      : `<span>Chưa liên kết</span><button type="button" class="pri" data-zm="link">Liên kết Telegram</button>`}
      ${secret?.code ? `<div class="zm-secret">Mở Telegram, nhắn cho <a href="https://t.me/${esc(data.bot)}" target="_blank" rel="noopener noreferrer">${esc(bot)}</a>: <code>/lienket ${esc(secret.code)}</code> <small>(hết hạn sau 10 phút)</small></div>` : ''}</div>
     <div class="zm-card"><b>💻 Máy GM Scanner</b><span class="zm-tools">
      <button type="button" class="pri" data-zm="device">＋ Kết nối GM Scanner</button> <button type="button" class="pri" data-zm="tzwatch" title="Bắt buộc khi chạy chiến dịch bằng Top Zalo">＋ Kết nối Top Zalo</button>
      <span class="zm-dl">📦 <a href="/downloads/QuetGoogleMaps.zip" download="CAI-GM-SCANNER.zip" title="Bộ cài GM Scanner – Chốt Care, quét Maps">⬇ GM Scanner</a><a href="/downloads/TheoDoiTopZalo.zip" download="CAI-AI-DONG-BO-TOP-ZALO.zip" title="Bộ cài AI đồng bộ + Trợ lý tự điền – Top Zalo">⬇ AI đồng bộ</a>
        <details><summary>Hướng dẫn cài</summary><b>A. GM Scanner (ai cũng cài)</b><br>1. Bấm "⬇ GM Scanner", bấm chuột phải file zip → "Extract All" vào ổ C, để cố định, không xóa thư mục GMScanner.<br>2. Bấm đúp <b>1-BAM-VAO-DAY-DE-CAI-DAT</b> 1 lần (Windows hỏi thì chọn "Thông tin thêm" → "Vẫn chạy"), thấy "XONG" là đã bật tự tải bản mới.<br>3. Chrome mở chrome://extensions → bật "Chế độ dành cho nhà phát triển" → "Tải tiện ích đã giải nén" → chọn thư mục GMScanner.<br>4. Mở GM Scanner, đăng nhập bằng tài khoản Trưởng phòng cấp.<br>5. Bấm "Liên kết Telegram" và "＋ Kết nối GM Scanner" ở trên, làm theo dòng chữ hiện ra.<br>6. Trên Telegram gõ /sdt &lt;số của mình&gt; &lt;tên xưng&gt;, rồi /congcu chotcare hoặc /congcu topzalo.<br><b>B. Gửi bằng Chốt Care:</b> đăng nhập care.chotnhanh.vn trên cùng Chrome, tạo kịch bản tên CẤU HÌNH (chọn tài khoản gửi, khung giờ, thời gian chờ), không bấm chạy.<br><b>C. Gửi bằng Top Zalo:</b> bấm "⬇ AI đồng bộ", giải nén → bấm đúp <b>1-BAM-VAO-DAY-DE-CAI-DAT</b> → dán mã của nút "＋ Kết nối Top Zalo" (khác mã GM Scanner).<br><b>Kiểm tra:</b> gõ /trangthai, phải thấy máy đang kết nối và đúng công cụ gửi. Có bản mới: Trưởng phòng bấm "⟳ Nâng cấp cả phòng", các máy tự lên.</details></span></span>${devs.length ? devs.map(d => `<div class="zm-dev"><i class="${d.online ? 'on' : ''}"></i>${esc(String(d.name || '').replace(/^Theo dõi Top Zalo/, 'AI đồng bộ'))} · ${d.online ? 'đang kết nối' : ago(d.last_seen)}${d.version ? ' · v' + esc(d.version) : ''}
       ${d.watch ? '' : `<select data-zm-tool="${esc(d.id)}" aria-label="Công cụ gửi">${Object.entries(TOOL).map(([k, v]) => `<option value="${k}"${k === d.tool ? ' selected' : ''}>${v}</option>`).join('')}</select>`}<button type="button" data-zm-revoke="${esc(d.id)}">Gỡ</button></div>`).join('') : '<span>Chưa có máy</span>'}
      ${secret?.key ? `<div class="zm-secret">Mã kết nối (chỉ hiện 1 lần): <code>${esc(secret.key)}</code> <button type="button" data-zm="copy">Sao chép</button><small>${secret.watch ? 'Tải <a href="/downloads/TheoDoiTopZalo.zip" download="CAI-AI-DONG-BO-TOP-ZALO.zip">bộ cài AI đồng bộ</a> → giải nén → bấm đúp <b>1-BAM-VAO-DAY-DE-CAI-DAT</b> → dán mã này. Chỉ cài 1 lần, máy tự chạy khi mở Windows.' : 'Mở GM Scanner → nút 📱 Telegram → dán mã → bật "Điều khiển từ xa" → Lưu.'}</small></div>` : ''}</div>
     ${data.rules ? `<details class="zm-card zm-rules"><summary><b>🔒 Quy tắc phản hồi & đồng bộ</b><small>5 · 10 · 15 phút · bắt buộc đồng bộ · chỉ Trưởng phòng thay đổi</small></summary><ul>${data.rules.map(r => `<li>${esc(r)}</li>`).join('')}<li>Chạy chiến dịch bắt buộc đồng bộ về dashboard: Chốt Care qua GM Scanner, Top Zalo qua máy theo dõi. Trong 4 giờ sau khi chạy chiến dịch, mất đồng bộ quá 10 phút: robot báo "chưa đồng bộ" và hệ thống nhắn Telegram cho nhân sự + Trưởng phòng.</li></ul></details>` : ''}`;
  }
  function draw() {
    if (!data) return;
    const desks = data.desks || [], on = desks.filter(d => d.device?.online).length;
    const sum = k => desks.reduce((s, d) => s + (d.today[k] || 0), 0);
    const wait = desks.reduce((s, d) => s + (d.waiting || 0), 0);
    $('[data-zm-kpis]').innerHTML = [[`${on}/${desks.length}`, 'máy trực tuyến'], [n(wait), 'phản hồi đang chờ'], [n(sum('campaigns')), 'chiến dịch hôm nay'], [n(sum('phones')), 'số đã gửi'], [n(sum('replies')), 'phản hồi']]
      .map(([v, l], i) => `<button type="button" data-zm-kpi="${['devices', 'waiting', 'campaigns', 'sent', 'replies'][i]}" ${viewOnly && (i === 1 || i === 4) ? 'disabled' : 'title="Bấm để xem danh sách"'}><b>${v}</b><span>${l}</span></button>`).join('');
    if (canOperate) drawMe();
    draw3d(desks);
    if (pop) showPop(pop);
    $('[data-zm-feed]').innerHTML = (data.events || []).length ? data.events.map(e => `<li><time>${hhmm(e.created_at)}</time><b>${esc(e.acc || short(e.name))}</b> ${esc(e.text)}</li>`).join('') : '<li>Chưa có hoạt động.</li>';
  }
  // Văn phòng 3D: WebGL (xoay/zoom) nếu máy hỗ trợ, không thì bản SVG
  let gl = null, glTried = false;
  async function draw3d(desks) {
    const box = $('[data-zm-3d]');
    if (!glTried) {
      glTried = true;
      try {
        const m = await import('./zaloMapsOfficeGL.js');
        if (m.webglOk()) gl = m.createOfficeGL(box, { onDesk: id => showPop(id), onGate: () => showPop('gate') });
      } catch (e) { console.warn('VP 3D WebGL:', e); gl = null; }
    }
    if (chan) chan.states = channelStates(chan.off, data, chan, busyOf(desks));   // một nguồn cho cả thanh công cụ và trạm 3D
    drawChannels();
    if (gl) gl.update(desks, deskState, chan, data.gate);
    else box.innerHTML = office3d(desks, deskState, chan, data.gate);
  }
  function gateCard() {
    const g = data?.gate || {}, v = gateView(g), acc = id => { const d = (data?.desks || []).find(x => x.id === id); return d ? d.acc || short(d.name) : ''; };
    const RES = { pass: 'Đạt', redo: 'Quét lại', return: 'Trả về', alert: 'Cảnh báo' }, sc = g.scans || {}, af = g.after || {};
    return `<div class="zm-gate"><b>🛡 FTQ AI</b><small>${n(g.count)} số chặn tuyệt đối${g.at ? ' · đọc ' + ago(g.at) : ''}${g.odd ? ` · ⚠ ${n(g.odd)} ô SĐT ghi sai` : ''}</small>
      ${v.steps.length ? `<ol>${v.steps.map(s => `<li class="${s.s}"><span>${esc(s.l)}</span><b>${esc(s.v)}</b></li>`).join('')}</ol>` : '<p>Hôm nay chưa có lượt soát nào.</p>'}
      <small>Hôm nay: ${n(g.checks)} lượt · loại ${n(g.removed)} số chặn · trả về ${n(g.returned)}${g.alerts ? ` · cảnh báo ${n(g.alerts)}` : ''}</small>
      ${sc.pass || sc.redo || sc.back ? `<small>Soát data quét: đạt ${n(sc.pass)} · cho quét lại ${n(sc.redo)} · giữ lại ${n(sc.back)}</small>` : ''}
      ${af.pass || af.redo || af.back ? `<small>Soát sau gửi: đạt ${n(af.pass)} · tự xử lý ${n(af.redo)} · báo lệch ${n(af.back)}</small>` : ''}
      ${Object.entries(FLOW_LABEL).filter(([k]) => g.flow?.[k]?.n).map(([k, l]) => { const f = g.flow[k]; return `<small>${l}: đạt ${n(f.pass)}${f.redo ? ` · tự làm lại ${n(f.redo)}` : ''}${f.back ? ` · chưa đạt ${n(f.back)}` : ''}${f.held ? ` · giữ ${n(f.held)} số chặn` : ''}</small>`; }).join('')}
      ${(g.recent || []).slice(0, 5).map(r => `<div class="r ${esc(r.result)}"><time>${hhmm(r.created_at)}</time> ${esc(acc(r.profile_id))}<i>${r.stage === 'after' ? { pass: 'Đạt', redo: 'Tự xử lý', return: 'Báo TP', alert: 'Nhắc máy' }[r.result] || '' : RES[r.result] || ''}${r.stage === 'plan' ? ' (xem trước)' : r.stage === 'scan' ? ' · data quét' : r.stage === 'after' ? ' · sau gửi' : r.stage === 'manual' ? ' · chạy tay, soát sau gửi' : FLOW_LABEL[r.stage] ? ' · ' + FLOW_LABEL[r.stage] : ''} · ${n(r.passed)}/${n(r.total)}</i></div>`).join('')}</div>`;
  }
  function showPop(id) {
    if (id === 'gate') { const box = $('[data-zm-pop]'); pop = 'gate'; box.hidden = false; box.innerHTML = '<button type="button" class="x" data-zm="pop-close" aria-label="Đóng">✕</button>' + gateCard(); return; }
    const d = (data?.desks || []).find(x => x.id === id), box = $('[data-zm-pop]');
    pop = d ? id : null; box.hidden = !d;
    if (d) box.innerHTML = `<button type="button" class="x" data-zm="pop-close" aria-label="Đóng">✕</button><p class="who">${esc(d.name)}</p>` + deskCard(d);
  }
  function deskCard(d) {
    const s = deskState(d);
    return `<div class="zm-desk ${s.cls}" title="${esc(d.name)}${d.acc ? ' · ' + esc(d.acc) : ''}">
      <div class="zm-avatar"><span class="zm-bot"><i></i><i></i></span><em class="zm-radar"></em></div>
      <b>${esc(d.acc || short(d.name))}</b><small>${esc(s.label)}</small>
      <div class="zm-tags">${d.device ? `<span>${TOOL[d.device.tool]}</span>` : ''}${d.telegram ? '<span>Telegram</span>' : '<span class="no">Chưa Telegram</span>'}</div>
      ${d.sync && !d.sync.ok ? `<div class="zm-wait late">⚠ Chưa đồng bộ: ${esc(d.sync.miss.join(' · '))}</div>` : ''}
      ${d.waiting || d.late ? `<div class="zm-wait${d.late ? ' late' : ''}">${d.waiting ? '⏳ ' + n(d.waiting) + ' phản hồi chờ' : ''}${d.waiting && d.late ? ' · ' : ''}${d.late ? '🚨 ' + n(d.late) + ' quá 15p' : ''}</div>` : ''}
      ${(() => { const fl = flowSteps(d); return fl ? `<div class="zm-flow${fl.imp ? ' imp' : ''}">${fl.steps.map(s => `<span class="${s.s}" title="${esc(s.l)}${s.v ? ': ' + esc(s.v) : ''}">${esc(s.l.split(' ')[0])}<em>${esc(s.l.split(' ').slice(1).join(' '))}</em><i>${esc(s.v || '–')}</i></span>`).join('<b>›</b>')}</div>` : ''; })()}
      <div class="zm-today"><span>${n(d.today.campaigns)} CD</span><span>${n(d.today.phones)} số</span><span>${n(d.today.replies)} PH</span></div></div>`;
  }
  // Kênh tự động đã liên kết (dây chuyền trên VP 3D) – Trưởng phòng bật/tắt từng kênh
  let chan = null;
  async function chanApi(body) {
    const s = await getSession();
    const r = await fetch('/api/lead-warehouse?mode=growth' + (body ? '' : '&view=pipeline'), { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Error(j.error || 'Chưa tải được kênh.'); return j;
  }
  async function loadChannels() { try { chan = await chanApi(); } catch { /* không chặn VP 3D */ } }
  function drawChannels() {
    const box = $('[data-zm-ch]'); if (!box) return;
    if (!chan) { box.innerHTML = ''; return; }
    const st = chan.states;
    box.innerHTML = '<b>Kênh đã liên kết:</b>' + CHANNELS.map(c => { const { on, detail } = st[c.key], can = chan.isManager && !c.view, tag = can ? 'button' : 'span';   // chỉ 3 kênh tự động bấm được
      return `<${tag}${can ? ' type="button" data-zm-chan="' + c.key + '"' : ''} class="${on ? 'on' : ''}" style="--c:${c.color}" title="${esc(detail)}${chan.isManager || c.view ? ' · ' + esc(c.effect) : ''}">${c.icon} ${esc(c.name)}<i>${on ? 'BẬT' : 'TẮT'}</i></${tag}>`; }).join('');
  }
  async function load() {
    if (loading) return; loading = true;
    try { [data] = await Promise.all([api(), loadChannels()]); section.hidden = false; draw(); } catch (e) { if (e.message) msg(e.message); } finally { loading = false; }
  }
  // ---- Tab: 3D / lưới / thống kê / bản đồ ----
  const q = () => `&from=${range.from}&to=${range.to}${range.who ? '&who=' + encodeURIComponent(range.who) : ''}`;
  function drawRange(which, extra = '') {
    $(`[data-zm-range="${which}"]`).innerHTML = rangeBar(range, (data?.desks || []).length > 1 ? (data.desks || []).map(d => ({ id: d.id, acc: d.acc || d.name, team: d.team })) : null);
    $(`[data-zm-range="${which}"] [data-zr-extra]`).innerHTML = extra;
  }
  async function loadStats() {
    drawRange('stats', '<button type="button" class="pri" data-zm="xlsx">⬇ Xuất Excel</button>');
    $('[data-zm-stats]').innerHTML = '<p class="zm-empty">Đang tải…</p>';
    try { statsData = await api(null, '&view=stats' + q()); $('[data-zm-stats]').innerHTML = statsTable(statsData); }
    catch (e) { $('[data-zm-stats]').innerHTML = `<p class="zm-empty">${esc(e.message || 'Chưa tải được thống kê.')}</p>`; }
  }
  async function loadMap() {
    drawRange('map');
    scanMap = scanMap || createScanMap($('[data-zm-mapbox]'));
    try { await scanMap.show(await api(null, '&view=map' + q())); } catch (e) { msg(e.message || 'Chưa tải được bản đồ.'); }
  }
  function setTab(k) {
    tab = k;
    section.querySelectorAll('[data-zm-tab]').forEach(b => { const on = b.dataset.zmTab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    section.querySelectorAll('[data-zm-view]').forEach(v => { v.hidden = v.dataset.zmView !== k; });
    $('[data-zm-ch]').style.display = k === '3d' ? '' : 'none';
    $('[data-zm-feedbox]').hidden = k === 'stats' || k === 'map';
    if (k === '3d' && gl) gl.wake();
    if (k === 'stats') loadStats();
    if (k === 'map') loadMap();
  }
  const reloadTab = () => tab === 'stats' ? loadStats() : tab === 'map' ? loadMap() : null;
  section.addEventListener('click', e => {
    const g = e.target.closest('[data-zm-desk]');
    if (g) { showPop(g.dataset.zmDesk); return; }
    if (e.target.closest('[data-zm-gate]')) { showPop('gate'); return; }
    const r = e.target.closest('[data-zr]');
    if (r && applyRange(range, r)) reloadTab();
  });
  // ---- bấm chỉ số → danh sách chi tiết ----
  const TOOL_SHORT = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' }, SRC = { maps: '🗺 Quét Maps', import: '📥 Nạp data' };
  const STATUS = { replied: 'Đã trả lời', agreed: 'Đồng ý', assigned: 'Đã giao', won: 'Chốt HĐ', lost: 'Không nhu cầu', sent: 'Đã gửi' };
  const table = (head, rows) => rows.length ? `<table class="zm-list-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="zm-list-empty">Chưa có dữ liệu.</p>';
  async function openList(k) {
    const box = $('[data-zm-list-box]'), body = $('[data-zm-list-body]'), title = $('[data-zm-list-title]');
    const desks = data?.desks || [], camps = data?.campaigns || [];
    const teamTag = (team, acc) => team ? 'Bầy ' + team : desks.some(d => d.role === 'ctv' && (d.acc || d.name) === acc) ? 'CTV' : 'TP';
    box.hidden = false; body.innerHTML = '<p class="zm-list-empty">Đang tải…</p>';
    try {
      if (k === 'devices') {
        const rows = [...desks].sort((a, b) => (a.team || 9) - (b.team || 9) || String(a.acc).localeCompare(String(b.acc)));   // theo cấu trúc bầy dashboard
        title.textContent = `Máy GM Scanner · ${desks.filter(d => d.device?.online).length}/${desks.length} trực tuyến`;
        body.innerHTML = table(['Bầy', 'Nhân sự', 'Trạng thái', 'Công cụ', 'Phiên bản', 'Lần cuối', 'Telegram'], rows.map(d => [
          teamTag(d.team, d.acc || d.name), `<b>${esc(d.acc || d.name)}</b>`, d.device ? (d.device.online ? '<span class="ok">● Trực tuyến</span>' : '<span class="off">● Mất kết nối</span>') : '<span class="off">Chưa kết nối máy</span>',
          esc(TOOL_SHORT[d.device?.tool] || '—'), esc(d.device?.version || '—'), d.device?.last_seen ? ago(d.device.last_seen) : '—', d.telegram ? '✔' : '—']));
      } else if (k === 'campaigns' || k === 'sent') {
        const rows = k === 'sent' ? [...camps].sort((a, b) => (b.sent || 0) - (a.sent || 0)) : camps;
        title.textContent = k === 'sent' ? 'Số đã nạp / đã gửi theo chiến dịch hôm nay' : `Chiến dịch hôm nay · ${camps.length}`;
        body.innerHTML = table(['Giờ', 'Bầy', 'Nhân sự', 'Chiến dịch', 'Nguồn', 'Công cụ', 'Số nạp', 'Gửi OK', 'Lỗi', 'Phản hồi'], rows.map(c => [
          hhmm(c.started_at), teamTag(c.team, c.acc), `<b>${esc(c.acc)}</b>`, esc(c.name), SRC[c.source] || esc(c.source), esc(TOOL_SHORT[c.tool] || c.tool), n(c.phones), c.sent == null ? '—' : n(c.sent), c.failed ? n(c.failed) : '—', n(c.replies)]));
      } else {
        title.textContent = k === 'waiting' ? 'Khách trả lời đang chờ xử lý' : 'Khách đã phản hồi (chiến dịch hôm nay)';
        const { rows } = await api(null, '&view=contacts&k=' + (k === 'waiting' ? 'waiting' : 'replies'));
        title.textContent += ` · ${rows.length}`;
        body.innerHTML = table(['Giờ', 'Bầy', 'Nhân sự', 'Khách', 'SĐT', 'Trạng thái', 'Nội dung trả lời', 'Chiến dịch'], rows.map(r => [
          r.at ? hhmm(r.at) : "—", teamTag(r.team, r.acc), `<b>${esc(r.acc)}</b>`, esc(r.name || '—'), esc(r.phone), (r.late ? '<span class="late">🚨 Quá 15p</span> ' : '') + esc(STATUS[r.status] || r.status || ''),
          r.mine ? esc(r.text || '—') : '<small>Khách của nhân sự khác</small>', esc(r.campaign)]));
      }
    } catch (e) { body.innerHTML = `<p class="zm-list-empty">${esc(e.message || 'Chưa tải được danh sách.')}</p>`; }
  }
  section.addEventListener('click', e => { const k = e.target.closest('[data-zm-kpi]'); if (k) openList(k.dataset.zmKpi); });
  section.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('[data-zm-list-box]').hidden) $('[data-zm-list-box]').hidden = true; });
  section.addEventListener('click', e => { if (e.target.matches('[data-zm-list-box]')) $('[data-zm-list-box]').hidden = true; });
  section.addEventListener('keydown', e => { const g = e.target.closest('[data-zm-desk]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showPop(g.dataset.zmDesk); } });
  section.addEventListener('change', e => { if (e.target.closest('.zm-range') && applyRange(range, e.target)) reloadTab(); });
  section.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled || b.dataset.zr) return;
    if (b.dataset.zmTab) { setTab(b.dataset.zmTab); return; }
    if (b.dataset.zm === 'pop-close') { showPop(null); return; }
    if (b.dataset.zm === 'list-close') { $('[data-zm-list-box]').hidden = true; return; }
    if (b.dataset.zmMode || b.dataset.zmScan) return;
    b.disabled = true;               // chống bấm 2 lần tạo trùng mã / máy
    try {
      if (b.dataset.zm === 'reload') { reloadTab(); return load(); }
      if (b.dataset.zmChan) {
        const c = CHANNELS.find(x => x.key === b.dataset.zmChan), on = (chan.off || []).includes(c.key);   // công tắc đã lưu, không phải trạng thái thật
        if (!on && !confirm(`Tắt kênh "${c.name}"?\n${c.effect}`)) return;
        const r = await chanApi({ op: 'channel', key: c.key, on }); chan.off = r.off; msg(`Đã ${on ? 'bật' : 'tắt'} kênh ${c.name}.`); return draw();
      }
      if (b.dataset.zm === 'xlsx') { if (statsData) await exportStatsXlsx(statsData); return; }
      if (b.dataset.zm === 'link') { const r = await api({ op: 'link-code' }); secret = { code: r.code }; if (r.bot) data.bot = r.bot; drawMe(); return; }
      if (b.dataset.zm === 'unlink') { if (!confirm('Hủy liên kết Telegram với tài khoản này?')) return; await api({ op: 'unlink' }); secret = null; return load(); }
      if (b.dataset.zm === 'tzwatch') { const r = await api({ op: 'device-key', kind: 'tz' }); secret = { key: r.key, watch: true }; await load(); return; }
      if (b.dataset.zm === 'device') { const r = await api({ op: 'device-key', name: 'GM Scanner ' + new Date().toLocaleDateString('vi-VN') }); secret = { key: r.key }; await load(); return; }
      if (b.dataset.zm === 'copy') { await navigator.clipboard.writeText(secret.key); msg('Đã sao chép mã kết nối.'); return; }
      if (b.dataset.zmRevoke) { if (!confirm('Gỡ máy này? Máy sẽ không nhận lệnh nữa.')) return; await api({ op: 'revoke', id: b.dataset.zmRevoke }); return load(); }
    } catch (err) { if (err.message) msg(err.message); } finally { b.disabled = false; }
  });
  section.addEventListener('change', async e => {
    if (!e.target.dataset.zmTool) return;
    try { await api({ op: 'tool', id: e.target.dataset.zmTool, tool: e.target.value }); msg('Đã đổi công cụ gửi sang ' + TOOL[e.target.value] + '.'); await load(); } catch (err) { if (err.message) msg(err.message); }
  });
  // tự làm mới 20 giây/lần khi trang đang mở và nhìn thấy
  const tick = () => { if (document.visibilityState === 'visible' && section.isConnected && section.offsetParent !== null) load(); };
  timer = setInterval(tick, 20000);
  load();
  return { reload: load, stop() { clearInterval(timer); } };
}
