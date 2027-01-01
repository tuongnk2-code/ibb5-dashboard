// AI Zalo Maps – văn phòng ảo dạng 3D (phối cảnh isometric), vẽ bằng SVG thuần: không thư viện, không gọi AI.
// Mỗi nhân sự là 1 bàn có robot + màn hình; màu và hiệu ứng theo trạng thái thật của máy GM Scanner.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = 30;                                   // điểm ảnh cho 1 đơn vị sàn
const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
const P = (x, y, z = 0) => [(x - y) * C30 * S, (x + y) * S30 * S - z * S];
const pts = list => list.map(p => P(...p).map(v => v.toFixed(1)).join(',')).join(' ');
const poly = (list, fill, extra = '') => `<polygon points="${pts(list)}" fill="${fill}" ${extra}/>`;

// Màu bàn / màn hình theo trạng thái (cls từ deskState)
const SCREEN = { scan: '#34d399', idle: '#5fb4ff', warn: '#ff6b6b', off: '#3a4a63', none: '#2c3a50' };
const DESK = ['#c98b5a', '#b9774a'];            // mặt bàn gỗ / cạnh
const LEGS = '#7a5236';
const ROBOT = { scan: ['#7ee2a8', '#2fb57a'], idle: ['#8ec5ff', '#3d86e0'], warn: ['#ffb4a2', '#e25b5b'], off: ['#8a97ab', '#5d6a7f'], none: ['#6f7b8f', '#4e596b'] };

// Hộp chữ nhật trên sàn: (x,y) góc sau-trái, w theo trục x, d theo trục y, cao h, đặt ở độ cao z
function box(x, y, z, w, d, h, top, left, right) {
  return poly([[x, y + d, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x, y + d, z]], left)      // mặt trước-trái
    + poly([[x + w, y, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x + w, y, z]], right)          // mặt trước-phải
    + poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top);           // mặt trên
}

function robot(x, y, cls, big) {
  const [sx, sy] = P(x, y, 0);
  const [c1, c2] = ROBOT[cls] || ROBOT.idle, k = big ? 1.25 : 1;
  const eyes = cls === 'off' || cls === 'none'
    ? `<rect x="${-7 * k}" y="${-35 * k}" width="${5 * k}" height="${1.6 * k}" fill="#dbe6f5"/><rect x="${2 * k}" y="${-35 * k}" width="${5 * k}" height="${1.6 * k}" fill="#dbe6f5"/>`
    : `<rect class="eye" x="${-7 * k}" y="${-38 * k}" width="${4.5 * k}" height="${6 * k}" rx="${2 * k}" fill="#f2fbff"/><rect class="eye" x="${2.5 * k}" y="${-38 * k}" width="${4.5 * k}" height="${6 * k}" rx="${2 * k}" fill="#f2fbff"/>`;
  return `<g class="zm3-bot ${cls}" transform="translate(${sx.toFixed(1)},${sy.toFixed(1)})"><g class="b">
    <ellipse cx="0" cy="0" rx="${12 * k}" ry="${5 * k}" fill="#0006"/>
    <rect x="${-9 * k}" y="${-22 * k}" width="${18 * k}" height="${20 * k}" rx="${5 * k}" fill="${c2}"/>
    <rect x="${-13 * k}" y="${-46 * k}" width="${26 * k}" height="${20 * k}" rx="${7 * k}" fill="${c1}" stroke="${c2}" stroke-width="1.5"/>
    ${eyes}
    <line x1="0" y1="${-46 * k}" x2="0" y2="${-53 * k}" stroke="${c1}" stroke-width="2"/><circle class="ant" cx="0" cy="${-55 * k}" r="${3 * k}" fill="${cls === 'warn' ? '#ff6b6b' : cls === 'scan' || cls === 'idle' ? '#34d399' : '#ffd166'}"/>
  </g></g>`;
}

function desk(d, x, y, st, big, lit) {
  const dark = st.cls === 'off' || st.cls === 'none', look = lit && dark ? 'idle' : st.cls;
  const w = big ? 2.6 : 2.1, dp = big ? 1.3 : 1.1, h = 0.72;
  const sc = SCREEN[st.cls] || SCREEN.idle;
  let g = '';
  if (d.late) g += `<ellipse class="zm3-alarm" cx="${P(x + w / 2, y + dp / 2)[0]}" cy="${P(x + w / 2, y + dp / 2)[1]}" rx="${S * 2.1}" ry="${S * 1.05}" fill="none" stroke="#ff6b6b" stroke-width="3"/>`;
  if (big) g += `<ellipse cx="${P(x + w / 2, y + dp / 2)[0]}" cy="${P(x + w / 2, y + dp / 2)[1]}" rx="${S * 2.6}" ry="${S * 1.3}" fill="#34d39914" stroke="#34d399" stroke-width="2.5" class="zm3-ring"/>`;
  if (lit) g += `<ellipse class="zm3-light" cx="${P(x + w / 2, y - 0.55)[0]}" cy="${P(x + w / 2, y - 0.55)[1]}" rx="${S * 0.95}" ry="${S * 0.5}" fill="${lit.color}" opacity=".45"/>`;
  g += robot(x + w / 2, y - 0.55, look, big);                        // robot ngồi sau bàn
  // chân bàn + mặt bàn
  for (const [lx, ly] of [[x + 0.08, y + dp - 0.12], [x + w - 0.16, y + dp - 0.12], [x + w - 0.16, y + 0.05]]) g += box(lx, ly, 0, 0.08, 0.08, h - 0.08, LEGS, LEGS, '#5e3e28');
  g += box(x, y, h - 0.08, w, dp, 0.1, DESK[0], DESK[1], '#a8683d');
  // màn hình (nhìn từ phía sau – thấy mặt sáng hắt lên)
  const mx = x + w * 0.3, my = y + 0.25, mz = h + 0.02;
  g += box(mx + 0.32, my + 0.1, mz, 0.12, 0.12, 0.25, '#2b3445', '#222b3a', '#1b2230');
  g += `<polygon class="zm3-screen ${st.cls}" points="${pts([[mx, my, mz + 0.25], [mx + 0.95, my, mz + 0.25], [mx + 0.95, my, mz + 0.85], [mx, my, mz + 0.85]])}" fill="${sc}" stroke="#141b27" stroke-width="2"/>`;
  // bàn phím + giấy tờ
  g += box(x + 0.25, y + 0.62, h + 0.02, 0.7, 0.25, 0.03, '#d6dde8', '#9aa6b8', '#b7c1cf');
  if (d.today?.campaigns) g += box(x + w - 0.7, y + 0.4, h + 0.02, 0.45, 0.35, 0.06 + Math.min(0.25, d.today.campaigns * 0.04), '#fdf6e3', '#e6dcc0', '#d8cda9');
  // nhãn tên + trạng thái
  const [lx, ly] = P(x + w / 2, y - 0.55, 2.35 * (big ? 1.2 : 1));
  const name = d.acc || d.name, label = esc(name), dot = { scan: '#34d399', idle: '#5fb4ff', warn: '#ff6b6b', off: '#8a97ab', none: '#6f7b8f' }[st.cls];
  const tw = Math.max(70, label.length * 6.6 + 22);
  let lab = `<g class="zm3-tag" transform="translate(${lx.toFixed(1)},${ly.toFixed(1)})"><rect x="${-tw / 2}" y="-11" width="${tw}" height="18" rx="9" fill="#0d1b2ecc" stroke="${dot}66"/>
    <circle cx="${-tw / 2 + 10}" cy="-2" r="3.5" fill="${dot}"/><text x="${-tw / 2 + 18}" y="2" font-size="11" font-weight="700" fill="#eaf2ff">${label}</text></g>`;
  const badge = d.late ? ['#ff6b6b', '#fff', `🚨 ${d.late} quá 15p`] : d.waiting ? ['#ffd166', '#1b1b1b', `⏳ ${d.waiting} chờ`] : null;
  if (badge) { const bw = badge[2].length * 6.2 + 14; lab += `<g transform="translate(${lx.toFixed(1)},${(ly - 19).toFixed(1)})"><g class="zm3-badge"><rect x="${-bw / 2}" y="-10" width="${bw}" height="16" rx="8" fill="${badge[0]}"/><text x="0" y="2" text-anchor="middle" font-size="10" font-weight="700" fill="${badge[1]}">${badge[2]}</text></g></g>`; }
  const tip = `<title>${esc(d.name)} (${esc(name)}) – ${esc(st.label)}</title>`;
  return { body: `<g class="zm3-desk ${st.cls}" data-zm-desk="${esc(d.id)}" tabindex="0" role="button" aria-label="${esc(name)}: ${esc(st.label)}">${tip}${g}</g>`,
    label: `<g class="zm3-desk zm3-lab ${st.cls}" data-zm-desk="${esc(d.id)}">${tip}${lab}</g>` };
}

// ---- 5 trung tâm: 2 nguồn dữ liệu · 2 công cụ gửi · 1 xử lý phản hồi ----
export const HUBS = {
  maps:     { icon: '🗺️', name: 'Google Maps', sub: 'đang quét', color: '#34d399' },
  import:   { icon: '📥', name: 'Nạp data', sub: 'đang chạy', color: '#60a5fa' },
  chotcare: { icon: '💬', name: 'Chốt Care', sub: 'đang gửi', color: '#fb923c' },
  topzalo:  { icon: '📨', name: 'Top Zalo', sub: 'đang gửi', color: '#22d3ee' },
  reply:    { icon: '🖥', name: 'Saver Dashboard', sub: 'khách chờ', color: '#f472b6' },
};
// 🛡 FTQ AI: trạm giữa phòng, đứng giữa nguồn data và công cụ gửi
export const GATE = { icon: '🛡️', name: 'FTQ AI', color: '#38bdf8' };
const GATE_PASS = '#22c55e', GATE_BACK = '#ff6b6b', GATE_LIVE = 5 * 60e3;   // anh Tường chốt 24/12/2026: đường nối chỉ hiện khi FTQ AI đang làm việc với quy trình đó → giữ 5 phút sau mỗi lượt soát rồi tắt
const gateLive = (r, now) => now - Date.parse(r.created_at) < GATE_LIVE;
// Chiến dịch nhân sự chạy tay trên Chốt Care / Top Zalo: tin đã đi rồi bot mới đối chiếu được số chặn
function manualView(r, live, rest) {
  const ok = r.result === 'pass', tool = r.tool === 'top_zalo' ? 'Top Zalo' : 'Chốt Care';
  const steps = [
    { l: 'Chạy tay ' + tool, s: 'ok', v: nf(r.total) + ' số' },
    { l: 'Soát trước khi gửi', s: '', v: 'không qua bot' },
    { l: 'Đối chiếu số chặn', s: ok ? 'ok' : 'bad', v: (ok ? 'không có' : 'phát hiện ' + nf(r.blocked) + ' số') },
    { l: ok ? 'Đạt (sau gửi)' : 'Cảnh báo', s: ok ? 'ok' : 'bad', v: ok ? nf(r.passed) + ' số' : 'đã báo TP' },
  ];
  const extra = ok ? `✓ Chạy tay ${tool} · soát sau gửi ${nf(r.total)} số, không có số chặn` : `⛔ ${nf(r.blocked)} số chặn trong chiến dịch chạy tay`;
  return { live, color: !live ? GATE.color : ok ? GATE_PASS : GATE_BACK, extra: live ? extra : rest, steps, last: r };
}
const nf = v => Number(v || 0).toLocaleString('vi-VN');
// Quy trình ngoài gửi tin: tra Maps cho DN mới, phân việc, Radar, khách từ link đối tác
export const FLOW_LABEL = { lookup: 'Tra Google Maps', assign: 'Phân nhân sự', radar: 'Radar nhà mới', lead: 'Khách từ đối tác' };
function flowView(r, live, rest) {
  const ok = r.result === 'pass', redo = r.result === 'redo', unit = { lookup: ' DN', assign: ' mục', radar: ' nguồn', lead: ' khách' }[r.stage], held = r.stage === 'radar' ? 0 : r.others;
  const steps = [
    { l: FLOW_LABEL[r.stage], s: 'ok', v: nf(r.total) + unit },
    { l: 'Đủ dữ liệu', s: r.blocked ? 'bad' : 'ok', v: r.blocked ? 'thiếu ' + nf(r.blocked) : 'đủ' },
    r.stage === 'radar' ? { l: 'Tin đọc được', s: 'ok', v: nf(r.others) + ' tin' } : { l: 'Đối chiếu số chặn', s: held ? 'bad' : 'ok', v: held ? 'giữ ' + nf(held) + ' số' : r.block_total ? 'không có' : 'không có số cần soát' },
    { l: ok ? 'Đạt, đi tiếp' : redo ? 'Tự làm lại' : r.result === 'alert' ? 'Cảnh báo' : 'Chưa đạt', s: ok ? 'ok' : 'bad', v: ok ? nf(r.passed) + unit : redo ? `lần ${r.over}/2` : 'xem nhật ký' },
  ];
  const extra = (ok ? '✓ ' : redo ? '↻ ' : '✕ ') + FLOW_LABEL[r.stage] + ' · ' + (ok ? `đạt ${nf(r.passed)}/${nf(r.total)}${unit}` : redo ? `thiếu ${nf(r.blocked)}, đang tự làm lại` : r.blocked ? `thiếu ${nf(r.blocked)}${unit}` : 'cần xem lại');
  return { live, color: !live ? GATE.color : ok ? GATE_PASS : GATE_BACK, extra: live ? extra : rest, steps, last: r };
}
// Chặng nào của kênh tự động đang có FTQ AI làm việc: 'run' = đang chạy · 'pass' / 'bad' = vừa soát xong (5 phút) · '' = không có gì, không vẽ đường
export function flowState(gate, chan, stage, now = Date.now()) {
  const r = (gate?.recent || []).find(x => stage === 'auto' ? x.stage === 'scan' && x.auto : x.stage === stage);
  if (r && gateLive(r, now)) return ['redo', 'return'].includes(r.result) ? 'bad' : 'pass';
  const day = new Date(now + 7 * 3600e3).toISOString().slice(0, 10), slot = chan?.daily?.date === day ? Object.values(chan.daily.slots || {}).find(x => !x.looked) : null;
  if (!slot) return '';
  if (stage === 'auto') return slot.queue?.length || !slot.crawled || !slot.detail ? 'run' : '';                       // đang đọc cổng nguồn / ngành chính
  if (stage === 'lookup') return (slot.lookup?.queued || slot.lookup?.wait === 'busy') && now - Date.parse(slot.lookup.at) < 20 * 60e3 ? 'run' : '';   // máy đang tra Maps (đợi máy, Google hỏi xác minh thì không vẽ)
  return '';
}
// Lượt soát ngay sau khi quét data: đủ chưa, đúng địa bàn không
function scanView(r, live, rest) {
  const u = r.auto ? 'tỉnh' : 'lượt tìm', area = /sai địa bàn/.test(r.reason || ''), ok = r.result === 'pass', redo = r.result === 'redo';
  const steps = [
    { l: 'Quét data', s: 'ok', v: nf(r.total) + ' ' + u },
    { l: 'Quét đủ', s: r.blocked ? 'bad' : 'ok', v: r.blocked ? 'thiếu ' + nf(r.blocked) : 'đủ ' + nf(r.passed) },
    { l: 'Đúng địa bàn', s: area ? 'bad' : 'ok', v: area ? 'sai' : r.others ? (r.auto ? 'chuyển đúng tỉnh ' : 'loại ') + nf(r.others) : 'đúng' },
    { l: ok ? 'Đạt, đi tiếp' : redo ? 'Tự quét lại' : r.result === 'alert' ? 'Nhắc nhân sự' : 'Giữ lại', s: ok ? 'ok' : 'bad', v: redo ? `lần ${r.over}/2` : ok ? (r.over ? `sau ${r.over} lần quét lại` : 'đạt ngay') : 'đã báo' },
  ];
  const extra = ok ? `✓ Data quét đạt · đủ ${nf(r.passed)}/${nf(r.total)} ${u}` : redo ? `↻ Thiếu ${nf(r.blocked)}/${nf(r.total)} ${u} · đang quét lại lần ${r.over}/2` : `✕ Data quét chưa đạt · ${area ? 'sai địa bàn' : `thiếu ${nf(r.blocked)}/${nf(r.total)} ${u}`}`;
  return { live, color: !live ? GATE.color : ok ? GATE_PASS : GATE_BACK, extra: live ? extra : rest, steps, last: r };
}
// Chốt 4 – trong và sau khi gửi: others = hạng mục đang lệch (1 đồng bộ · 2 khớp danh sách · 3 phản hồi 5/10/15 phút)
function afterView(r, live, rest) {
  const ok = r.result === 'pass', k = ok ? 0 : r.others, redo = r.result === 'redo', st = (i, good) => ({ s: k === i ? 'bad' : 'ok', v: k === i ? (redo ? 'đang xử lý' : 'lệch') : good });
  const steps = [
    { l: 'Đồng bộ dashboard', ...st(1, 'đủ') },
    { l: 'Khớp danh sách', ...st(2, nf(r.total) + ' số') },
    { l: 'Nhắc 5/10/15 phút', ...st(3, 'đúng mốc') },
    { l: ok ? 'Đạt' : redo ? 'Tự xử lý' : r.result === 'alert' ? 'Nhắc nhân sự' : 'Chưa đạt', s: ok ? 'ok' : 'bad', v: ok ? (r.over ? `sau ${r.over} lần tự xử lý` : 'đạt ngay') : redo ? `lần ${r.over}/2` : r.result === 'alert' ? 'cập nhật máy' : 'đã báo TP' },
  ];
  const extra = ok ? '✓ Sau gửi: đồng bộ đủ, khớp danh sách' : (redo ? '↻ ' : '✕ ') + ['', 'Chưa đồng bộ', 'Lệch danh sách', 'Trễ nhắc phản hồi'][k] + (redo ? ` · đang tự xử lý lần ${r.over}/2` : r.result === 'alert' ? ' · chờ cập nhật máy' : ' · đã báo TP');
  return { live, color: !live ? GATE.color : ok ? GATE_PASS : GATE_BACK, extra: live ? extra : rest, steps, last: r };
}
// gate = officeData.gate → trạng thái trạm + 4 bước của lượt soát gần nhất (dữ liệu thật)
export function gateView(gate, now = Date.now()) {
  const g = gate || {}, r = (g.recent || [])[0], live = !!r && gateLive(r, now);
  if (r?.stage === 'manual') return manualView(r, live, `${nf(g.count)} số chặn · hôm nay soát ${nf(g.checks)} lượt, loại ${nf(g.removed)} số`);
  if (FLOW_LABEL[r?.stage]) return flowView(r, live, `${nf(g.count)} số chặn · hôm nay soát ${nf(g.checks)} lượt, loại ${nf(g.removed)} số`);
  if (r?.stage === 'scan') return scanView(r, live, `${nf(g.count)} số chặn · hôm nay soát ${nf(g.checks)} lượt, loại ${nf(g.removed)} số`);
  if (r?.stage === 'after') return afterView(r, live, `${nf(g.count)} số chặn · hôm nay soát ${nf(g.checks)} lượt, loại ${nf(g.removed)} số`);
  const noList = r?.result === 'return' && !r.block_total;
  const steps = r ? [
    { l: r.source === 'import' ? 'Nạp data' : 'Quét data', s: 'ok', v: nf(r.total) + ' số' },
    { l: 'Đối chiếu số chặn', s: noList ? 'bad' : r.result === 'alert' ? 'bad' : 'ok', v: noList ? 'không đọc được' : (r.result === 'alert' ? 'phát hiện ' : 'loại ') + nf(r.blocked) },
    { l: 'Lọc trùng', s: noList ? '' : 'ok', v: noList ? '–' : 'loại ' + nf(r.others) },
    { l: r.result === 'pass' ? 'Đạt, đi tiếp' : r.result === 'alert' ? 'Cảnh báo' : 'Trả về', s: r.result === 'pass' ? 'ok' : 'bad', v: r.result === 'pass' ? nf(r.passed) + ' số' : 'không gửi' },
  ] : [];
  if (r?.result === 'alert') steps[3].v = 'đã báo TP';
  const color = !live ? GATE.color : r.result === 'pass' ? GATE_PASS : GATE_BACK;
  const extra = !live ? `${nf(g.count)} số chặn · hôm nay soát ${nf(g.checks)} lượt, loại ${nf(g.removed)} số`
    : r.result === 'pass' ? `✓ Đạt · loại ${nf(r.blocked)} số chặn · ${nf(r.passed)} số đi tiếp`
    : r.result === 'alert' ? `⛔ ${nf(r.blocked)} số chặn trong chiến dịch tự chạy` : noList ? '✕ Trả về · không đọc được trang tính số chặn' : '✕ Trả về · không còn số hợp lệ';
  return { live, color, extra, steps, last: r || null };
}
// Đường đi của các lượt soát trong 5 phút qua: nguồn → bot → công cụ gửi (đạt) hoặc bot → nguồn (trả về, đỏ)
export function gateLinks(gate, now = Date.now()) {
  const out = new Map();
  for (const r of gate?.recent || []) {
    if (!gateLive(r, now) || r.auto || FLOW_LABEL[r.stage]) continue;      // dây chuyền kênh tự động có đường riêng qua bot
    const src = r.source === 'import' ? 'import' : 'maps', tool = r.tool === 'top_zalo' ? 'topzalo' : 'chotcare', put = (from, to, color, late) => out.set(from + to, out.get(from + to) || { from, to, color, late });
    if (r.stage === 'after' || r.stage === 'manual') { put(tool, 'gate', GATE.color, false); if (r.result === 'pass') put('gate', 'reply', GATE_PASS, false); else put('gate', tool, GATE_BACK, true); continue; }   // công cụ gửi → bot → Dashboard
    put(src, 'gate', GATE.color, false);
    if (r.stage === 'scan') { if (['redo', 'return'].includes(r.result)) put('gate', src, GATE_BACK, true); continue; }   // data chưa đạt: trả về trạm quét
    if (r.result === 'pass') { if (r.stage !== 'plan') put('gate', tool, GATE_PASS, false); } else put('gate', src, GATE_BACK, true);
  }
  return [...out.values()];
}
// Nhân sự vừa chạy tay (5 phút qua) → công cụ gửi: tin đi thẳng, không qua bot trước
export function manualRuns(gate, now = Date.now()) {
  const out = new Map();
  for (const r of gate?.recent || []) if (r.stage === 'manual' && r.profile_id && gateLive(r, now)) { const hub = r.tool === 'top_zalo' ? 'topzalo' : 'chotcare'; out.set(r.profile_id + hub, { id: r.profile_id, hub }); }
  return [...out.values()];
}
export const ASSIGN_COLOR = '#fbbf24';   // đường Trưởng phòng / Trưởng bầy giao việc → nhân sự
// Liên kết đang diễn ra của 1 nhân sự (dữ liệu thật, không suy đoán):
// quét Maps lúc này · chiến dịch nạp data đang gửi · đang gửi qua Chốt Care / Top Zalo · có khách trả lời đang chờ
export function linksOf(d) {
  const out = [], f = d.flow, dev = d.device;
  // Trưởng phòng / Trưởng bầy giao việc chưa xong → đường tới từng nhân sự được giao
  for (const a of d.assigns || []) out.push({ hub: 'assign', to: a.id, n: a.n, late: !!a.late });
  // Trưởng phòng: chỉ nối khi tương tác với nhân sự (giao việc chưa xong); phản hồi khách vẫn đi công cụ → Dashboard
  if (d.role === 'manager') {
    if (d.waiting || d.late) out.push({ hub: 'reply', from: (f?.tool || dev?.tool) === 'top_zalo' ? 'topzalo' : 'chotcare', late: !!d.late, n: (d.waiting || 0) + (d.late || 0) });
    return out;
  }
  if (dev?.online && dev.status?.status === 'running') out.push({ hub: 'maps' });
  const sending = !!f && f.active !== false && (f.live === true || (f.sent == null ? f.phones > 0 : f.sent < f.phones));   // live = tự chạy trên Top Zalo, còn khách mới đồng bộ về
  if (sending && f.source === 'import') out.push({ hub: 'import' });
  if (sending) out.push({ hub: (f.tool || dev?.tool) === 'top_zalo' ? 'topzalo' : 'chotcare', ...(f.gated ? { via: 'gate' } : {}) });   // đã qua FTQ AI: đường gửi đi vòng qua bot
  // khách trả lời: từ công cụ gửi (Chốt Care / Top Zalo) về Dashboard – nơi ghi nhận & nhắc xử lý
  if (d.waiting || d.late) out.push({ hub: 'reply', from: (f?.tool || dev?.tool) === 'top_zalo' ? 'topzalo' : 'chotcare', late: !!d.late, n: (d.waiting || 0) + (d.late || 0) });
  return out;
}
// Số người đang chạy ở từng trạm lúc này
export function busyOf(desks) { const m = {}; for (const d of desks) for (const l of linksOf(d)) if (l.hub !== 'assign') m[l.hub] = (m[l.hub] || 0) + 1; return m; }
// Đèn ở nhân vật: sáng khi nhân sự đang hoạt động hoặc đang được giao việc / nhận data hôm nay (dữ liệu thật). Không có gì → null (xám).
// task = việc TP / TB giao chưa xong · data = số khách/doanh nghiệp được phân hôm nay. Màu: theo máy đang nối → việc TP → data → hoạt động hôm nay.
export function workLight(d, { task = 0, data = 0, by = 'TP' } = {}) {
  const t = d.today || {}, why = [], online = !!d.device?.online || !!d.watch?.online;
  if (online) why.push('máy đang kết nối');
  if (task) why.push(task + ` việc ${by} giao`);
  if (data) why.push(data + ' data được phân hôm nay');
  if (t.campaigns) why.push(t.campaigns + ' chiến dịch hôm nay');
  if (d.waiting || d.late) why.push((d.waiting || 0) + (d.late || 0) + ' khách chờ phản hồi');
  if (!why.length) return null;
  return { color: online ? '#5fb4ff' : task ? ASSIGN_COLOR : data ? '#a78bfa' : '#34d399', why };
}
// Việc TP / TB giao + data được phân, gom theo từng nhân sự. by = ai giao: TP, TB hoặc cả hai
export function workOf(desks, chan) {
  const m = new Map(), at = id => m.get(id) || m.set(id, { task: 0, data: 0 }).get(id);
  for (const b of desks) for (const a of b.assigns || []) {
    const w = at(a.id), who = b.role === 'manager' ? 'TP' : 'TB';
    w.task += a.n; w.late ||= !!a.late; w.by = !w.by || w.by === who ? who : 'TP + TB';
  }
  for (const a of chan?.assignedTo || []) at(a.id).data += a.n;
  return m;
}
const R3 = 1.15;                                         // bán kính bệ trung tâm
function hub(key, x, y, n, extra, lit = n > 0, h = HUBS[key]) {
  const [cx, cy] = P(x, y, 0), [tx, ty] = P(x, y, 0.38), rx = 1.2247 * R3 * S, ry = 0.7071 * R3 * S;
  const on = lit, col = key === 'reply' || on ? h.color : '#56637a';
  const [ix, iy] = P(x, y, 1.9), bw = Math.max(128, String(extra || "").length * 5.6 + 18);
  return `<g class="zm3-hub${on ? ' on' : ''}">
    <ellipse cx="${cx}" cy="${cy}" rx="${rx * 1.55}" ry="${ry * 1.55}" fill="${col}" opacity="${on ? 0.22 : 0.08}" filter="url(#zm3-blur)"/>
    <path d="M${cx - rx},${cy} L${tx - rx},${ty} A${rx},${ry} 0 0 0 ${tx + rx},${ty} L${cx + rx},${cy} A${rx},${ry} 0 0 1 ${cx - rx},${cy}Z" fill="#1a2536"/>
    <ellipse cx="${tx}" cy="${ty}" rx="${rx}" ry="${ry}" fill="#223149" stroke="${col}" stroke-width="2.5"/>
    <ellipse class="zm3-ring" cx="${tx}" cy="${ty}" rx="${rx * 0.78}" ry="${ry * 0.78}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="10 8"/>
    <ellipse cx="${tx}" cy="${ty}" rx="${rx * 0.45}" ry="${ry * 0.45}" fill="${col}" opacity="${on ? 0.55 : 0.2}"/>
    <path d="M${tx - rx * 0.45},${ty} L${ix - 20},${iy} L${ix + 20},${iy} L${tx + rx * 0.45},${ty}Z" fill="url(#zm3-beam)" style="color:${col}" opacity="${on ? 0.55 : 0.18}"/>
    <g class="zm3-holo"><circle cx="${ix}" cy="${iy}" r="21" fill="#0d1b2ee6" stroke="${col}" stroke-width="2.5"/><text x="${ix}" y="${iy + 7}" text-anchor="middle" font-size="20">${h.icon}</text></g>
    <g transform="translate(${cx},${cy + ry * 1.55 + 14})"><rect x="${-bw / 2}" y="-12" width="${bw}" height="${extra ? 34 : 22}" rx="11" fill="#0d1b2ef0" stroke="${col}"/>
      <text x="0" y="3" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff">${h.name}</text>
      ${extra ? `<text x="0" y="17" text-anchor="middle" font-size="10" font-weight="700" fill="${col}">${esc(extra)}</text>` : ''}</g>
  </g>`;
}
// đường cong nối 2 điểm, có hạt sáng chạy theo hướng dữ liệu đi
function link(id, a, b, col, late) {
  const mx = (a[0] + b[0]) / 2, my = Math.min(a[1], b[1]) - 40 - Math.abs(a[0] - b[0]) * 0.12;
  const d = `M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`;
  const c = late ? '#ff6b6b' : col;
  return `<g class="zm3-link${late ? ' late' : ''}"><path d="${d}" fill="none" stroke="${c}" stroke-width="7" opacity=".16"/>
    <path id="${id}" d="${d}" fill="none" stroke="${c}" stroke-width="2.4" stroke-dasharray="9 7" class="zm3-flowline"/>
    <circle r="4.5" fill="#fff" stroke="${c}" stroke-width="2"><animateMotion dur="${late ? 1.2 : 2.2}s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle></g>`;
}

// Chỗ đứng theo 3 bầy xếp chữ U, miệng chữ U hướng về Trưởng phòng / Dashboard (trục x: trái→phải, z: sau→trước):
// Bầy 1 = cánh trái · Bầy 2 = đáy U phía sau · Bầy 3 = cánh phải. Chỉ thấy 1 bầy (theo quyền xem) → đứng 1 hàng ngang ở đáy U.
export const TEAM_COLOR = { 1: '#60a5fa', 2: '#34d399', 3: '#f472b6' };
export function uSeats(staff) {
  const STEP = 1.8, COL = 3.2, BACK = 3.8, FRONT = 2.2;    // mỗi cánh 2 cột so le: bước dọc, khoảng cách 2 cột; đáy U; z của người đầu cánh
  const by = { 0: [], 1: [], 2: [], 3: [] };
  for (const d of staff) by[[1, 2, 3].includes(d.team) ? d.team : 0].push(d);
  const single = [1, 2, 3].filter(t => by[t].length).length === 1;
  const armL = single ? [] : by[1], armR = single ? [] : by[3], back = single ? [...by[1], ...by[2], ...by[3]] : by[2];
  const len = Math.max(4, armL.length - 1, armR.length - 1) * STEP;
  const armX = Math.max(10.6, (back.length - 1) / 2 * BACK + 4.8), z0 = FRONT - len, zBack = z0 - 1.8;   // armX: tim cánh
  const seats = [], zones = [];
  const row = (list, z) => list.forEach((d, i) => seats.push({ d, x: (i - (list.length - 1) / 2) * BACK, z, rot: 0 }));
  const zone = (list, x, z, w, depth) => list.length && zones.push({ team: list[0].team, n: list.length, x, z, w, depth });
  for (const [list, side] of [[armL, -1], [armR, 1]]) {
    const step = list.length > 1 ? Math.min(2.4, len / (list.length - 1)) : 0;   // 2 cánh dài bằng nhau dù lệch quân số
    list.forEach((d, i) => seats.push({ d, x: side * (armX + (list.length > 1 ? (i % 2 ? -COL : COL) / 2 : 0)), z: FRONT - i * step, rot: -side * Math.PI / 4 }));
    const depth = Math.max(0, list.length - 1) * step + 2.2;
    zone(list, side * armX, FRONT + 1.1 - depth / 2, COL + 2.6, depth);
  }
  row(back, zBack);
  zone(back, 0, zBack, Math.max(0, back.length - 1) * BACK + 2.8, 2.4);
  // CTV / người chưa thuộc bầy nào: đứng hai bên trong lòng chữ U, chừa giữa cho TP và cổng FTQ AI
  by[0].forEach((d, i) => seats.push({ d, x: (i % 2 ? 1 : -1) * 5.4, z: zBack + 3.4 + Math.floor(i / 2) * 2, rot: 0 }));
  return { seats, zones, armX: armX + COL / 2, zBack, front: FRONT };
}

// desks: dữ liệu officeData.desks · stateOf: deskState
export function office3d(desks, stateOf, chan = null, gate = null) {
  const work = workOf(desks, chan);
  const boss = desks.filter(d => d.role === 'manager'), staff = desks.filter(d => d.role !== 'manager');
  const U = uSeats(staff), K = 1.3, SIDE = 7, x0 = SIDE + 0.6, y0 = 2.6;
  const inW = 2 * U.armX * K + 3.4, inD = (U.front - U.zBack) * K, midX = x0 + inW / 2;
  const W = x0 + inW + SIDE - 0.6, D = y0 + inD + 4.6, H = 4.4;
  const ux = x => midX + x * K, uy = z => y0 + 0.5 + (z - U.zBack) * K;
  let out = `<defs>
    <linearGradient id="zm3-floor" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22324a"/><stop offset="1" stop-color="#121c2b"/></linearGradient>
    <linearGradient id="zm3-wallA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2a3e"/><stop offset="1" stop-color="#2a3d58"/></linearGradient>
    <linearGradient id="zm3-wallB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22324a"/><stop offset="1" stop-color="#33496a"/></linearGradient>
    <linearGradient id="zm3-beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity=".9"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
    <filter id="zm3-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
    <filter id="zm3-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>`;
  // sàn + lưới + 2 vùng chức năng
  out += poly([[0, 0], [W, 0], [W, D], [0, D]], 'url(#zm3-floor)');
  let grid = '';
  for (let i = 1; i < W; i++) grid += `<line x1="${P(i, 0)[0]}" y1="${P(i, 0)[1]}" x2="${P(i, D)[0]}" y2="${P(i, D)[1]}"/>`;
  for (let j = 1; j < D; j++) grid += `<line x1="${P(0, j)[0]}" y1="${P(0, j)[1]}" x2="${P(W, j)[0]}" y2="${P(W, j)[1]}"/>`;
  out += `<g stroke="#ffffff0b" stroke-width="1">${grid}</g>`;
  out += poly([[0.3, 1.2], [SIDE - 0.5, 1.2], [SIDE - 0.5, D - 1.2], [0.3, D - 1.2]], '#34d3990a', 'stroke="#34d39940" stroke-dasharray="6 6"');
  out += poly([[W - SIDE + 0.5, 1.2], [W - 0.3, 1.2], [W - 0.3, D - 1.2], [W - SIDE + 0.5, D - 1.2]], '#fb923c0a', 'stroke="#fb923c40" stroke-dasharray="6 6"');
  const zoneTxt = (x, y, txt, c) => { const [a, b] = P(x, y); return `<text x="${a}" y="${b}" font-size="10.5" font-weight="800" letter-spacing="1.5" fill="${c}" opacity=".85" transform="skewY(30 ${a} ${b})">${txt}</text>`; };
  out += zoneTxt(0.7, 1.9, 'NGUỒN DỮ LIỆU', '#34d399') + zoneTxt(W - SIDE + 0.9, 1.9, 'CÔNG CỤ GỬI TIN', '#fb923c');
  // tường sau + tường trái, dải đèn neon chân tường
  out += poly([[0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]], 'url(#zm3-wallA)') + poly([[0, 0, 0], [0, D, 0], [0, D, H], [0, 0, H]], 'url(#zm3-wallB)');
  out += poly([[0, 0, H], [W, 0, H], [W, -0.15, H], [0, -0.15, H]], '#3b5170') + poly([[0, 0, H], [0, D, H], [-0.15, D, H], [-0.15, 0, H]], '#3b5170');
  out += `<polyline points="${P(0, D, 0.06)} ${P(0, 0, 0.06)} ${P(W, 0, 0.06)}" fill="none" stroke="#22d3ee" stroke-width="3" opacity=".7" filter="url(#zm3-glow)"/>`;
  // cửa sổ kính trên tường trái
  for (let k = 0; k < 3; k++) {
    const y1 = 3 + k * (D - 6) / 3, y2 = y1 + (D - 6) / 3 - 0.6;
    out += poly([[0.02, y1, 1.4], [0.02, y2, 1.4], [0.02, y2, 3.6], [0.02, y1, 3.6]], '#0b1a2e', 'stroke="#4b6a92" stroke-width="2"');
    out += poly([[0.03, y1 + 0.3, 3.0], [0.03, y1 + 1.4, 3.4], [0.03, y1 + 1.4, 3.2], [0.03, y1 + 0.3, 2.8]], '#8ec5ff2e');
  }
  // cây xanh 2 góc
  for (const [qx, qy] of [[W - 1.0, 0.6], [0.7, D - 0.8]]) {
    out += box(qx - 0.3, qy - 0.3, 0, 0.6, 0.6, 0.5, '#8b5e3c', '#6d4a2f', '#7b5435');
    const [px, py] = P(qx, qy, 0.5);
    out += `<circle cx="${px}" cy="${py - 16}" r="17" fill="#2f9e66"/><circle cx="${px - 9}" cy="${py - 27}" r="11" fill="#3cb878"/><circle cx="${px + 9}" cy="${py - 25}" r="10" fill="#36ad70"/>`;
  }
  // vị trí bàn & trung tâm
  for (const z of U.zones) {
    const c = TEAM_COLOR[z.team], a = ux(z.x - z.w / 2), b = ux(z.x + z.w / 2), e = uy(z.z - z.depth / 2), f = uy(z.z + z.depth / 2);
    out += poly([[a, e], [b, e], [b, f], [a, f]], c + '12', `stroke="${c}80" stroke-dasharray="6 6"`);
  }
  const items = U.seats.map(s => ({ d: s.d, x: ux(s.x) - 1.05, y: uy(s.z) - 0.55, big: false }));
  boss.forEach((d, i) => items.push({ d, x: midX - 5 + i * 3.4, y: D - 4.4, big: true }));
  const midY = a => y0 + inD * a;
  const HP = { maps: [SIDE / 2 - 0.3, midY(0.22)], import: [SIDE / 2 - 0.3, midY(0.78)], chotcare: [W - SIDE / 2 + 0.3, midY(0.22)], topzalo: [W - SIDE / 2 + 0.3, midY(0.78)], reply: [midX + 3.2, D - 3.6], gate: [midX, midY(0.52)] };
  const count = {}, waitTotal = desks.reduce((s, d) => s + (d.waiting || 0) + (d.late || 0), 0);
  const links = [];
  for (const it of items) for (const l of linksOf(it.d)) { count[l.hub] = (count[l.hub] || 0) + 1; links.push({ ...l, it }); }
  const posOf = id => items.find(x => x.d.id === id);
  for (const k of Object.keys(HUBS)) {
    const n = count[k] || 0, st = chan?.states?.[k];
    const extra = k === 'reply' ? (waitTotal ? `${waitTotal} ${HUBS[k].sub}` : 'không có khách chờ') : st ? st.note : n ? `${n} người ${HUBS[k].sub}` : 'chưa có ai';
    out += hub(k, HP[k][0], HP[k][1], k === 'reply' ? waitTotal : n, extra, st ? st.on : undefined);
  }
  const gv = gateView(gate);
  if (gate) out += hub('gate', HP.gate[0], HP.gate[1], 1, gv.extra, true, { ...GATE, color: gv.color }).replace('<g class="', '<g data-zm-gate="1" style="cursor:pointer" class="');
  items.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const drawn = items.map(it => desk(it.d, it.x, it.y, stateOf(it.d), it.big, workLight(it.d, work.get(it.d.id))));
  out += drawn.map(x => x.body).join('');
  // đường liên kết: nguồn dữ liệu → bàn, bàn → công cụ gửi, trung tâm phản hồi → bàn
  out += links.map((l, i) => {
    const w = l.it.big ? 2.6 : 2.1, dk = P(l.it.x + w / 2, l.it.y + 0.4, 1.1), hb = HP[l.hub] && P(HP[l.hub][0], HP[l.hub][1], 0.9);
    if (l.hub === 'assign') { const s = posOf(l.to); return s ? link('zm3l' + i, dk, P(s.x + 1.05, s.y + 0.4, 1.1), ASSIGN_COLOR, l.late) : ''; }   // TP / TB giao việc → nhân sự
    if (l.hub === 'reply') return link('zm3l' + i, P(HP[l.from][0], HP[l.from][1], 0.9), hb, HUBS.reply.color, l.late);   // công cụ gửi → Dashboard
    const toDesk = l.hub === 'maps' || l.hub === 'import';
    if (l.via && gate) { const gp = P(HP.gate[0], HP.gate[1], 0.9); return link('zm3l' + i, dk, gp, GATE.color) + link('zm3v' + i, gp, hb, GATE_PASS); }
    if (gate && l.hub === 'maps') { const gp = P(...HP.gate, 0.9); return link('zm3l' + i, hb, gp, HUBS.maps.color) + link('zm3v' + i, gp, dk, GATE_PASS); }   // data quét qua bot rồi mới về nhân sự
    return link('zm3l' + i, toDesk ? hb : dk, toDesk ? dk : hb, HUBS[l.hub].color, l.late);
  }).join('');
  out += manualRuns(gate).map((m, i) => { const it = posOf(m.id); return it && !links.some(l => l.it === it && l.hub === m.hub) ? link('zm3m' + i, P(it.x + 1.05, it.y + 0.4, 1.1), P(...HP[m.hub], 0.9), HUBS[m.hub].color) : ''; }).join('');
  out += gateLinks(gate).map((l, i) => link('zm3g' + i, P(...HP[l.from], 0.9), P(...HP[l.to], 0.9), l.color, l.late)).join('');
  out += drawn.map(x => x.label).join('');   // nhãn vẽ sau cùng: không bị bàn khác che
  // khung nhìn
  const xs = [P(0, D)[0], P(W, 0)[0]], top = P(0, 0, H)[1] - 10, bottom = P(W, D)[1] + 10;
  const vb = [xs[0] - 20, top - 30, xs[1] - xs[0] + 40, bottom - top + 40].map(v => v.toFixed(0)).join(' ');
  return `<svg class="zm3" font-family="system-ui,'Segoe UI',Roboto,Arial,sans-serif" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Văn phòng AI Zalo Maps 3D">${out}</svg>`;
}
