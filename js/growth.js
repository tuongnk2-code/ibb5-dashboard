// KÊNH KHAI THÁC – Radar nhà mới · Doanh nghiệp mới · Hàng xóm vừa lắp · Chiến dịch tự học · Đối tác & link
import { getSession } from './auth.js';
import './growth.css';
import { installOutreachPanel } from './outreachPanel.js';
import { installScriptLibrary } from './scriptLibrary.js';
import { GROWTH_TABS, PARTNER_KIND, ITEM_STATUS, SLOTS, clusterCells, MATCH_LABEL } from './growthModel.js';
import { PROVINCES, PROVINCE_BY, SLOTS_DAILY, provincesOfSlot, provinceName } from './growthProvinces.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('vi-VN');
const pct = v => (Math.round(v * 1000) / 10).toLocaleString('vi-VN') + '%';
const dmy = iso => { if (!iso) return '—'; const d = new Date(Date.parse(iso) + 7 * 3600e3); return d.toISOString().slice(8, 10) + '/' + d.toISOString().slice(5, 7); };
const short = a => String(a || '').replace(/^DNG\./i, '');

async function api(view, body) {
  const s = await getSession();
  if (!s?.access_token) throw Error('Vui lòng đăng nhập lại.');
  const r = await fetch('/api/lead-warehouse?mode=growth' + (view ? '&view=' + view : ''), { method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Chưa tải được dữ liệu.');
  return j;
}

// ---- Định vị địa danh (OpenStreetMap Nominatim, miễn phí, lưu đệm 30 ngày, tối đa 1 lần/1,1 giây) ----
let geoQueue = Promise.resolve();
function geocode(q, reverse) {
  const key = 'zm-geo:' + (reverse ? 'r:' : '') + q, hit = JSON.parse(localStorage.getItem(key) || 'null');
  if (hit && Date.now() - hit.t < 30 * 864e5) return Promise.resolve(hit.v);
  geoQueue = geoQueue.then(() => new Promise(r => setTimeout(r, 1100))).then(async () => {
    const url = reverse ? `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=vi&${q}`
      : `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=vi&countrycodes=vn&q=${encodeURIComponent(q)}`;
    const j = await (await fetch(url)).json().catch(() => null);
    const v = reverse ? (j?.address ? [j.address.quarter || j.address.neighbourhood || j.address.road, j.address.suburb || j.address.city_district || j.address.town].filter(Boolean).join(', ') : '')
      : (j && j[0] ? { lat: +j[0].lat, lng: +j[0].lon } : null);
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), v }));
    return v;
  });
  return geoQueue;
}
async function qrDataUrl(text) { const QR = await import('qrcode'); return QR.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: 'M' }); }
async function printFlyer(p, kind) {
  const qr = await qrDataUrl(p.link), w = window.open('', '_blank');
  if (!w) { alert('Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.'); return; }
  const neighbor = kind === 'neighbor';
  const one = `<div class="f"><div class="t">${neighbor ? 'NHÀ GẦN BẠN VỪA LẮP <b>FPT</b>' : 'LẮP INTERNET · CAMERA <b>FPT</b>'}</div>
    <div class="s">${neighbor ? 'Cáp quang đã kéo tới khu mình → lắp nhanh trong ngày' : 'Tư vấn miễn phí · Lắp nhanh trong ngày'}</div>
    <img src="${qr}"><div class="q">Quét mã để nhận ưu đãi &amp; tư vấn</div><div class="n">${esc(p.staffName || '')} · FPT Telecom Đà Nẵng</div></div>`;
  w.document.write(`<!doctype html><meta charset=utf-8><title>${neighbor ? 'Tờ hàng xóm' : 'QR đối tác'} ${esc(p.name)}</title><style>@page{size:A4;margin:8mm}body{margin:0;font-family:Arial,sans-serif}
    .g{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.f{border:1.5px dashed #999;border-radius:6mm;padding:6mm;text-align:center;height:132mm;box-sizing:border-box}
    .t{font-size:17pt;font-weight:800;color:#0b2a5b}.t b{color:#f47a20}.s{font-size:11pt;margin:3mm 0}img{width:62mm;height:62mm}.q{font-size:12pt;font-weight:700;color:#f47a20}.n{font-size:10pt;color:#444;margin-top:3mm}</style>
    <div class="g">${one.repeat(4)}</div><script>onload=()=>setTimeout(()=>print(),300)<\/script>`);
  w.document.close();
}

export function renderGrowth(section, profile) {
  if (!section || profile?.role === 'ctv') return;
  section.className = 'panel gr';
  let tab = 'radar', opened = null, map = null, layers = null, cache = {}, satellite = null;
  section.innerHTML = `<div class="gr-head"><div><small>IBB5 · KÊNH KHAI THÁC TỰ ĐỘNG</small><h2 data-gr-title>Kênh khai thác</h2></div></div><div class="gr-msg" data-gr-msg></div><div data-gr-body></div>`;
  const $ = s => section.querySelector(s), body = $('[data-gr-body]');
  const msg = (t, bad) => { const m = $('[data-gr-msg]'); m.textContent = t || ''; m.className = 'gr-msg' + (bad ? ' bad' : ''); };
  const peopleSelect = (ps, val, attr, label = '— Chưa giao —') => `<select ${attr}><option value="">${label}</option>${[1, 2, 3, null].map(t => {
    const list = ps.filter(p => (p.team || null) === t); return list.length ? `<optgroup label="${t ? 'Bầy ' + t : 'Trưởng phòng / khác'}">${list.map(p => `<option value="${p.id}"${p.id === val ? ' selected' : ''}>${esc(short(p.acc))}</option>`).join('')}</optgroup>` : '';
  }).join('')}</select>`;
  const statusSelect = (val, attr) => `<select ${attr}>${Object.entries(ITEM_STATUS).map(([k, l]) => `<option value="${k}"${k === val ? ' selected' : ''}>${l}</option>`).join('')}</select>`;

  // Zalo - Maps: bảng chiến dịch + phản hồi (nền sáng, không dùng kiểu .gr nền tối của các kênh khác)
  let zalo = null;
  function showZalo(on) {
    section.classList.toggle('gr', !on);
    for (const el of section.querySelectorAll(':scope > .gr-head, :scope > [data-gr-msg], :scope > [data-gr-body]')) el.hidden = on;
    if (zalo) zalo.box.hidden = !on;
    if (!on) return;
    if (zalo) return zalo.panel.reload();
    const box = document.createElement('div'); section.append(box);
    const scripts = installScriptLibrary(box, s => box.append(s));
    const panel = installOutreachPanel(box, s => box.append(s), '📨 Zalo - Maps');
    zalo = { box, panel: { reload: () => { scripts.reload(); return panel.reload(); } } };
  }
  async function show(t) {
    showZalo(t === 'zalo');
    if (t === 'zalo') { tab = t; body.innerHTML = ''; return; }
    if (t !== tab) body.innerHTML = '';   // không để nội dung kênh cũ dưới tên kênh mới
    tab = t; msg('Đang tải…'); $('[data-gr-title]').textContent = GROWTH_TABS.find(([k]) => k === t)[1];
    try { if (t === 'business') await loadBusiness(); else cache[t] = await api(t); if (tab === t) { msg(''); draw(); } } catch (e) { if (tab === t) { opened = null; msg(e.message, true); } }   // bấm lại kênh trên menu là tải lại
  }
  function draw() {
    const d = cache[tab]; if (!d) return;
    if (tab === 'radar') return drawRadar(d);
    if (tab === 'business') return drawBusiness(d);
    if (tab === 'neighbor') return drawNeighbor(d);
    if (tab === 'learn') return drawLearn(d);
    if (tab === 'partners') return drawPartners(d);
  }

  // ---------- RADAR NHÀ MỚI ----------
  async function drawRadar(d) {
    if (!satellite) satellite = await fetch('/radar/vetinh.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (tab !== 'radar') return;   // đã chuyển sang kênh khác trong lúc tải
    const clusters = satellite ? clusterCells(satellite.cells).slice(0, 40) : [];
    const sat = new Map(d.items.filter(i => i.kind === 'satellite').map(i => [i.ext_id, i]));
    const news = d.items.filter(i => i.kind === 'news').sort((a, b) => (b.score - a.score) || String(b.published_at).localeCompare(String(a.published_at)));
    body.innerHTML = `<div class="gr-kpi"><div><b>${n(clusters.length)}</b>khu đang mọc nhà (vệ tinh)</div><div><b>${n(clusters.reduce((s, c) => s + c.ha, 0))} ha</b>diện tích nhà mới</div>
      <div><b>${n(news.length)}</b>tin khu dân cư / tái định cư</div><div><b>${n(d.partners.length)}</b>đối tác đã mời</div><div><b>${n(d.partners.reduce((s, p) => s + p.leads, 0))}</b>khách đối tác gửi</div>
      <button type="button" data-gr-refresh>↻ Làm mới tin</button></div>
      <p class="gr-src">Vệ tinh: ${satellite ? `ảnh Sentinel-2 ${esc(satellite.recent.from)} → ${esc(satellite.recent.to)} so với ${esc(satellite.base.from)} → ${esc(satellite.base.to)} (cập nhật hằng tháng, ô 200 m – thấy cụm nhà, không thấy từng căn)` : 'chưa có dữ liệu'} · Tin: Google Tin tức, tự làm mới 6 giờ/lần.</p>
      <div class="gr-radar"><div class="gr-map" data-gr-map></div>
      <div class="gr-side"><h4>🛰 Khu đang mọc nhà</h4><div class="gr-list">${clusters.map((c, i) => { const it = sat.get(c.id); return `<div class="gr-row" data-gr-focus="${c.lat},${c.lng}">
        <b>#${i + 1} <span data-gr-name="${c.lat},${c.lng}">${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}</span></b><small>${c.cells.length} ô · ~${c.ha} ha nhà mới · mức ${Math.round(c.change * 100)}%</small>
        <div class="gr-act">${peopleSelect(d.people, it?.owner_id, `data-gr-cell='${esc(JSON.stringify({ id: c.id, lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), change: c.change }))}'`)}${it ? statusSelect(it.status, `data-gr-status="${it.id}"`) : ''}</div></div>`; }).join('') || '<p class="gr-empty">Chưa có dữ liệu vệ tinh.</p>'}</div>
      <h4>📰 Tin khu dân cư mới</h4><div class="gr-list">${news.map(i => `<div class="gr-row"><a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>
        <small>${dmy(i.published_at)} · ${esc((i.info?.tags || []).join(', '))}${i.info?.qty ? ' · ' + esc(i.info.qty) : ''}${i.place ? ' · 📍 ' + esc(i.place) : ''}</small>
        <div class="gr-act">${peopleSelect(d.people, i.owner_id, `data-gr-owner="${i.id}"`)}${statusSelect(i.status, `data-gr-status="${i.id}"`)}</div></div>`).join('') || '<p class="gr-empty">Chưa có tin phù hợp.</p>'}</div></div></div>
      <p class="gr-hint">Giao một khu cho nhân sự → Telegram gửi ngay vị trí + 5 lệnh /quet đối tác quanh khu (cửa hàng vật liệu, nhà thầu, điện nước, nội thất, môi giới). Đối tác đồng ý → tạo link ở mục "Đối tác & link" trên menu; khách họ gửi vào thẳng dashboard, áp quy tắc 5/10/15 phút.</p>`;
    const L = (await import('leaflet')).default; await import('leaflet/dist/leaflet.css');
    if (map) { map.remove(); map = null; }
    map = L.map($('[data-gr-map]'), { zoomControl: true }).setView([15.99, 108.2], 11);
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
    const img = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Ảnh nền © Esri' }).addTo(map);
    L.control.layers({ 'Ảnh vệ tinh': img, 'Bản đồ đường': osm }).addTo(map);
    layers = L.layerGroup().addTo(map);
    for (const c of (satellite?.cells || [])) { const dd = 0.0009; L.rectangle([[c.lat - dd, c.lng - dd], [c.lat + dd, c.lng + dd]], { color: c.change > 0.6 ? '#ff3b30' : '#ffb020', weight: 1, fillOpacity: 0.35 }).addTo(layers); }
    clusters.forEach((c, i) => L.marker([c.lat, c.lng], { icon: L.divIcon({ className: 'gr-pin', html: `<b>${i + 1}</b>` }) }).addTo(layers).bindTooltip(`Khu #${i + 1}: ~${c.ha} ha nhà mới`));
    if (clusters.length) map.fitBounds(L.latLngBounds(clusters.map(c => [c.lat, c.lng])).pad(0.2));
    for (const i of news.filter(x => x.place).slice(0, 15)) geocode(i.place + ', Đà Nẵng').then(p => { if (p && map) L.circleMarker([p.lat, p.lng], { radius: 9, color: '#3b82f6', weight: 3, fillOpacity: 0.3 }).addTo(layers).bindTooltip(esc(i.title)); });
    for (const el of body.querySelectorAll('[data-gr-name]')) { const [la, lo] = el.dataset.grName.split(','); geocode(`lat=${la}&lon=${lo}`, true).then(v => { if (v) el.textContent = v; }); }
  }

  // ---------- DOANH NGHIỆP MỚI (toàn quốc) ----------
  const bizFilter = () => {
    if (section._bizFilter) return section._bizFilter;
    const vnDay = t => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
    let prov = []; try { prov = JSON.parse(localStorage.getItem('gr-prov') || '["Da-Nang"]').filter(s => PROVINCE_BY[s]); } catch { prov = ['Da-Nang']; }
    return (section._bizFilter = { q: '', mine: false, st: '', from: vnDay(Date.now() - 6 * 864e5), to: vnDay(Date.now()), kind: 'dn', ph: '', prov, sort: 'phone' });
  };
  const bizQuery = () => { const f = bizFilter(); return 'business&province=' + encodeURIComponent(f.prov.join(',')) + '&from=' + f.from; };
  async function loadBusiness() { const f = bizFilter(); cache.business = await api(bizQuery()); cache.business._from = f.from; cache.business._prov = f.prov.join(','); }
  function scheduleLine(d) {
    if ((d.off || []).includes('business')) return `<span class="gr-sched off">⏸ Lịch quét tự động đang TẮT (bật lại ở VP 3D)</span>`;
    const st = d.daily, today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), hr = new Date(Date.now() + 7 * 3600e3).getUTCHours();
    return SLOTS_DAILY.map(s => {
      const x = st?.date === today ? st.slots?.[s.key] : null;
      const txt = !x ? (hr < s.hour ? 'chưa tới giờ' : 'đang chờ lượt chạy') : x.looked ? `xong · ${n(x.total)} DN · 📞 ${n(x.phones)}`
        : x.queue?.length ? `đang quét nguồn ${provincesOfSlot(s.key).length - x.queue.length}/${provincesOfSlot(s.key).length} tỉnh`
        : !x.detail && x.crawled ? 'đang đọc ngành chính'
        : x.lookup?.wait === 'device' ? '⚠ đợi máy TP mở GM Scanner để tra Maps' : x.lookup?.wait === 'captcha' ? '⚠ Google hỏi captcha – nghỉ 1 giờ' : 'đang tra Google Maps';
      return `<span class="gr-sched${x?.looked ? ' ok' : ''}">⏰ ${esc(s.label)}: <b>${txt}</b>${d.isManager && !x?.looked ? ` <button type="button" data-gr-run="${s.key}" title="Chạy ngay ca này, không đợi lịch">▶ Chạy ngay</button>` : ''}</span>`;
    }).join('');
  }
  function provincePicker(d, f) {
    const c = new Map((d.counts || []).map(r => [r.province, r]));
    const sel = new Set(f.prov), label = !sel.size ? 'Toàn quốc' : sel.size === 1 ? provinceName([...sel][0]) : sel.size + ' tỉnh/thành';
    const box = (title, region) => { const list = PROVINCES.filter(p => p.region === region);
      return `<fieldset><legend>${title} <button type="button" data-gr-pall="${region}">chọn cả vùng</button></legend>${list.map(p => { const r = c.get(p.slug);
        return `<label><input type="checkbox" data-gr-prov="${p.slug}"${sel.has(p.slug) ? ' checked' : ''}>${esc(p.name)}${r ? ` <small>${n(r.total)}${Number(r.phones) ? ' · 📞' + n(r.phones) : ''}</small>` : ''}</label>`; }).join('')}</fieldset>`; };
    return `<details class="gr-prov"><summary>📍 ${esc(label)} ▾</summary><div class="gr-prov-box">${box('Miền Trung – Tây Nguyên (ca 8h)', 'mt')}${box('Các tỉnh còn lại (ca 14h)', 'other')}
      <div class="gr-prov-foot"><small>Số: DN 30 ngày qua · 📞 có SĐT</small><button type="button" data-gr-pnone>Bỏ chọn (= toàn quốc)</button><button type="button" class="pri" data-gr-papply>Xem</button></div></div></details>`;
  }
  function drawBusiness(d) {
    const vnDay = iso => iso ? new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10) : '';
    const dayOf = i => i.info?.founded || vnDay(i.created_at);                    // chi nhánh không có ngày: lấy ngày hệ thống ghi nhận
    const today = vnDay(new Date().toISOString());
    const ago = x => vnDay(new Date(Date.now() - x * 864e5).toISOString()), m1 = today.slice(0, 8) + '01';
    const f = bizFilter();
    const k = s => String(s || '').toLowerCase();
    const inKind = i => f.kind === 'all' || (f.kind === 'cn' ? !!i.info?.branch : !i.info?.branch);
    const inDay = i => { const x = dayOf(i); return x >= f.from && x <= f.to; };
    const rank = i => i.info?.maps?.phone ? 0 : i.info?.maps?.found ? 1 : !i.info?.maps ? 2 : 3;   // ưu tiên: có SĐT → thấy trên Maps → chưa tra → không thấy
    const rows = d.items.filter(i => inKind(i) && inDay(i) && (!f.q || k(i.title + ' ' + i.place + ' ' + i.info?.industry?.name).includes(k(f.q))) && (!f.mine || i.owner_id === d.me) && (!f.st || i.status === f.st) && (!f.ph || (f.ph === 'phone' ? !!i.info?.maps?.phone : f.ph === 'found' ? !!i.info?.maps?.found : f.ph === 'free' ? !i.owner_id : !i.info?.maps)))
      .sort((a, b) => (f.sort === 'phone' ? rank(a) - rank(b) : 0) || dayOf(b).localeCompare(dayOf(a)) || (b.score - a.score));
    section._bizCurrent = rows;
    const picked = section._bizPick || (section._bizPick = new Set());
    for (const id of [...picked]) if (!rows.some(r => r.id === id)) picked.delete(id);
    // Số đăng ký mỗi ngày trong khoảng chọn
    const days = [];
    for (let t0 = Date.parse(f.to + 'T00:00:00Z'); t0 >= Date.parse(f.from + 'T00:00:00Z') && days.length < 62; t0 -= 864e5) days.push(new Date(t0).toISOString().slice(0, 10));
    days.reverse();
    const per = new Map(days.map(x => [x, 0]));
    for (const i of d.items) if (inKind(i) && per.has(dayOf(i))) per.set(dayOf(i), per.get(dayOf(i)) + 1);
    const max = Math.max(1, ...per.values()), total = [...per.values()].reduce((a, b) => a + b, 0);
    const dm = x => x.slice(8) + '/' + x.slice(5, 7);
    const preset = (l, a, b) => `<button type="button" data-gr-range="${a}|${b}"${f.from === a && f.to === b ? ' class="on"' : ''}>${l}</button>`;
    const bar = x => `<button type="button" data-gr-day="${x}" title="${dm(x)}: ${per.get(x)} đăng ký"${f.from === x && f.to === x ? ' class="on"' : ''}><b>${per.get(x) || ''}</b><i style="height:${Math.round(per.get(x) / max * 100)}%"></i><small>${dm(x)}</small></button>`;
    const addr = i => String(i.place || '').replace(new RegExp(',\\s*' + (i.ward || '@@') + '(?=,|$)'), '');
    const mapsCell = i => { const m = i.info?.maps, link = `<a href="${esc(m?.url || 'https://www.google.com/maps/search/' + encodeURIComponent(i.title + ' ' + (i.place || provinceName(i.province))))}" target="_blank" rel="noopener noreferrer">Maps ↗</a>`;
      if (m?.found) return `<span class="gr-mt gr-mt-${m.level}">${MATCH_LABEL[m.level]}</span> ${m.phone ? `<b class="gr-ph">📞 ${esc(m.phone)}</b>` : '<small>Không có SĐT trên Maps</small>'}<small>${esc(m.name)}${m.category ? ' · ' + esc(m.category) : ''}</small>${m.level === 'addr' ? '<small class="gr-warn">Tên trên Maps khác tên đăng ký – xác nhận lại khi gọi</small>' : ''}<small>${esc(m.address || '')} · ${link}</small>`;
      if (m) return `<small>Không thấy trên Maps (${dmy(m.at)})${m.seen ? ' – gần nhất: ' + esc(m.seen) : ''} · ${link}</small>`;
      return `<small>Chưa tra · ${link}</small>`; };
    const owner = i => d.canAssign || !i.owner_id || i.owner_id === d.me ? peopleSelect(d.people, i.owner_id, `data-gr-owner="${i.id}"`, d.canAssign ? '— Chưa giao —' : '— Nhận việc —') : esc(short(d.people.find(p => p.id === i.owner_id)?.acc));
    const freePhone = rows.filter(i => i.info?.maps?.phone && !i.owner_id).length;
    body.innerHTML = `<div class="gr-filter gr-scheds">${scheduleLine(d)}</div>
      <div class="gr-filter gr-dates">${provincePicker(d, f)}<b>Ngày thành lập</b><input type="date" data-gr-from value="${f.from}" max="${today}">–<input type="date" data-gr-to value="${f.to}" max="${today}">
        ${preset('Hôm nay', today, today)}${preset('Hôm qua', ago(1), ago(1))}${preset('7 ngày', ago(6), today)}${preset('Tháng này', m1, today)}${preset('30 ngày', ago(29), today)}
        <select data-gr-kind><option value="dn"${f.kind === 'dn' ? ' selected' : ''}>Doanh nghiệp mới</option><option value="cn"${f.kind === 'cn' ? ' selected' : ''}>Chi nhánh / địa điểm KD</option><option value="all"${f.kind === 'all' ? ' selected' : ''}>Tất cả</option></select>
        <span class="gr-total"><b>${n(total)}</b> đăng ký / ${n(days.length)} ngày · TB ${(total / Math.max(1, days.length)).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}/ngày</span></div>
      <div class="gr-days">${days.map(bar).join('')}</div>
      <div class="gr-filter"><input data-gr-q placeholder="Tìm tên, phường, ngành…" value="${esc(f.q)}"><select data-gr-st><option value="">Mọi trạng thái</option>${Object.entries(ITEM_STATUS).map(([s, l]) => `<option value="${s}"${s === f.st ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <select data-gr-ph><option value="">Mọi DN</option><option value="phone"${f.ph === 'phone' ? ' selected' : ''}>Có SĐT (Maps)</option><option value="free"${f.ph === 'free' ? ' selected' : ''}>Chưa giao</option><option value="found"${f.ph === 'found' ? ' selected' : ''}>Đã thấy trên Maps</option><option value="todo"${f.ph === 'todo' ? ' selected' : ''}>Chưa tra Maps</option></select>
        <select data-gr-sort><option value="phone"${f.sort === 'phone' ? ' selected' : ''}>Có SĐT lên trước</option><option value="day"${f.sort === 'day' ? ' selected' : ''}>Ngày mới nhất trước</option></select>
        <label><input type="checkbox" data-gr-mine${f.mine ? ' checked' : ''}> Việc của tôi</label>
        <button type="button" data-gr-lookup title="GM Scanner trên máy bạn tự tìm trên Google Maps: tên, địa chỉ, SĐT, ngành">🔎 Tra Maps (${n(Math.min(40, rows.filter(i => !i.info?.maps && !i.info?.branch).length))})</button>
        <button type="button" data-gr-csv>⬇ Xuất Excel</button><span>${n(rows.length)} dòng · 📞 ${n(rows.filter(i => i.info?.maps?.phone).length)} · đã giao ${n(rows.filter(i => i.owner_id).length)} · ra HĐ ${n(rows.filter(i => i.status === 'won').length)}</span></div>
      ${d.canAssign ? `<div class="gr-filter gr-bulk"><b>Phân việc:</b><button type="button" data-gr-pickphone${freePhone ? '' : ' disabled'}>☑ Chọn ${n(freePhone)} DN có SĐT chưa giao</button><button type="button" data-gr-pickclear${picked.size ? '' : ' disabled'}>Bỏ chọn</button>
        <span>Đã chọn <b data-gr-npick>${n(picked.size)}</b> → giao cho</span>${peopleSelect(d.people, '', 'data-gr-bulkowner', '— Chọn nhân sự —')}<button type="button" class="pri" data-gr-bulk>Giao</button></div>` : ''}
      <div class="gr-table"><table class="gr-fixed"><colgroup>${d.canAssign ? '<col style="width:3%">' : ''}<col style="width:5%"><col style="width:${d.canAssign ? 19 : 21}%"><col style="width:14%"><col style="width:${d.canAssign ? 18 : 19}%"><col style="width:24%"><col style="width:9%"><col style="width:8%"></colgroup>
      <thead><tr>${d.canAssign ? '<th><input type="checkbox" data-gr-pickall title="Chọn tất cả dòng đang lọc"></th>' : ''}<th>Thành lập</th><th>Doanh nghiệp</th><th>Ngành chính (đăng ký)</th><th>Phường / địa chỉ</th><th>Google Maps: SĐT · tên · ngành · địa chỉ</th><th>Giao cho</th><th>Trạng thái</th></tr></thead><tbody>
      ${rows.map(i => `<tr${i.info?.maps?.phone ? ' class="gr-hasph"' : ''}>${d.canAssign ? `<td><input type="checkbox" data-gr-pick="${i.id}"${picked.has(i.id) ? ' checked' : ''}></td>` : ''}<td>${dm(dayOf(i))}${i.info?.founded ? '' : '<small>ngày ghi nhận</small>'}</td><td><b>${'★'.repeat(i.score || 0)} ${esc(i.title)}</b><small>MST ${esc(i.ext_id)}${i.info?.branch ? ' · chi nhánh' : ''}</small></td>
        <td>${esc(i.info?.industry?.name || '—')}</td><td><b>${esc(i.ward || '')}</b><small>${esc(addr(i))}</small></td>
        <td class="gr-maps">${mapsCell(i)}</td>
        <td>${owner(i)}</td><td>${statusSelect(i.status, `data-gr-status="${i.id}"`)}</td></tr>`).join('') || `<tr><td colspan="${d.canAssign ? 8 : 7}" class="gr-empty">Không có doanh nghiệp trong khoảng ngày / tỉnh này.</td></tr>`}</tbody></table></div>
      <p class="gr-hint">Nguồn: infodoanhnghiep.com (đăng lại dữ liệu mã số thuế từ cơ quan thuế), 34 tỉnh/thành. "Ngày thành lập" = ngày cấp đăng ký doanh nghiệp / mã số thuế. Trang nguồn không đăng đủ 100% DN mỗi ngày. Tự động mỗi ngày: 08:00 quét Miền Trung – Tây Nguyên, 14:00 các tỉnh còn lại → GM Scanner trên máy Trưởng phòng tra Google Maps (tên, địa chỉ, SĐT, ngành); máy tắt đúng giờ thì chạy bù ngay khi mở máy, Google hỏi captcha thì tự nghỉ 1 giờ. Máy tìm bằng tên + địa chỉ. "Khớp chắc" = đúng tên, cùng phường/đường; "Đúng địa chỉ" = đúng số nhà, đường, phường nhưng biển hiệu khác tên đăng ký (có thể là đơn vị khác cùng địa chỉ, cần hỏi lại khi gọi). DN có SĐT xếp lên đầu để phân việc.</p>`;
  }

  // ---------- HÀNG XÓM VỪA LẮP ----------
  function drawNeighbor(d) {
    const by = new Map(d.flyers.map(f => [f.ref, f]));
    body.innerHTML = `<div class="gr-kpi"><div><b>${n(d.contracts.length)}</b>HĐ Online 10 ngày qua</div><div><b>${n(d.flyers.length)}</b>tờ QR đã tạo</div>
      <div><b>${n(d.flyers.reduce((s, f) => s + f.leads, 0))}</b>khách hàng xóm quét mã</div><div><b>${n(d.flyers.reduce((s, f) => s + f.won, 0))}</b>ra HĐ</div></div>
      <div class="gr-table"><table><thead><tr><th>Ngày Online</th><th>Mã HĐ</th><th>Nhân viên</th><th>Khách</th><th>Khu / đường để in tờ</th><th>Tờ QR</th><th>Khách quét</th></tr></thead><tbody>
      ${d.contracts.map(c => { const f = by.get(c.id); return `<tr><td>${esc(c.date.slice(8, 10) + '/' + c.date.slice(5, 7))}</td><td>${esc(c.id)}</td><td>${c.team ? 'B' + c.team + ' · ' : ''}${esc(short(c.staff))}</td><td>${esc(c.customer || '')}</td>
        <td>${f ? esc(f.name.replace(/^Hàng xóm [^–]+– /, '')) : `<input data-gr-street="${esc(c.id)}" placeholder="VD: K12 Nguyễn Sinh Sắc">`}</td>
        <td>${f ? `<button type="button" data-gr-print="${esc(f.id)}">🖨 In lại</button>` : `<button type="button" class="pri" data-gr-flyer="${esc(c.id)}">＋ Tạo tờ QR</button>`}</td><td>${f ? `<b>${n(f.leads)}</b>${f.won ? ' · ' + n(f.won) + ' HĐ' : ''}` : '—'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="gr-empty">Chưa có HĐ Online trong 10 ngày qua.</td></tr>'}</tbody></table></div>
      <p class="gr-hint">Mỗi HĐ vừa Online: nhập khu/đường → in tờ (4 tờ/A4) → dán/phát cho ~10 nhà quanh đó ngay lúc kỹ thuật lắp. Hàng xóm quét QR để lại số → vào dashboard, giao đúng nhân viên, nhắc 5/10/15 phút. Bảng tính được tờ nào mang về khách.</p>`;
  }

  // ---------- CHIẾN DỊCH TỰ HỌC ----------
  function drawLearn(d) {
    const tr = r => `<tr><td><b>${esc(r.key)}</b></td><td>${n(r.campaigns)}</td><td>${n(r.sent)}</td><td>${n(r.replies)}</td><td><span class="gr-bar" style="--w:${Math.min(100, r.rate * 400)}%">${pct(r.rate)}</span></td><td>${pct(r.score)}</td><td>${n(r.positive)}</td><td>${n(r.won)}</td><td>${r.enough ? '✔' : 'đang thử'}</td></tr>`;
    const head = l => `<thead><tr><th>${l}</th><th>Chiến dịch</th><th>Đã gửi</th><th>Phản hồi</th><th>Tỉ lệ PH</th><th>Tỉ lệ chắc chắn ≥</th><th>Đồng ý TV+</th><th>Ra HĐ</th><th>Đủ mẫu</th></tr></thead>`;
    const w = d.winner, c = d.challenger, slot = d.bestSlot;
    const text = w ? `🧪 CHIẾN DỊCH TỰ HỌC – kết quả ${n(d.campaigns)} chiến dịch 90 ngày qua\n🏆 Mẫu tin đang thắng: "${w.key}" – tỉ lệ phản hồi ${pct(w.rate)} trên ${n(w.sent)} tin.${slot ? `\n⏰ Khung giờ gửi tốt nhất: ${slot.key} (${pct(slot.rate)}).` : ''}${c ? `\n🔬 Mẫu đang thử: "${c.key}" – mỗi người chạy 1 chiến dịch nhỏ bằng mẫu này để hệ thống so sánh.` : ''}\nDùng mẫu thắng cho chiến dịch chính từ hôm nay.` : '';
    body.innerHTML = `<div class="gr-win">${w ? `<div><small>🏆 MẪU TIN ĐANG THẮNG</small><b>${esc(w.key)}</b><span>${pct(w.rate)} phản hồi · ${n(w.sent)} tin · ${n(w.won)} HĐ</span></div>` : '<div><small>🏆 MẪU TIN ĐANG THẮNG</small><b>Chưa đủ dữ liệu</b><span>Cần mẫu có ≥ 30 tin đã gửi</span></div>'}
      <div><small>⏰ KHUNG GIỜ TỐT NHẤT</small><b>${slot ? esc(slot.key) : '—'}</b><span>${slot ? pct(slot.rate) + ' phản hồi' : 'Chưa đủ dữ liệu'}</span></div>
      <div><small>🔬 ĐANG THỬ</small><b>${c ? esc(c.key) : '—'}</b><span>${c ? n(c.sent) + ' tin · ' + pct(c.rate) : 'Thêm mẫu mới trên Chốt Care để thử'}</span></div>
      ${d.isManager && w ? '<button type="button" class="pri" data-gr-broadcast>📣 Gửi kết quả cho cả phòng (Telegram)</button>' : ''}</div>
      <h4>Theo mẫu tin (kịch bản Chốt Care / Top Zalo)</h4><div class="gr-table"><table>${head('Mẫu tin')}<tbody>${d.templates.map(tr).join('') || '<tr><td colspan="9" class="gr-empty">Chưa có chiến dịch ghi tên mẫu tin.</td></tr>'}</tbody></table></div>
      <h4>Theo khung giờ gửi</h4><div class="gr-table"><table>${head('Khung giờ')}<tbody>${SLOTS.map(([, , k]) => d.slots.find(s => s.key === k)).filter(Boolean).map(tr).join('') || '<tr><td colspan="9" class="gr-empty">Chưa có dữ liệu.</td></tr>'}</tbody></table></div>
      <p class="gr-hint">Xếp hạng bằng "tỉ lệ chắc chắn" (cận dưới thống kê): mẫu ít tin không được xếp trên mẫu nhiều tin chỉ vì may mắn. Mẫu cần ≥ 30 tin mới được tính thắng. Dữ liệu tự cập nhật từ mọi chiến dịch của cả phòng.</p>`;
    section._learnText = text;
  }

  // ---------- ĐỐI TÁC & LINK ----------
  function drawPartners(d) {
    const list = d.partners.filter(p => p.kind !== 'neighbor');
    body.innerHTML = `<form class="gr-new" data-gr-newpartner><b>＋ Link giới thiệu mới</b>
      <select name="kind"><option value="partner">Đối tác (nhà thầu, VLXD, môi giới…)</option><option value="staff">Link riêng của tôi (đăng Zalo/Facebook)</option></select>
      <input name="name" required maxlength="120" placeholder="Tên đối tác / tên link"><input name="phone" maxlength="15" placeholder="SĐT đối tác (nếu có)"><input name="note" maxlength="300" placeholder="Ghi chú: khu, hoa hồng…">
      ${d.canAssign ? peopleSelect(d.people, d.me, 'name="owner"', '— Người phụ trách —') : ''}<button class="pri" type="submit">Tạo link + QR</button></form>
      <div class="gr-table"><table><thead><tr><th>Đối tác / link</th><th>Loại</th><th>Phụ trách</th><th>Link</th><th>Khách gửi</th><th>Ra HĐ</th><th>Gần nhất</th><th></th></tr></thead><tbody>
      ${list.map(p => `<tr class="${p.active ? '' : 'off'}"><td><b>${esc(p.name)}</b><small>${esc(p.phone || '')} ${esc(p.note || '')}</small></td><td>${PARTNER_KIND[p.kind]}</td><td>${esc(short(d.people.find(x => x.id === p.owner_id)?.acc))}</td>
        <td><button type="button" data-gr-copy="${esc(p.link)}">Sao chép</button> <button type="button" data-gr-print="${esc(p.id)}">🖨 QR</button></td><td><b>${n(p.leads)}</b></td><td>${n(p.won)}</td><td>${dmy(p.last)}</td>
        <td><button type="button" data-gr-off="${esc(p.id)}" data-active="${p.active ? 0 : 1}">${p.active ? 'Tắt' : 'Bật'}</button></td></tr>`).join('') || '<tr><td colspan="8" class="gr-empty">Chưa có link nào.</td></tr>'}</tbody></table></div>
      <p class="gr-hint">Khách mở link/quét QR → để lại số → vào dashboard, giao đúng người phụ trách, Telegram báo ngay, nhắc 5/10/15 phút theo quy tắc khóa. Tính được đối tác nào mang về bao nhiêu khách và HĐ để trả hoa hồng.</p>`;
  }

  // khoảng ngày lùi trước mốc đã tải hoặc đổi tỉnh → tải lại từ máy chủ; còn lại lọc tại chỗ
  async function bizRedraw(force) {
    const f = bizFilter(), d = cache.business;
    if (force || !d || f.from < d._from || f.prov.join(',') !== d._prov) { msg('Đang tải…'); await loadBusiness(); msg(''); }
    drawBusiness(cache.business);
  }
  // ---------- Thao tác ----------
  const findPartner = id => (cache.partners?.partners || []).concat(cache.neighbor?.flyers || [], cache.radar?.partners || []).find(p => p.id === id);
  section.addEventListener('click', async ev => {
    const b = ev.target.closest('button,[data-gr-focus]'); if (!b) return;
    try {
      if (b.dataset.grFocus && map && !ev.target.closest('select')) { const [la, lo] = b.dataset.grFocus.split(','); map.setView([+la, +lo], 16); return; }
      if (b.dataset.grRange || b.dataset.grDay) { const [a, c] = (b.dataset.grRange || b.dataset.grDay + '|' + b.dataset.grDay).split('|'); Object.assign(bizFilter(), { from: a, to: c }); return bizRedraw(); }
      if (b.hasAttribute('data-gr-lookup')) {
        const ids = (section._bizCurrent || []).filter(i => !i.info?.maps).slice(0, 40).map(i => i.id);
        if (!ids.length) return msg('Các DN trong bộ lọc đã tra hết. Đổi ngày hoặc bộ lọc để tra tiếp.');
        const r = await api('', { op: 'lookup', ids });
        msg(`Đã gửi ${r.queued} DN sang GM Scanner trên máy bạn. Máy mở 1 cửa sổ Google Maps tra lần lượt (~10 giây/DN); kết quả tự hiện, Telegram báo khi xong.`);
        clearInterval(section._lkTimer); let k = 0;
        section._lkTimer = setInterval(async () => { if (++k > 40 || tab !== 'business') return clearInterval(section._lkTimer); try { await loadBusiness(); drawBusiness(cache.business); } catch { /* thử lại lượt sau */ } }, 20000);
        return;
      }
      if (b.dataset.grRun) { msg('Đang chạy ca ' + b.dataset.grRun + 'h (quét nguồn có thể mất 1–2 phút)…'); const r = await api('', { op: 'run-now', slot: b.dataset.grRun }); msg((r.steps || []).join(' · ') || r.skip || 'Đã chạy.'); await loadBusiness(); return drawBusiness(cache.business); }
      if (b.dataset.grPall) { section.querySelectorAll('[data-gr-prov]').forEach(x => { if (PROVINCE_BY[x.dataset.grProv]?.region === b.dataset.grPall) x.checked = true; }); return; }
      if (b.hasAttribute('data-gr-pnone')) { section.querySelectorAll('[data-gr-prov]').forEach(x => { x.checked = false; }); return; }
      if (b.hasAttribute('data-gr-papply')) { const f = bizFilter(); f.prov = [...section.querySelectorAll('[data-gr-prov]:checked')].map(x => x.dataset.grProv); localStorage.setItem('gr-prov', JSON.stringify(f.prov)); section._bizPick?.clear(); return bizRedraw(true); }
      if (b.hasAttribute('data-gr-pickphone')) { (section._bizCurrent || []).filter(i => i.info?.maps?.phone && !i.owner_id).forEach(i => section._bizPick.add(i.id)); return drawBusiness(cache.business); }
      if (b.hasAttribute('data-gr-pickclear')) { section._bizPick.clear(); return drawBusiness(cache.business); }
      if (b.hasAttribute('data-gr-bulk')) {
        const ids = [...(section._bizPick || [])], owner = $('[data-gr-bulkowner]')?.value;
        if (!ids.length) return msg('Chưa chọn doanh nghiệp nào (tích ô đầu dòng).', true);
        if (!owner) return msg('Chọn nhân sự nhận việc.', true);
        const r = await api('', { op: 'assign-many', ids, owner }); section._bizPick.clear();
        msg(`Đã giao ${r.assigned} DN, nhân sự nhận 1 tin Telegram gộp.`); await loadBusiness(); return drawBusiness(cache.business);
      }
      if (b.hasAttribute('data-gr-csv')) {
        const rows = section._bizCurrent || [], q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
        const head = ['Ngày thành lập', 'Tỉnh/thành', 'Tên đăng ký', 'MST', 'Ngành chính (đăng ký)', 'Địa chỉ đăng ký', 'Phường', 'Tên trên Google Maps', 'SĐT (Google Maps)', 'Ngành (Google Maps)', 'Địa chỉ (Google Maps)', 'Độ khớp', 'Link Maps', 'Giao cho', 'Trạng thái'];
        const ppl = cache.business?.people || [];
        const lines = rows.map(i => { const m = i.info?.maps || {}; return [i.info?.founded || '', provinceName(i.province), i.title, i.ext_id, i.info?.industry?.name || '', i.place, i.ward, m.found ? m.name : '', m.found ? m.phone : '', m.found ? m.category : '', m.found ? m.address : '', m.found ? MATCH_LABEL[m.level] : (i.info?.maps ? 'Không thấy' : 'Chưa tra'), m.url || '', short(ppl.find(p => p.id === i.owner_id)?.acc), ITEM_STATUS[i.status] || ''].map(q).join(','); });
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = `doanh-nghiep-moi_${bizFilter().from}_${bizFilter().to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        return msg(`Đã xuất ${rows.length} dòng (mở bằng Excel).`);
      }
      if (b.hasAttribute('data-gr-refresh')) { msg('Đang lấy dữ liệu mới…'); cache[tab] = await api(tab + '&refresh=1'); msg(''); return draw(); }
      if (b.dataset.grCopy) { await navigator.clipboard.writeText(b.dataset.grCopy); return msg('Đã sao chép link.'); }
      if (b.dataset.grPrint) { const p = findPartner(b.dataset.grPrint); if (p) return printFlyer({ ...p, staffName: profile.full_name }, p.kind); return; }
      if (b.dataset.grOff) { await api('', { op: 'partner-off', id: b.dataset.grOff, active: b.dataset.active === '1' }); return show(tab); }
      if (b.dataset.grFlyer) {
        const id = b.dataset.grFlyer, street = section.querySelector(`[data-gr-street="${CSS.escape(id)}"]`)?.value.trim();
        if (!street) return msg('Nhập khu/đường của HĐ trước khi tạo tờ.', true);
        const { partner } = await api('', { op: 'partner', kind: 'neighbor', name: `Hàng xóm ${id} – ${street}`, ref: id });
        await printFlyer({ ...partner, staffName: profile.full_name }, 'neighbor'); return show('neighbor');
      }
      if (b.hasAttribute('data-gr-broadcast')) { if (!confirm('Gửi kết quả mẫu tin thắng cho toàn bộ nhân sự qua Telegram?')) return; const r = await api('', { op: 'broadcast-winner', text: section._learnText }); return msg(`Đã gửi cho ${r.sent} nhân sự.`); }
    } catch (e) { msg(e.message, true); }
  });
  section.addEventListener('change', async ev => {
    const el = ev.target;
    try {
      if (el.dataset.grOwner) { await api('', { op: 'item', id: el.dataset.grOwner, owner: el.value || null }); msg(el.value ? 'Đã giao, nhân sự nhận Telegram.' : 'Đã bỏ giao.'); return show(tab); }
      if (el.dataset.grCell) { await api('', { op: 'item', cell: JSON.parse(el.dataset.grCell), owner: el.value || null }); msg(el.value ? 'Đã giao khu, nhân sự nhận Telegram kèm lệnh quét đối tác.' : 'Đã bỏ giao.'); return show(tab); }
      if (el.dataset.grPick) { el.checked ? section._bizPick.add(+el.dataset.grPick) : section._bizPick.delete(+el.dataset.grPick); const c = $('[data-gr-npick]'); if (c) c.textContent = n(section._bizPick.size); return; }
      if (el.matches('[data-gr-pickall]')) { (section._bizCurrent || []).forEach(i => el.checked ? section._bizPick.add(i.id) : section._bizPick.delete(i.id)); return drawBusiness(cache.business); }
      if (el.dataset.grStatus) { await api('', { op: 'item', id: el.dataset.grStatus, status: el.value }); return msg('Đã cập nhật trạng thái.'); }
      if (el.matches('[data-gr-st],[data-gr-mine],[data-gr-from],[data-gr-to],[data-gr-kind],[data-gr-ph],[data-gr-sort]')) { const f = bizFilter(); Object.assign(f, { sort: $('[data-gr-sort]').value, ph: $('[data-gr-ph]').value, st: $('[data-gr-st]').value, mine: $('[data-gr-mine]').checked, kind: $('[data-gr-kind]').value, from: $('[data-gr-from]').value || f.from, to: $('[data-gr-to]').value || f.to }); if (f.from > f.to) [f.from, f.to] = [f.to, f.from]; return bizRedraw(); }
    } catch (e) { msg(e.message, true); }
  });
  section.addEventListener('input', ev => { if (ev.target.matches('[data-gr-q]')) { bizFilter().q = ev.target.value; clearTimeout(section._qt); section._qt = setTimeout(() => { drawBusiness(cache.business); const q = $('[data-gr-q]'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 300); } });
  section.addEventListener('submit', async ev => {
    if (!ev.target.matches('[data-gr-newpartner]')) return; ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try { const { partner } = await api('', { op: 'partner', ...f }); await navigator.clipboard.writeText(partner.link).catch(() => {}); msg('Đã tạo link và sao chép: ' + partner.link); show('partners'); } catch (e) { msg(e.message, true); }
  });
  // Mỗi kênh là một mục con trên menu: #channels/<kênh>. main.js báo 'ibb5:page' mỗi lần đổi trang.
  const open = () => { const [page, t] = location.hash.slice(1).split('/'); if (page !== 'channels' || (t === opened && t !== 'zalo') || !GROWTH_TABS.some(([k]) => k === t)) return; opened = t; show(t); };
  window.addEventListener('ibb5:page', open); open();
}
