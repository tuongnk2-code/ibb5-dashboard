// Xác định phường/xã MỚI (sau sáp nhập) của một địa điểm theo tọa độ, bằng ranh giới hành chính.
// Dữ liệu ranh giới: data/wards/<mã tỉnh>.json, ghép theo mã xã/phường chính thức.
// Nguồn: github.com/thanglequoc/vietnamese-provinces-database (giấy phép MIT), bản 9/2026,
// dựng từ bản đồ hành chính của Bộ Nông nghiệp và Môi trường; đã làm gọn đường ranh giới (sai số ~9 m).

const url = (p) => (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) ? chrome.runtime.getURL(p) : p;

let INDEX = null;           // [{c, b:[minX,minY,maxX,maxY]}] khung bao từng tỉnh (tọa độ x 1e5)
let NAMES = null;           // mã xã -> { n, pc, pn }
const CACHE = new Map();    // mã tỉnh -> [{c, b, p: [[Int32Array ring,...], ...]}]

async function loadJson(p) {
  const r = await fetch(url(p));
  if (!r.ok) throw new Error('Không đọc được ' + p);
  return r.json();
}

async function ensureBase() {
  if (!INDEX) INDEX = await loadJson('data/wards/index.json');
  if (!NAMES) {
    const provinces = await loadJson('data/provinces.json');
    NAMES = new Map();
    for (const p of provinces) for (const w of p.w) NAMES.set(w.c, { n: w.n, pc: p.c, pn: p.s });
  }
}

async function loadProvince(code) {
  if (CACHE.has(code)) return CACHE.get(code);
  const p = (async () => {
    const raw = await loadJson(`data/wards/${code}.json`);
    // giải mã tọa độ chênh lệch thành tọa độ tuyệt đối
    return raw.map(w => ({
      c: w.c, b: w.b,
      p: w.p.map(poly => poly.map(ring => {
        const a = new Int32Array(ring.length);
        let x = 0, y = 0;
        for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; a[i] = x; a[i + 1] = y; }
        return a;
      })),
    }));
  })();
  CACHE.set(code, p);
  // giới hạn bộ nhớ: giữ tối đa 6 tỉnh
  if (CACHE.size > 6) CACHE.delete(CACHE.keys().next().value);
  return p;
}

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inWard(w, x, y) {
  if (x < w.b[0] || x > w.b[2] || y < w.b[1] || y > w.b[3]) return false;
  for (const poly of w.p) {
    if (!inRing(poly[0], x, y)) continue;
    let hole = false;
    for (let k = 1; k < poly.length; k++) if (inRing(poly[k], x, y)) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
}

// Trả về { wardCode, ward, provinceCode, province } hoặc null nếu nằm ngoài mọi ranh giới (biển, nước ngoài...).
// hintProvince: tỉnh đang tìm, kiểm tra trước cho nhanh.
export async function locateWard(lat, lng, hintProvince) {
  if (lat == null || lng == null || !isFinite(lat) || !isFinite(lng)) return null;
  await ensureBase();
  const x = Math.round(lng * 1e5), y = Math.round(lat * 1e5);
  const order = INDEX.filter(p => x >= p.b[0] && x <= p.b[2] && y >= p.b[1] && y <= p.b[3])
    .sort((a, b) => (a.c === hintProvince ? -1 : 0) - (b.c === hintProvince ? -1 : 0));
  for (const p of order) {
    const wards = await loadProvince(p.c);
    for (const w of wards) {
      if (inWard(w, x, y)) {
        const info = NAMES.get(w.c) || {};
        return { wardCode: w.c, ward: info.n || '', provinceCode: info.pc ?? p.c, province: info.pn || '' };
      }
    }
  }
  return null;
}
