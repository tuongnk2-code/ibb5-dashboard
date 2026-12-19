// AI Zalo Maps – Thống kê theo nhân sự (lọc ngày / nhiều ngày / tháng, xuất Excel) và Bản đồ nhiệt khu vực đã quét.
// Bản đồ dùng Leaflet + OpenStreetMap: miễn phí, không cần khóa Google Maps. Chỉ tải thư viện khi mở tab bản đồ.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('vi-VN');
const vnToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (ymd, k) => new Date(Date.parse(ymd + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
const dmy = ymd => ymd.split('-').reverse().join('/');
const when = t => new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990', '#dcbeff', '#9a6324', '#800000', '#aaffc3', '#808000', '#000075', '#ffd8b1', '#a9a9a9'];

// Phạm vi xem: cả phòng · 1 bầy · 1 nhân sự (mọi nhân sự trừ CTV đều tự chọn được)
function whoSelect(state, people) {
  const teams = [...new Set(people.map(p => p.team).filter(Boolean))].sort();
  const opt = (v, l) => `<option value="${esc(v)}"${v === (state.who || '') ? ' selected' : ''}>${esc(l)}</option>`;
  return `<select data-zr-who class="on" aria-label="Phạm vi xem">${opt('', '🏢 Cả phòng')}
    ${teams.length ? `<optgroup label="Theo bầy">${teams.map(n => opt('team:' + n, '👥 Bầy ' + n + ' (' + people.filter(p => p.team === n).length + ' người)')).join('')}</optgroup>` : ''}
    <optgroup label="Theo nhân sự">${[...people].sort((a, b) => (a.team || 9) - (b.team || 9) || String(a.acc).localeCompare(String(b.acc))).map(p => opt(p.id, '👤 ' + p.acc)).join('')}</optgroup></select>`;
}
// Bộ lọc thời gian dùng chung cho 2 tab
// Mục đang áp dụng sáng (class on), mục không dùng màu nâu tối. mode: today · 7 · month · pick (chọn tháng) · custom (từ–đến)
export function rangeBar(state, people) {
  const today = vnToday(), one = state.from === today && state.to === today;
  const mode = state.mode && !(state.mode === 'today' && !one) ? state.mode : one ? 'today' : 'custom';
  const btn = (k, l) => `<button type="button" data-zr="${k}"${mode === k ? ' class="on"' : ''} aria-pressed="${mode === k}">${l}</button>`, lit = k => mode === k ? ' class="on"' : '';
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.parse(vnToday().slice(0, 7) + '-01T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  return `<div class="zm-range">
    ${btn('today', 'Hôm nay')}${btn('7', '7 ngày')}${btn('month', 'Tháng này')}
    <select data-zr-month${lit('pick')} aria-label="Chọn tháng"><option value="">Tháng…</option>${months.map(m => `<option value="${m}"${mode === 'pick' && state.from === m + '-01' ? ' selected' : ''}>${m.slice(5)}/${m.slice(0, 4)}</option>`).join('')}</select>
    <label>Từ <input type="date" data-zr-from${lit('custom')} value="${state.from}" max="${vnToday()}"></label><label>đến <input type="date" data-zr-to${lit('custom')} value="${state.to}" max="${vnToday()}"></label>
    ${people?.length ? whoSelect(state, people) : ''}
    <span class="zm-range-sp"></span><span class="zm-range-x" data-zr-extra></span></div>`;
}
export function applyRange(state, el) {
  const t = vnToday();
  if (el.dataset.zr === 'today') { state.mode = 'today'; state.from = state.to = t; return true; }
  if (el.dataset.zr === '7') { state.mode = '7'; state.from = addDays(t, -6); state.to = t; return true; }
  if (el.dataset.zr === 'month') { state.mode = 'month'; state.from = t.slice(0, 8) + '01'; state.to = t; return true; }
  if (el.matches('[data-zr-month]') && el.value) { const m = el.value; state.mode = 'pick'; state.from = m + '-01'; const end = addDays(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 10), -1); state.to = end > t ? t : end; return true; }
  if (el.matches('[data-zr-from]') && el.value) { state.mode = 'custom'; state.from = el.value; if (state.to < state.from) state.to = state.from; return true; }
  if (el.matches('[data-zr-to]') && el.value) { state.mode = 'custom'; state.to = el.value; if (state.from > state.to) state.from = state.to; return true; }
  if (el.matches('[data-zr-who]')) { state.who = el.value; return true; }
  return false;
}

// ---------- Thống kê ----------
const COLS = [
  ['acc', 'Nhân sự'], ['scans', 'Phiên quét'], ['places', 'Địa điểm quét'], ['placePhones', 'Có SĐT'],
  ['campaigns', 'Chiến dịch'], ['campMaps', '· từ Maps'], ['campImport', '· nạp data'], ['phones', 'Số đưa vào gửi'], ['sent', 'Đã gửi'], ['failed', 'Lỗi gửi'],
  ['replies', 'Phản hồi'], ['rate', 'Tỷ lệ PH %'], ['handled', 'Đã xử lý'], ['positive', 'Đồng ý TV+'], ['won', 'Ký HĐ'], ['late', 'Quá 15p'],
];
export function totalsOf(rows) {
  const t = { acc: 'TỔNG' };
  for (const [k] of COLS.slice(1)) t[k] = rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  t.rate = t.sent ? Math.round(t.replies / t.sent * 1000) / 10 : 0;
  return t;
}
export function noteOf(r) {
  if (!r.scans && !r.campaigns && !r.replies) return 'Chưa hoạt động trong kỳ';
  const a = [];
  if (r.replies && r.handled < r.replies) a.push(`${n(r.replies - r.handled)} phản hồi chưa xử lý`);
  if (r.late) a.push(`${n(r.late)} lần trễ 15 phút`);
  if (r.sent && !r.replies) a.push('Chưa có phản hồi');
  if (r.won) a.push(`${n(r.won)} HĐ`);
  return a.join(' · ') || 'Ổn';
}
// Gom theo cấu trúc bầy của dashboard: Bầy 1, 2, 3 rồi Trưởng phòng / ngoài danh sách
export const teamLabel = t => t ? 'Bầy ' + t : 'Trưởng phòng / khác';
export function groupByTeam(rows) {
  const g = new Map();
  for (const r of rows) { const k = r.team || 0; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  return [...g.entries()].sort((a, b) => (a[0] || 9) - (b[0] || 9)).map(([team, list]) => ({ team: team || null, rows: list.sort((a, b) => String(a.acc).localeCompare(String(b.acc))) }));
}
export function statsTable(data) {
  const rows = [...(data.rows || [])];
  if (!rows.length) return '<p class="zm-empty">Không có dữ liệu.</p>';
  const tot = totalsOf(rows), maxRate = Math.max(1, ...rows.map(r => r.rate));
  const cell = (r, k) => k === 'acc' ? `<th title="${esc(r.name || '')}">${esc(r.acc || r.name)}</th>`
    : k === 'rate' ? `<td><span class="zm-bar" style="--w:${Math.round(r.rate / maxRate * 100)}%">${r.rate.toLocaleString('vi-VN')}</span></td>`
    : `<td class="${(k === 'late' && r[k]) ? 'bad' : (k === 'won' && r[k]) ? 'good' : !r[k] ? 'zero' : ''}">${n(r[k])}</td>`;
  return `<div class="zm-table-wrap"><table class="zm-stats"><thead><tr>${COLS.map(([, l]) => `<th>${l}</th>`).join('')}<th>Nhận xét</th></tr></thead>
    <tbody>${groupByTeam(rows).map(g => `<tr class="zm-team-h"><td colspan="${COLS.length + 1}">${esc(teamLabel(g.team))} · ${g.rows.length} người</td></tr>`
      + g.rows.map(r => `<tr>${COLS.map(([k]) => cell(r, k)).join('')}<td class="note">${esc(noteOf(r))}</td></tr>`).join('')
      + (g.team && g.rows.length > 1 ? `<tr class="zm-team-t">${COLS.map(([k]) => cell({ ...totalsOf(g.rows), acc: 'TỔNG ' + teamLabel(g.team).toUpperCase() }, k)).join('')}<td></td></tr>` : '')).join('')}</tbody>
    ${rows.length > 1 ? `<tfoot><tr>${COLS.map(([k]) => cell({ ...tot, acc: 'TỔNG PHÒNG' }, k)).join('')}<td></td></tr></tfoot>` : ''}</table></div>
    <p class="zm-hint">Phản hồi tính theo ngày khách trả lời lần đầu · Chiến dịch, số gửi tính theo ngày bắt đầu chiến dịch · Quá 15p = lần hệ thống báo Trưởng phòng · Đồng ý TV+ = đồng ý tư vấn, đã giao NV hoặc ký HĐ.</p>`;
}
export async function exportStatsXlsx(data) {
  const XLSX = await import('xlsx');
  const rows = [...(data.rows || [])];
  const head = ['Bầy', 'Mã acc', 'Họ tên', ...COLS.slice(1).map(c => c[1].replace(/^· /, 'Chiến dịch ')), 'Nhận xét'];
  const line = (r, team) => [team, r.acc, r.name || '', ...COLS.slice(1).map(([k]) => Number(r[k]) || 0), /^TỔNG/.test(r.acc) ? '' : noteOf(r)];
  const aoa = [[`THỐNG KÊ AI ZALO MAPS · ${dmy(data.range.from)}${data.range.to !== data.range.from ? ' – ' + dmy(data.range.to) : ''}`], [], head];
  for (const g of groupByTeam(rows)) {
    for (const r of g.rows) aoa.push(line(r, teamLabel(g.team)));
    if (g.team && g.rows.length > 1) aoa.push(line({ ...totalsOf(g.rows), acc: 'TỔNG ' + teamLabel(g.team).toUpperCase() }, ''));
  }
  if (rows.length > 1) aoa.push(line({ ...totalsOf(rows), acc: 'TỔNG PHÒNG' }, ''));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = head.map((h, i) => ({ wch: i === 2 ? 24 : i === 1 ? 16 : i === head.length - 1 ? 34 : Math.max(9, h.length + 2) }));
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: head.length - 1 } }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Thong ke');
  XLSX.writeFile(wb, `ThongKe_AIZaloMaps_${data.range.from}${data.range.to !== data.range.from ? '_' + data.range.to : ''}.xlsx`);
}

// ---------- Bản đồ nhiệt ----------
let leaflet = null;
async function loadLeaflet() {
  if (leaflet) return leaflet;
  const L = (await import('leaflet')).default;
  await import('leaflet/dist/leaflet.css');
  window.L = L;                                   // leaflet.heat gắn vào biến toàn cục L
  await import('leaflet.heat');
  return (leaflet = L);
}
export function colorOf(people, id) {
  const i = Math.max(0, people.findIndex(p => p.id === id));
  return PALETTE[i % PALETTE.length];
}
// Địa bàn khai thác: ai đã khai thác ở đâu, ngành gì, kết quả ra sao, có trùng nhau không.
// Bản đồ OpenStreetMap + tra vị trí tuyến/phường bằng Nominatim (miễn phí, lưu tạm trên máy 30 ngày, tối đa 1 lượt/giây).
const GEO_TTL = 30 * 86400e3;
const geoQueue = [];
let geoBusy = false;
function geocode(place, province) {
  const key = 'zm-geo:' + (place + '|' + province).toLowerCase();
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.at < GEO_TTL) return Promise.resolve(c.v); } catch { /* bỏ qua */ }
  return new Promise(resolve => { geoQueue.push({ key, q: [place, province, 'Việt Nam'].filter(Boolean).join(', '), resolve }); pump(); });
}
async function pump() {
  if (geoBusy) return; geoBusy = true;
  while (geoQueue.length) {
    const job = geoQueue.shift();
    let v = null;
    try {
      const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&polygon_geojson=1&polygon_threshold=0.0003&accept-language=vi&q=' + encodeURIComponent(job.q);
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      const j = r.ok ? await r.json() : [];
      if (j[0]) v = { lat: +j[0].lat, lng: +j[0].lon, geojson: j[0].geojson || null, name: j[0].display_name || '' };
      try { localStorage.setItem(job.key, JSON.stringify({ at: Date.now(), v })); } catch { /* đầy bộ nhớ: bỏ qua */ }
    } catch { /* mất mạng: lần sau tra lại */ }
    job.resolve(v);
    await new Promise(r => setTimeout(r, 1100));
  }
  geoBusy = false;
}

const pctOf = (a, b) => b ? Math.round(a * 100 / b) + '%' : '0%';
// Dòng data trùng / tổng data quét cho 1 địa bàn hoặc cả kỳ
function dupLine(d, full) {
  if (!d || !d.measured) return `<div class="zt-dup na">Data trùng: chưa đo được <small>(máy GM Scanner cần bản 3.4.0)</small></div>`;
  const part = d.measured < d.sessions ? ` <small>· đo được ${n(d.measured)}/${n(d.sessions)} phiên</small>` : '';
  return `<div class="zt-dup${d.cross ? ' bad' : ''}"><span>🔁 <b>${n(d.dup)}</b> trùng / <b>${n(d.total)}</b> data quét (${pctOf(d.dup, d.total)}) · <b>${n(d.unique)}</b> data mới${part}</span>
    ${full !== false ? `<small>Trùng giữa các nhân sự: ${n(d.cross)} · tự quét lại: ${n(d.self)}${d.crossPhones ? ` · SĐT trùng giữa nhân sự: ${n(d.crossPhones)}` : ''}</small>` : ''}</div>`;
}
const STATUS_TEXT = { done: '✔ Xong', stopped: '⏹ Dừng giữa chừng', running: '⏳ Đang quét', unknown: '—' };
export function createScanMap(host) {
  let map = null, L = null, layers = null, heat = null, lastData = null, mode = 'area', geoOf = [];
  host.innerHTML = `<div class="zt">
    <div class="zt-kpis" data-zt-kpis></div>
    <div class="zt-main">
      <div class="zt-mapcol"><div class="zm-map" data-zm-map></div>
        <div class="zt-maptools"><div class="zt-mode" role="group" aria-label="Chế độ bản đồ"><button type="button" data-zt-mode="area" class="on">📍 Địa bàn</button><button type="button" data-zt-mode="heat">🔥 Bản đồ nhiệt</button></div><span class="zt-scope" data-zt-scope></span><span data-zt-legend></span></div></div>
      <aside class="zt-side"><h5>Địa bàn đã khai thác <small>· bấm để xem trên bản đồ</small></h5><div class="zt-areas" data-zt-areas></div></aside>
    </div>
    <h5 class="zt-h">Nhật ký phiên quét <small>· ai quét, ngành gì, ở đâu, kết quả ra sao</small></h5>
    <div class="zt-tablewrap" data-zt-sessions></div></div>`;
  const $ = s => host.querySelector(s);
  async function ensure() {
    if (map) return;
    L = await loadLeaflet();
    map = L.map($('[data-zm-map]'), { zoomControl: true, zoomSnap: 1 }).setView([16.06, 108.21], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    layers = L.featureGroup().addTo(map);
  }
  const people = () => lastData.people?.length ? lastData.people : [...new Map((lastData.sessions || []).map(s => [s.profile_id, { id: s.profile_id, acc: s.acc }])).values()];
  const short = a => String(a || '').replace(/^dng\./i, '');
  function drawLists() {
    const d = lastData, areas = d.areas || [], ss = d.sessions || [], P = people();
    const sum = k => areas.reduce((s, a) => s + (a[k] || 0), 0), over = areas.filter(a => a.overlap).length;
    $('[data-zt-kpis]').innerHTML = [[n(ss.length), 'phiên quét'], [n(areas.length), 'địa bàn'], [n(sum('places')), 'địa điểm thu được'], [n(sum('sent')), 'tin đã gửi'], [n(sum('replies')), 'khách phản hồi'], [n(sum('agreed')), 'đồng ý / chốt'],
      [d.dup?.measured ? `${n(d.dup.dup)}/${n(d.dup.total)}` : '—', d.dup?.measured ? `data trùng (${pctOf(d.dup.dup, d.dup.total)})` : 'data trùng · chưa đo', d.dup?.cross ? 'warn' : ''],
      [n(over), 'địa bàn trùng người', over ? 'warn' : '']].map(([v, l, c]) => `<div class="${c || ''}"><b>${v}</b><span>${l}</span></div>`).join('');
    $('[data-zt-areas]').innerHTML = areas.length ? areas.map((a, i) => `<button type="button" class="zt-area${a.overlap ? ' over' : ''}" data-zt-area="${i}">
      <div class="zt-area-top"><b>📍 ${esc(a.place || 'Không rõ địa bàn')}</b><small>${esc(a.province)}</small></div>
      <div class="zt-chips">${a.staff.map(s => `<span title="${esc(teamLabel(s.team))}"><i style="background:${colorOf(P, s.id)}"></i>${s.team ? 'B' + s.team + ' · ' : ''}${esc(short(s.acc))}</span>`).join('')}</div>
      <div class="zt-kw">${a.keywords.map(esc).join(' · ')}</div>
      <div class="zt-nums"><span>${n(a.sessions)} phiên</span><span>${n(a.places)} địa điểm</span><span>gửi ${n(a.sent)}</span><span>phản hồi ${n(a.replies)}</span>${a.agreed ? `<span>đồng ý ${n(a.agreed)}</span>` : ''}</div>
      ${dupLine(a.dup)}
      ${a.overlap ? `<em>⚠ ${a.staff.length} người cùng khai thác${a.sameKeyword.length ? ' – trùng cả ngành ' + a.sameKeyword.map(esc).join(', ') : ' (khác ngành)'}</em>` : ''}
      <time>Lần cuối ${when(a.last)}</time></button>`).join('') : '<p class="zt-empty">Chưa có phiên quét nào trong kỳ đã chọn. Thử chọn "7 ngày" hoặc "Tháng này".</p>';
    $('[data-zt-sessions]').innerHTML = ss.length ? `<table class="zt-table"><thead><tr><th>Thời gian</th><th>Bầy</th><th>Nhân sự</th><th>Ngành nghề</th><th>Địa bàn</th><th>Phường (từ kết quả)</th><th>Địa điểm</th><th>Trạng thái</th><th title="Số địa điểm của phiên này đã có nhân sự khác quét trong kỳ">Trùng người khác</th><th>Nạp gửi</th><th>Đã gửi</th><th>Phản hồi</th><th>Đồng ý</th></tr></thead><tbody>
      ${ss.map(s => `<tr><td>${when(s.finished_at || s.started_at)}</td><td>${s.team ? 'Bầy ' + s.team : '—'}</td><td><b style="color:${colorOf(P, s.profile_id)}">${esc(short(s.acc))}</b></td><td>${esc(s.keywords)}</td><td>${esc([s.place, s.province].filter(Boolean).join(', '))}</td>
        <td>${esc((s.wards || []).slice(0, 3).join(', ') || '—')}</td><td class="num">${s.places == null ? '—' : n(s.places)}</td><td>${STATUS_TEXT[s.status] || '—'}</td><td class="num">${s.measured ? (s.dupOthers ? `<b class="zt-bad">${n(s.dupOthers)}</b> <small>(${pctOf(s.dupOthers, s.places || s.dupOthers)})</small>` : '0') : '<small>chưa đo</small>'}</td>
        <td class="num">${s.loaded ? n(s.loaded) : '—'}</td><td class="num">${s.loaded ? n(s.sent) : '—'}</td><td class="num">${s.loaded ? n(s.replies) : '—'}</td><td class="num">${s.loaded ? n(s.agreed) : '—'}</td></tr>`).join('')}</tbody></table>
      <p class="zt-note">"Nạp gửi / Đã gửi / Phản hồi" lấy từ chiến dịch gửi tin chạy trong 4 giờ sau phiên quét. "—" = phiên đó chưa được đưa đi gửi tin.</p>` : '';
  }
  async function drawMap() {
    if (!map) return;
    layers.clearLayers(); if (heat) { map.removeLayer(heat); heat = null; }
    const areas = lastData.areas || [], P = people();
    const pts = (lastData.sessions || []).flatMap(s => s.points || []);
    const ss = lastData.sessions || [], who = new Set(ss.map(s => s.profile_id));
    $('[data-zt-scope]').textContent = `Đang xem: ${lastData.scopeLabel || 'Cả phòng'} · ${n(ss.length)} phiên · ${n(who.size)} nhân sự`;
    $('[data-zt-legend]').innerHTML = P.filter(p => areas.some(a => a.staff.some(s => s.id === p.id))).map(p => `<span><i style="background:${colorOf(P, p.id)}"></i>${esc(short(p.acc))}</span>`).join('') + (areas.some(a => a.overlap) ? '<span><i class="over"></i>Địa bàn trùng người</span>' : '');
    const token = lastData;
    geoOf = await Promise.all(areas.map(a => a.place ? geocode(a.place, a.province) : null));
    if (token !== lastData) return;
    if (mode === 'heat') {
      // Nhiệt = toàn bộ phiên quét trong phạm vi: điểm toạ độ thật (máy ≥3.2.0) + tuyến/phường đã quét, đậm theo số địa điểm
      const hp = pts.map(p => [p[0], p[1], 1]);
      areas.forEach((a, i) => {
        const g = geoOf[i]; if (!g) return;
        if (a.points) return;                                   // địa bàn đã có điểm thật: không cộng thêm
        const line = g.geojson && /LineString/.test(g.geojson.type) ? (g.geojson.type === 'LineString' ? g.geojson.coordinates : g.geojson.coordinates.flat()) : null;
        const coords = line && line.length ? line.filter((_, k) => k % Math.ceil(line.length / 40) === 0).map(c => [c[1], c[0]]) : [[g.lat, g.lng]];
        const w = Math.max(1, a.places || 1) / coords.length;
        for (const c of coords) hp.push([c[0], c[1], w]);
        L.circleMarker([g.lat, g.lng], { radius: 10, opacity: 0, fillOpacity: 0 }).bindTooltip(`<b>${esc(a.place)}</b> · ${n(a.places)} địa điểm<br>${a.staff.map(s => esc(short(s.acc))).join(', ')}`, { className: 'zt-tip' }).addTo(layers).on('click', () => focusArea(i));
      });
      const max = Math.max(1, ...hp.map(p => p[2]));
      if (hp.length) heat = L.heatLayer(hp, { radius: 28, blur: 22, maxZoom: 15, max: max * 0.7, minOpacity: 0.35 }).addTo(map);
      const b = hp.length ? L.latLngBounds(hp.map(p => [p[0], p[1]])) : null;
      if (b && b.isValid()) map.fitBounds(b.pad(0.3), { maxZoom: 15 });
      return;
    }
    areas.forEach((a, i) => {
      const g = geoOf[i]; if (!g) return;
      const col = a.overlap ? '#ef4444' : colorOf(P, a.staff[0]?.id);
      if (g.geojson && g.geojson.type !== 'Point') L.geoJSON(g.geojson, { style: { color: col, weight: 7, opacity: 0.85, fillColor: col, fillOpacity: 0.12 } }).addTo(layers);
      L.circleMarker([g.lat, g.lng], { radius: Math.min(22, 7 + Math.sqrt(a.places || 1)), color: '#fff', weight: 2, fillColor: col, fillOpacity: 0.9 })
        .bindTooltip(`<b>${esc(a.place)}</b> · ${n(a.places)} địa điểm<br>${a.staff.map(s => esc(short(s.acc))).join(', ')}`, { permanent: true, direction: 'top', className: 'zt-tip', offset: [0, -8] })
        .addTo(layers).on('click', () => focusArea(i));
    });
    const b = layers.getBounds();
    if (b.isValid()) map.fitBounds(b.pad(0.25), { maxZoom: 15 });
    else if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 15 });
  }
  function focusArea(i) {
    host.querySelectorAll('[data-zt-area]').forEach(b => b.classList.toggle('on', +b.dataset.ztArea === i));
    const g = geoOf[i];
    if (g && map) {
      if (g.geojson && g.geojson.type !== 'Point') map.fitBounds(L.geoJSON(g.geojson).getBounds().pad(0.3), { maxZoom: 17 });
      else map.setView([g.lat, g.lng], 16);
    }
    host.querySelector(`[data-zt-area="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  host.addEventListener('click', e => { const a = e.target.closest('[data-zt-area]'); if (a) focusArea(+a.dataset.ztArea); });
  host.addEventListener('click', e => { const m = e.target.closest('[data-zt-mode]'); if (!m) return; mode = m.dataset.ztMode; host.querySelectorAll('[data-zt-mode]').forEach(b => b.classList.toggle('on', b === m)); drawMap(); });
  return {
    async show(data) { lastData = data; drawLists(); await ensure(); map.invalidateSize(); await drawMap(); },
    resize() { if (map) map.invalidateSize(); },
  };
}
