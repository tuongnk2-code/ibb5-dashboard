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

function desk(d, x, y, st, big) {
  const w = big ? 2.6 : 2.1, dp = big ? 1.3 : 1.1, h = 0.72;
  const sc = SCREEN[st.cls] || SCREEN.idle;
  let g = '';
  if (d.late) g += `<ellipse class="zm3-alarm" cx="${P(x + w / 2, y + dp / 2)[0]}" cy="${P(x + w / 2, y + dp / 2)[1]}" rx="${S * 2.1}" ry="${S * 1.05}" fill="none" stroke="#ff6b6b" stroke-width="3"/>`;
  if (big) g += `<ellipse cx="${P(x + w / 2, y + dp / 2)[0]}" cy="${P(x + w / 2, y + dp / 2)[1]}" rx="${S * 2.6}" ry="${S * 1.3}" fill="#34d39914" stroke="#34d399" stroke-width="2.5" class="zm3-ring"/>`;
  g += robot(x + w / 2, y - 0.55, st.cls, big);                        // robot ngồi sau bàn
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

// desks: dữ liệu officeData.desks · stateOf: deskState · kpi: [[giá trị, nhãn]] lên bảng tường
export function office3d(desks, stateOf, kpi = []) {
  const boss = desks.filter(d => d.role === 'manager'), staff = desks.filter(d => d.role !== 'manager');
  const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(staff.length * 1.6)))), rows = Math.ceil(staff.length / cols) || 1;
  const gx = 3.7, gy = 3.7, W = 2.4 + cols * gx + 0.8, D = 3.0 + rows * gy + (boss.length ? 4.4 : 1.2), H = 4.2;
  let out = '';
  // sàn + lưới
  out += poly([[0, 0], [W, 0], [W, D], [0, D]], '#1d2a3a');
  let grid = '';
  for (let i = 1; i < W; i++) grid += `<line x1="${P(i, 0)[0]}" y1="${P(i, 0)[1]}" x2="${P(i, D)[0]}" y2="${P(i, D)[1]}"/>`;
  for (let j = 1; j < D; j++) grid += `<line x1="${P(0, j)[0]}" y1="${P(0, j)[1]}" x2="${P(W, j)[0]}" y2="${P(W, j)[1]}"/>`;
  out += `<g stroke="#ffffff0d" stroke-width="1">${grid}</g>`;
  // lối đi phát sáng
  out += poly([[0.6, D - 1.6], [W - 0.6, D - 1.6], [W - 0.6, D - 1.1], [0.6, D - 1.1]], '#2dd4bf22', 'stroke="#2dd4bf55"');
  // tường sau (theo trục x) và tường trái (theo trục y)
  out += poly([[0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]], '#24344a') + poly([[0, 0, 0], [0, D, 0], [0, D, H], [0, 0, H]], '#2b3d56');
  out += poly([[0, 0, H], [W, 0, H], [W, -0.15, H], [0, -0.15, H]], '#33465f') + poly([[0, 0, H], [0, D, H], [-0.15, D, H], [-0.15, 0, H]], '#33465f');
  // bảng KPI trên tường sau
  const bx = W * 0.42, bw = Math.min(7.5, W * 0.45);
  out += poly([[bx, 0.02, 2.0], [bx + bw, 0.02, 2.0], [bx + bw, 0.02, 3.9], [bx, 0.02, 3.9]], '#141f2e', 'stroke="#3b4f6b" stroke-width="2"');
  const colors = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#a78bfa'];
  kpi.slice(0, 5).forEach(([v, l], i) => {
    const cw = bw / 5, x0 = bx + i * cw + 0.12;
    out += poly([[x0, 0.03, 3.52], [x0 + cw - 0.24, 0.03, 3.52], [x0 + cw - 0.24, 0.03, 3.76], [x0, 0.03, 3.76]], colors[i]);
    const [tx, ty] = P(x0 + (cw - 0.24) / 2, 0.03, 2.95), [lx2, ly2] = P(x0 + (cw - 0.24) / 2, 0.03, 2.45);
    out += `<text x="${tx}" y="${ty}" text-anchor="middle" font-size="17" font-weight="800" fill="#fff" transform="skewY(30 ${tx} ${ty})">${esc(v)}</text>
      <text x="${lx2}" y="${ly2}" text-anchor="middle" font-size="8.5" fill="#bcd2f2" transform="skewY(30 ${lx2} ${ly2})">${esc(l)}</text>`;
  });
  // kệ hồ sơ trên tường trái
  out += box(0.05, 1.2, 0, 0.55, 2.6, 1.9, '#8a6a4a', '#6d5238', '#7b5d40');
  for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) out += box(0.12, 1.35 + k * 0.82, 0.25 + s * 0.6, 0.4, 0.6, 0.38, '#5b6b80', '#46546a', '#3c495c');
  // tên phòng trên tường
  const [nx, ny] = P(1.2, 0.02, 3.7);
  out += `<text x="${nx}" y="${ny}" font-size="15" font-weight="800" fill="#8ec5ff" transform="skewY(30 ${nx} ${ny})">AI ZALO MAPS · IBB5</text>`;
  // cây xanh góc phòng
  out += box(W - 1.1, 0.4, 0, 0.55, 0.55, 0.5, '#8b5e3c', '#6d4a2f', '#7b5435');
  const [px, py] = P(W - 0.82, 0.67, 0.5);
  out += `<circle cx="${px}" cy="${py - 16}" r="17" fill="#2f9e66"/><circle cx="${px - 9}" cy="${py - 27}" r="11" fill="#3cb878"/><circle cx="${px + 9}" cy="${py - 25}" r="10" fill="#36ad70"/>`;
  // bàn làm việc – vẽ từ sau ra trước để che khuất đúng
  const items = staff.map((d, i) => ({ d, x: 2.4 + (i % cols) * gx, y: 2.4 + Math.floor(i / cols) * gy, big: false }));
  boss.forEach((d, i) => items.push({ d, x: W / 2 - 1.3 + i * 3.4, y: D - 3.7, big: true }));
  items.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const drawn = items.map(it => desk(it.d, it.x, it.y, stateOf(it.d), it.big));
  out += drawn.map(x => x.body).join('') + drawn.map(x => x.label).join('');   // nhãn vẽ sau cùng: không bị bàn khác che
  // khung nhìn
  const xs = [P(0, D)[0], P(W, 0)[0]], top = P(0, 0, H)[1] - 10, bottom = P(W, D)[1] + 10;
  const vb = [xs[0] - 20, top - 30, xs[1] - xs[0] + 40, bottom - top + 40].map(v => v.toFixed(0)).join(' ');
  return `<svg class="zm3" font-family="system-ui,'Segoe UI',Roboto,Arial,sans-serif" viewBox="${vb}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Văn phòng AI Zalo Maps 3D">${out}</svg>`;
}
