// AI Zalo Maps – văn phòng ảo của Digital Worker. Chỉ vẽ bằng HTML/CSS từ dữ liệu thật (không gọi AI, không tốn token).
// Nhân viên: thấy bàn của mình + nút liên kết Telegram / kết nối GM Scanner. Trưởng phòng: thấy cả phòng.
import { getSession } from './auth.js';
import './zaloMapsOffice.css';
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
  const sentDone = f.sent != null && f.phones && f.sent >= f.phones;
  const sendTxt = f.sent != null ? `${n(f.sent)}/${n(f.phones)}` : n(f.phones);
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

export function installZaloMapsOffice(root, place) {
  const section = document.createElement('section');
  section.className = 'zm-office';
  section.innerHTML = `<div class="zm-head"><div class="zm-logo" aria-hidden="true"><span class="zm-bot"><i></i><i></i></span></div>
   <div><h3>AI Zalo Maps</h3><p>Văn phòng ảo Digital Worker · 🗺 Quét Maps hoặc 📥 Nạp data → 📨 Gửi Zalo → 💬 Phản hồi</p></div>
   <div class="zm-kpis" data-zm-kpis></div><button type="button" data-zm="reload" title="Tải lại">↻</button></div>
   <p class="zm-msg" role="status" aria-live="polite"></p>
   <div class="zm-me" data-zm-me></div>
   <div class="zm-floor" data-zm-floor></div>
   <details class="zm-feed-wrap" open><summary>Nhật ký hoạt động</summary><ul class="zm-feed" data-zm-feed></ul></details>`;
  place(section);
  const $ = s => section.querySelector(s), msg = t => { $('.zm-msg').textContent = t; };
  let data = null, loading = false, timer = null, secret = null;
  async function api(body) {
    const session = await getSession();
    if (!session?.access_token) throw Error('Vui lòng đăng nhập lại.');
    const r = await fetch('/api/lead-warehouse?mode=zm', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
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
     <div class="zm-card"><b>💻 Máy GM Scanner</b>${devs.length ? devs.map(d => `<div class="zm-dev"><i class="${d.online ? 'on' : ''}"></i>${esc(d.name)} · ${d.online ? 'đang kết nối' : ago(d.last_seen)}${d.version ? ' · v' + esc(d.version) : ''}
       <select data-zm-tool="${esc(d.id)}" aria-label="Công cụ gửi">${Object.entries(TOOL).map(([k, v]) => `<option value="${k}"${k === d.tool ? ' selected' : ''}>${v}</option>`).join('')}</select><button type="button" data-zm-revoke="${esc(d.id)}">Gỡ</button></div>`).join('') : '<span>Chưa có máy</span>'}
      <button type="button" class="pri" data-zm="device">＋ Kết nối GM Scanner</button>
      ${secret?.key ? `<div class="zm-secret">Mã kết nối (chỉ hiện 1 lần): <code>${esc(secret.key)}</code> <button type="button" data-zm="copy">Sao chép</button><small>Mở GM Scanner → nút 📱 Telegram → dán mã → bật "Điều khiển từ xa" → Lưu.</small></div>` : ''}</div>`;
  }
  function draw() {
    if (!data) return;
    const desks = data.desks || [], on = desks.filter(d => d.device?.online).length;
    const sum = k => desks.reduce((s, d) => s + (d.today[k] || 0), 0);
    const wait = desks.reduce((s, d) => s + (d.waiting || 0), 0);
    $('[data-zm-kpis]').innerHTML = [[`${on}/${desks.length}`, 'máy trực tuyến'], [n(wait), 'phản hồi đang chờ'], [n(sum('campaigns')), 'chiến dịch hôm nay'], [n(sum('phones')), 'số đã gửi'], [n(sum('replies')), 'phản hồi']]
      .map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    drawMe();
    $('[data-zm-floor]').innerHTML = desks.map(d => { const s = deskState(d); return `<div class="zm-desk ${s.cls}" title="${esc(d.name)}${d.acc ? ' · ' + esc(d.acc) : ''}">
      <div class="zm-avatar"><span class="zm-bot"><i></i><i></i></span><em class="zm-radar"></em></div>
      <b>${esc(short(d.name))}</b><small>${esc(s.label)}</small>
      <div class="zm-tags">${d.device ? `<span>${TOOL[d.device.tool]}</span>` : ''}${d.telegram ? '<span>Telegram</span>' : '<span class="no">Chưa Telegram</span>'}</div>
      ${d.waiting || d.late ? `<div class="zm-wait${d.late ? ' late' : ''}">${d.waiting ? '⏳ ' + n(d.waiting) + ' phản hồi chờ' : ''}${d.waiting && d.late ? ' · ' : ''}${d.late ? '🚨 ' + n(d.late) + ' quá 15p' : ''}</div>` : ''}
      ${(() => { const fl = flowSteps(d); return fl ? `<div class="zm-flow${fl.imp ? ' imp' : ''}">${fl.steps.map(s => `<span class="${s.s}" title="${esc(s.l)}${s.v ? ': ' + esc(s.v) : ''}">${esc(s.l.split(' ')[0])}<em>${esc(s.l.split(' ').slice(1).join(' '))}</em><i>${esc(s.v || '–')}</i></span>`).join('<b>›</b>')}</div>` : ''; })()}
      <div class="zm-today"><span>${n(d.today.campaigns)} CD</span><span>${n(d.today.phones)} số</span><span>${n(d.today.replies)} PH</span></div></div>`; }).join('');
    $('[data-zm-feed]').innerHTML = (data.events || []).length ? data.events.map(e => `<li><time>${hhmm(e.created_at)}</time><b>${esc(short(e.name))}</b> ${esc(e.text)}</li>`).join('') : '<li>Chưa có hoạt động.</li>';
  }
  async function load() {
    if (loading) return; loading = true;
    try { data = await api(); section.hidden = false; draw(); } catch (e) { if (e.message) msg(e.message); } finally { loading = false; }
  }
  section.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    b.disabled = true;               // chống bấm 2 lần tạo trùng mã / máy
    try {
      if (b.dataset.zm === 'reload') return load();
      if (b.dataset.zm === 'link') { const r = await api({ op: 'link-code' }); secret = { code: r.code }; if (r.bot) data.bot = r.bot; drawMe(); return; }
      if (b.dataset.zm === 'unlink') { if (!confirm('Hủy liên kết Telegram với tài khoản này?')) return; await api({ op: 'unlink' }); secret = null; return load(); }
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
