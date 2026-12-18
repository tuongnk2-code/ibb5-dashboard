// RADAR NHÀ MỚI – lớp vệ tinh (miễn phí): ảnh Sentinel-2 L2A từ Microsoft Planetary Computer (dữ liệu Copernicus mở).
// Theo ô 200 m: 6 tháng gần nhất (gồm mùa lúa xanh) phần lớn là mái nhà/bê tông, trong khi 12 tháng của năm trước đó là đất/cây
// → "khu đang mọc nhà". Dùng cả năm để loại ruộng bỏ trống sau gặt (giống đất san lấp nếu chỉ nhìn 1 mùa). Ảnh 20 m/điểm ảnh: thấy cụm nhà theo khu, không thấy từng căn.
// Chạy: node scripts/radar-vetinh.mjs [đầu-ra.json]   (GitHub Actions chạy hằng tháng)
import { fromUrl } from 'geotiff';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const OUT = process.argv[2] || 'public/radar/vetinh.json';
const BBOX = [108.02, 15.86, 108.36, 16.16];          // Đà Nẵng nội thành + Hòa Vang + Điện Bàn – Hội An phía bắc
const RES = 20, CELL = 10;                             // 20 m/điểm ảnh, ô 10×10 = 200 m
const STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1/search';
const day = d => d.toISOString().slice(0, 10);

// ---- Kinh/vĩ độ ↔ UTM (WGS84) ----
const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
function toUTM(lon, lat, zone) {
  const φ = lat * Math.PI / 180, λ = lon * Math.PI / 180, λ0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2), T = Math.tan(φ) ** 2, C = ep2 * Math.cos(φ) ** 2, A = Math.cos(φ) * (λ - λ0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * φ - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * φ)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * φ) - (35 * e2 ** 3 / 3072) * Math.sin(6 * φ));
  const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  const y = k0 * (M + N * Math.tan(φ) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720));
  return [x, y];
}
function fromUTM(x, y, zone) {
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2)), M = y / k0, μ = M / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const φ1 = μ + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * μ) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * μ) + (151 * e1 ** 3 / 96) * Math.sin(6 * μ);
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(φ1) ** 2), T1 = Math.tan(φ1) ** 2, C1 = ep2 * Math.cos(φ1) ** 2, R1 = a * (1 - e2) / (1 - e2 * Math.sin(φ1) ** 2) ** 1.5, D = (x - 500000) / (N1 * k0);
  const lat = φ1 - (N1 * Math.tan(φ1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
  const lon = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(φ1);
  return [lon * 180 / Math.PI, lat * 180 / Math.PI];
}

const ZONE = 49;
const [x0, y0] = toUTM(BBOX[0], BBOX[1], ZONE), [x1, y1] = toUTM(BBOX[2], BBOX[3], ZONE);
const GX0 = Math.floor(Math.min(x0, toUTM(BBOX[0], BBOX[3], ZONE)[0]) / RES) * RES, GX1 = Math.ceil(Math.max(x1, toUTM(BBOX[2], BBOX[1], ZONE)[0]) / RES) * RES;
const GY0 = Math.floor(y0 / RES) * RES, GY1 = Math.ceil(y1 / RES) * RES;
const W = (GX1 - GX0) / RES, H = (GY1 - GY0) / RES;

async function token() {
  const r = await fetch('https://planetarycomputer.microsoft.com/api/sas/v1/token/sentinel-2-l2a', { signal: AbortSignal.timeout(30000) });
  return (await r.json()).token;
}
async function scenes(from, to) {
  const r = await fetch(STAC, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ collections: ['sentinel-2-l2a'], bbox: BBOX, datetime: `${day(from)}/${day(to)}`, query: { 'eo:cloud_cover': { lt: 35 } }, limit: 200 }) });
  const j = await r.json();
  return (j.features || []).filter(s => s.properties['proj:epsg'] === 32600 + ZONE || /_T49/.test(s.id))
    .sort((p, q) => p.properties['eo:cloud_cover'] - q.properties['eo:cloud_cover']).slice(0, 10);
}
// Đọc 1 band của 1 cảnh, lấy đúng lưới GX0..GX1 × GY0..GY1 ở 20 m
async function band(scene, key, tok) {
  const img = await (await fromUrl(scene.assets[key].href + '?' + tok)).getImage();
  const [ox, , , oy] = img.getBoundingBox(), res = img.getResolution()[0];
  const cx = Math.round((GX0 - ox) / res), cy = Math.round((oy - GY1) / res), w = Math.round((GX1 - GX0) / res), h = Math.round((GY1 - GY0) / res);
  const [ix0, iy0] = [Math.max(0, cx), Math.max(0, cy)], [ix1, iy1] = [Math.min(img.getWidth(), cx + w), Math.min(img.getHeight(), cy + h)];
  const out = new Float32Array(W * H).fill(NaN);
  if (ix1 <= ix0 || iy1 <= iy0) return out;
  const tw = Math.round((ix1 - ix0) * res / RES), th = Math.round((iy1 - iy0) * res / RES);
  const [data] = await img.readRasters({ window: [ix0, iy0, ix1, iy1], width: tw, height: th, resampleMethod: 'nearest' });
  const dx = Math.round((ix0 - cx) * res / RES), dy = Math.round((iy0 - cy) * res / RES);
  for (let r = 0; r < th; r++) for (let c = 0; c < tw; c++) { const R = r + dy, C = c + dx; if (R < H && C < W) out[R * W + C] = data[r * tw + c]; }
  return out;
}
// Tỉ lệ "mái nhà/bê tông" trên các lần quan sát không mây của từng điểm ảnh
async function builtComposite(list, tok, label) {
  const built = new Float32Array(W * H), seen = new Float32Array(W * H);
  for (const s of list) {
    process.stdout.write(`  ${label} ${s.id.slice(0, 24)} mây ${s.properties['eo:cloud_cover'].toFixed(0)}% … `);
    try {
      const [red, nir, swir, scl] = await Promise.all(['B04', 'B8A', 'B11', 'SCL'].map(k => band(s, k, tok)));
      for (let i = 0; i < W * H; i++) {
        const c = scl[i];
        if (!(c === 4 || c === 5 || c === 7)) continue;                // chỉ đất/cây/chưa phân loại, bỏ mây, bóng mây, nước
        const ndbi = (swir[i] - nir[i]) / (swir[i] + nir[i]), ndvi = (nir[i] - red[i]) / (nir[i] + red[i]);
        if (!Number.isFinite(ndbi) || !Number.isFinite(ndvi)) continue;
        seen[i]++; if (ndbi > -0.05 && ndvi < 0.22) built[i]++;
      }
      console.log('ok');
    } catch (e) { console.log('bỏ qua (' + e.message + ')'); }
  }
  return { built, seen };
}

const now = new Date(), r1 = new Date(now - 185 * 864e5), b0 = new Date(now - 730 * 864e5), b1 = new Date(now - 365 * 864e5);
const tok = await token();
const [recentScenes, baseScenes] = [await scenes(r1, now), await scenes(b0, b1)];
console.log(`Lưới ${W}×${H} điểm ảnh · gần đây ${recentScenes.length} cảnh · năm trước ${baseScenes.length} cảnh`);
if (!recentScenes.length || !baseScenes.length) { console.error('Không đủ ảnh ít mây.'); process.exit(1); }
const R = await builtComposite(recentScenes, tok, 'gần đây'), B = await builtComposite(baseScenes, tok, 'năm trước');

const cells = [];
for (let gy = 0; gy + CELL <= H; gy += CELL) for (let gx = 0; gx + CELL <= W; gx += CELL) {
  let rb = 0, rs = 0, bb = 0, bs = 0, px = 0;
  for (let y = gy; y < gy + CELL; y++) for (let x = gx; x < gx + CELL; x++) {
    const i = y * W + x;
    if (R.seen[i] && B.seen[i]) { px++; rb += R.built[i] / R.seen[i]; bb += B.built[i] / B.seen[i]; }
  }
  if (px < CELL * CELL * 0.5) continue;
  const recent = rb / px, base = bb / px, change = recent - base;
  if (recent >= 0.6 && base <= 0.3 && change >= 0.35) {
    const [lon, lat] = fromUTM(GX0 + (gx + CELL / 2) * RES, GY1 - (gy + CELL / 2) * RES, ZONE);
    if (lon < BBOX[0] || lon > BBOX[2] || lat < BBOX[1] || lat > BBOX[3]) continue;
    cells.push({ id: `${gx / CELL}-${gy / CELL}`, lat: +lat.toFixed(5), lng: +lon.toFixed(5), change: +change.toFixed(2), recent: +recent.toFixed(2), base: +base.toFixed(2) });
  }
}
cells.sort((p, q) => q.change - p.change);
const out = { generated: now.toISOString(), source: 'Sentinel-2 L2A (Copernicus) qua Microsoft Planetary Computer', cellMeters: RES * CELL, bbox: BBOX,
  recent: { from: day(r1), to: day(now), scenes: recentScenes.map(s => s.id) }, base: { from: day(b0), to: day(b1), scenes: baseScenes.map(s => s.id) },
  cells: cells.slice(0, 400) };
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out));
console.log(`Xong: ${cells.length} ô 200 m có dấu hiệu nhà mới → ${OUT}`);
