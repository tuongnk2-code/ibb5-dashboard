// AI Zalo Maps – Thống kê theo nhân sự (lọc ngày / nhiều ngày / tháng, xuất Excel) và Bản đồ nhiệt khu vực đã quét.
// Bản đồ dùng Leaflet + OpenStreetMap: miễn phí, không cần khóa Google Maps. Chỉ tải thư viện khi mở tab bản đồ.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('vi-VN');
const vnToday = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const addDays = (ymd, k) => new Date(Date.parse(ymd + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
const dmy = ymd => ymd.split('-').reverse().join('/');
const when = t => new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990', '#dcbeff', '#9a6324', '#800000', '#aaffc3', '#808000', '#000075', '#ffd8b1', '#a9a9a9'];

// Bộ lọc thời gian dùng chung cho 2 tab
export function rangeBar(state, people) {
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(Date.parse(vnToday().slice(0, 7) + '-01T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  return `<div class="zm-range">
    <button type="button" data-zr="today">Hôm nay</button><button type="button" data-zr="7">7 ngày</button><button type="button" data-zr="month">Tháng này</button>
    <select data-zr-month aria-label="Chọn tháng"><option value="">Tháng…</option>${months.map(m => `<option value="${m}"${state.from === m + '-01' && state.to.slice(0, 7) === m ? ' selected' : ''}>${m.slice(5)}/${m.slice(0, 4)}</option>`).join('')}</select>
    <label>Từ <input type="date" data-zr-from value="${state.from}" max="${vnToday()}"></label><label>đến <input type="date" data-zr-to value="${state.to}" max="${vnToday()}"></label>
    ${people?.length ? `<select data-zr-who aria-label="Nhân sự"><option value="">Cả phòng</option>${people.map(p => `<option value="${esc(p.id)}"${p.id === state.who ? ' selected' : ''}>${esc(p.acc)}</option>`).join('')}</select>` : ''}
    <span class="zm-range-sp"></span><span class="zm-range-x" data-zr-extra></span></div>`;
}
export function applyRange(state, el) {
  const t = vnToday();
  if (el.dataset.zr === 'today') { state.from = state.to = t; return true; }
  if (el.dataset.zr === '7') { state.from = addDays(t, -6); state.to = t; return true; }
  if (el.dataset.zr === 'month') { state.from = t.slice(0, 8) + '01'; state.to = t; return true; }
  if (el.matches('[data-zr-month]') && el.value) { const m = el.value; state.from = m + '-01'; const end = addDays(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 10), -1); state.to = end > t ? t : end; return true; }
  if (el.matches('[data-zr-from]') && el.value) { state.from = el.value; if (state.to < state.from) state.to = state.from; return true; }
  if (el.matches('[data-zr-to]') && el.value) { state.to = el.value; if (state.from > state.to) state.from = state.to; return true; }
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
export function statsTable(data) {
  const rows = [...(data.rows || [])].sort((a, b) => b.sent - a.sent || b.places - a.places || a.acc.localeCompare(b.acc));
  if (!rows.length) return '<p class="zm-empty">Không có dữ liệu.</p>';
  const tot = totalsOf(rows), maxRate = Math.max(1, ...rows.map(r => r.rate));
  const cell = (r, k) => k === 'acc' ? `<th title="${esc(r.name || '')}">${esc(r.acc || r.name)}</th>`
    : k === 'rate' ? `<td><span class="zm-bar" style="--w:${Math.round(r.rate / maxRate * 100)}%">${r.rate.toLocaleString('vi-VN')}</span></td>`
    : `<td class="${(k === 'late' && r[k]) ? 'bad' : (k === 'won' && r[k]) ? 'good' : !r[k] ? 'zero' : ''}">${n(r[k])}</td>`;
  return `<div class="zm-table-wrap"><table class="zm-stats"><thead><tr>${COLS.map(([, l]) => `<th>${l}</th>`).join('')}<th>Nhận xét</th></tr></thead>
    <tbody>${rows.map(r => `<tr>${COLS.map(([k]) => cell(r, k)).join('')}<td class="note">${esc(noteOf(r))}</td></tr>`).join('')}</tbody>
    ${rows.length > 1 ? `<tfoot><tr>${COLS.map(([k]) => cell(tot, k)).join('')}<td></td></tr></tfoot>` : ''}</table></div>
    <p class="zm-hint">Phản hồi tính theo ngày khách trả lời lần đầu · Chiến dịch, số gửi tính theo ngày bắt đầu chiến dịch · Quá 15p = lần hệ thống báo Trưởng phòng · Đồng ý TV+ = đồng ý tư vấn, đã giao NV hoặc ký HĐ.</p>`;
}
export async function exportStatsXlsx(data) {
  const XLSX = await import('xlsx');
  const rows = [...(data.rows || [])].sort((a, b) => a.acc.localeCompare(b.acc));
  const head = ['Mã acc', 'Họ tên', ...COLS.slice(1).map(c => c[1].replace(/^· /, 'Chiến dịch ')), 'Nhận xét'];
  const line = r => [r.acc, r.name || '', ...COLS.slice(1).map(([k]) => Number(r[k]) || 0), r.acc === 'TỔNG' ? '' : noteOf(r)];
  const aoa = [[`THỐNG KÊ AI ZALO MAPS · ${dmy(data.range.from)}${data.range.to !== data.range.from ? ' – ' + dmy(data.range.to) : ''}`], [], head, ...rows.map(line)];
  if (rows.length > 1) aoa.push(line(totalsOf(rows)));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = head.map((h, i) => ({ wch: i === 1 ? 24 : i === head.length - 1 ? 34 : Math.max(9, h.length + 2) }));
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
export function createScanMap(host) {
  let map = null, layers = null, L = null, lastData = null, mode = 'heat';
  host.innerHTML = `<div class="zm-map-wrap"><div class="zm-map" data-zm-map></div><aside class="zm-map-side"><div class="zm-map-mode">
    <button type="button" data-zm-mode="heat" class="on">🔥 Nhiệt</button><button type="button" data-zm-mode="dot">● Theo nhân sự</button></div>
    <div class="zm-map-legend" data-zm-legend></div><ol class="zm-map-list" data-zm-list></ol></aside></div>`;
  const $ = s => host.querySelector(s);
  async function ensure() {
    if (map) return;
    L = await loadLeaflet();
    map = L.map($('[data-zm-map]'), { preferCanvas: true, zoomControl: true }).setView([16.06, 108.21], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    layers = L.layerGroup().addTo(map);
  }
  function draw() {
    if (!map || !lastData) return;
    layers.clearLayers();
    const scans = lastData.scans || [];
    const people = lastData.people?.length ? lastData.people : [...new Map(scans.map(s => [s.profile_id, { id: s.profile_id, acc: s.acc }])).values()];
    const all = scans.flatMap(s => s.points || []);
    if (mode === 'heat') {
      if (all.length) L.heatLayer(all, { radius: 16, blur: 18, maxZoom: 16, minOpacity: 0.35 }).addTo(layers);
    } else {
      const r = L.canvas({ padding: 0.3 });
      for (const s of scans) for (const p of s.points || []) L.circleMarker(p, { renderer: r, radius: 3.5, weight: 0, fillOpacity: 0.75, fillColor: colorOf(people, s.profile_id) }).bindTooltip(`${esc(s.acc)} · ${esc(s.keywords)}`).addTo(layers);
    }
    // khung mỗi phiên quét: bấm để phóng tới
    const byPerson = {};
    for (const s of scans) { byPerson[s.profile_id] = byPerson[s.profile_id] || { acc: s.acc, scans: 0, places: 0 }; byPerson[s.profile_id].scans++; byPerson[s.profile_id].places += s.places || 0; }
    $('[data-zm-legend]').innerHTML = Object.entries(byPerson).sort((a, b) => b[1].places - a[1].places)
      .map(([id, v]) => `<span><i style="background:${colorOf(people, id)}"></i>${esc(v.acc)} <small>${n(v.scans)} phiên · ${n(v.places)} điểm</small></span>`).join('') || '<small>Chưa có phiên quét nào trong kỳ.</small>';
    $('[data-zm-list]').innerHTML = scans.map((s, i) => `<li><button type="button" data-zm-scan="${i}"><b style="color:${colorOf(people, s.profile_id)}">${esc(s.acc)}</b> · ${when(s.finished_at)}<br>
      <span>${esc(s.keywords)}</span><small>${esc(s.area)}</small><em>${n(s.places)} điểm · ${n(s.phones)} có SĐT${(s.points || []).length ? '' : ' · không có toạ độ'}</em></button></li>`).join('');
    if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 15 });
  }
  host.addEventListener('click', e => {
    const m = e.target.closest('[data-zm-mode]');
    if (m) { mode = m.dataset.zmMode; host.querySelectorAll('[data-zm-mode]').forEach(b => b.classList.toggle('on', b === m)); draw(); return; }
    const s = e.target.closest('[data-zm-scan]');
    if (s && map) { const pts = lastData.scans[+s.dataset.zmScan]?.points || []; if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 17 }); }
  });
  return {
    async show(data) { lastData = data; await ensure(); map.invalidateSize(); draw(); },
    resize() { if (map) map.invalidateSize(); },
  };
}
