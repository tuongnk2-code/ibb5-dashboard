// Gom dữ liệu đã quét thành file Excel.
import { buildXlsx } from './xlsx.js';
import { db } from './db.js';
import { norm, slug, provinceAbbr } from './util.js';
import { classifyPlace, SEGMENT_TEXT } from './classify.js';

const COLUMNS = [
  { header: 'STT', width: 7 },
  { header: 'Nhóm', width: 18 },
  { header: 'Mô hình', width: 22 },
  { header: 'Gợi ý dịch vụ', width: 28 },
  { header: 'Nhắn Zalo được', width: 10 },
  { header: 'Tên', width: 36 },
  { header: 'Ngành/Danh mục', width: 22 },
  { header: 'Địa chỉ', width: 55 },
  { header: 'Số điện thoại', width: 16 },
  { header: 'Trạng thái', width: 18 },
  { header: 'Link Google Maps', width: 48 },
  { header: 'Từ khóa', width: 18 },
  { header: 'Phường/Xã thực tế (theo tọa độ)', width: 26 },
  { header: 'Tỉnh/TP thực tế', width: 16 },
  { header: 'Phường/Xã tìm kiếm', width: 24 },
  { header: 'Tỉnh/Thành phố tìm kiếm', width: 18 },
  { header: 'Nằm trong phường/xã tìm kiếm', width: 14 },
  { header: 'Nằm trong địa bàn đã chọn', width: 14 },
  { header: 'Khớp ngành nghề', width: 12 },
  { header: 'Đã đối chiếu trang chi tiết', width: 14 },
  { header: 'Vĩ độ', width: 11 },
  { header: 'Kinh độ', width: 11 },
  { header: 'Số lần trùng đã gộp', width: 12 },
  { header: 'Kiểm tra lại', width: 30 },
  { header: 'Tiếp cận Zalo', width: 22 },
  { header: 'Nội dung phản hồi', width: 50 },
];

// ---------- Lọc trùng: mỗi địa điểm thực tế chỉ tính 1 lần ----------
// Bước 1: trùng MÃ ĐỊA ĐIỂM của Google (cùng 1 tin trên Google, tìm thấy qua nhiều từ khóa / xã / phiên).
// Bước 2: tin đăng lặp: Google đôi khi có 2 tin cho cùng 1 quán (khác mã). Coi là trùng khi CÙNG TÊN và
//   nằm cách nhau <= 80 m và (cùng số điện thoại hoặc cùng địa chỉ); không có cả SĐT lẫn địa chỉ thì phải <= 25 m.
//   Chi nhánh khác nhau của một chuỗi (cùng tên, cùng tổng đài) nằm ở chỗ khác nhau nên KHÔNG bị gộp.
const digits = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return d; };
function meters(a, b) {
  if (a.lat == null || b.lat == null) return Infinity;
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function sameListing(a, b) {
  if (norm(a.name) !== norm(b.name)) return false;
  const d = meters(a, b);
  if (d > 80) return false;
  const pa = digits(a.phone), pb = digits(b.phone);
  if (pa && pb) return pa === pb;
  const aa = norm(a.address), ab = norm(b.address);
  if (aa && ab) return aa === ab;
  return d <= 25;
}
function mergeInto(keep, dup) {
  const kws = new Set([...(keep.keywords || [keep.keyword]), ...(dup.keywords || [dup.keyword])].filter(Boolean));
  keep.keywords = [...kws];
  keep.dupCount = (keep.dupCount || 1) + (dup.dupCount || 1);
  for (const k of ['phone', 'address', 'category', 'realWard', 'realProvince']) if (!keep[k] && dup[k]) keep[k] = dup[k];
  if (keep.inArea == null && dup.inArea != null) { keep.inArea = dup.inArea; keep.realWardCode = dup.realWardCode; keep.realProvinceCode = dup.realProvinceCode; }
}
export function dedupeStats(places) {
  // ưu tiên bản đã đối chiếu trang chi tiết, rồi bản tìm thấy trước
  const sorted = places.map(p => ({ ...p })).sort((a, b) => (b.verified ? 1 : 0) - (a.verified ? 1 : 0) || (a.seq || 0) - (b.seq || 0));
  const byId = new Map();
  let sameId = 0;
  for (const p of sorted) {
    const key = p.id || p.key;
    const k = byId.get(key);
    if (k) { mergeInto(k, p); sameId++; } else byId.set(key, p);
  }
  const out = [];
  const byName = new Map();
  let sameListingCount = 0;
  for (const p of byId.values()) {
    const n = norm(p.name);
    const group = byName.get(n) || [];
    const k = group.find(x => sameListing(x, p));
    if (k) { mergeInto(k, p); k.dupNote = 'Đã gộp tin đăng lặp'; sameListingCount++; continue; }
    group.push(p); byName.set(n, group); out.push(p);
  }
  out.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  return { list: out, sameId, sameListing: sameListingCount };
}
export function dedupe(places) { return dedupeStats(places).list; }

function withClass(p) {
  if (p.segment) return p;
  const c = classifyPlace(p);
  return { ...p, segment: c.segment, model: c.model, offer: c.offer, zalo: c.zalo };
}
function toRows(list) {
  return list.map(withClass).map((p, i) => [
    i + 1, SEGMENT_TEXT[p.segment] || '', p.model || '', p.offer || '', p.zalo ? 'Có' : 'Không',
    p.name, p.category, p.address, p.phone, p.status,
    p.link ? { link: p.link, text: p.link } : '',
    (p.keywords && p.keywords.length ? p.keywords : [p.keyword]).join(', '),
    p.realWard || '', p.realProvince || '',
    p.ward, p.province, p.match ? 'Có' : 'Không',
    p.inArea == null ? '' : p.inArea ? 'Có' : 'Không',
    p.kwMatch === undefined ? '' : p.kwMatch ? 'Có' : 'Không',
    p.verified === undefined ? '' : p.verified ? 'Có' : 'Chưa',
    p.lat ?? '', p.lng ?? '',
    p.dupCount > 1 ? p.dupCount : '',
    p.checkResult || '',
    p.outreach ? `${p.outreach.status || ''} (#${p.outreach.ccId || ''})` : '',
    p.outreach && p.outreach.replyText ? p.outreach.replyText : '',
  ]);
}

export function buildSheets(places, job) {
  const cfg = job.config;
  const dd = dedupeStats(places);
  let list = dd.list;
  // Chỉ giữ địa điểm nằm trong địa bàn đã chọn (theo tọa độ). Địa điểm chưa xác định được vị trí thì vẫn giữ.
  const outside = list.filter(p => p.inArea === false).length;
  if (cfg.onlyArea) list = list.filter(p => p.inArea !== false);
  const sheets = [];
  if (cfg.summarySheet) sheets.push({ name: 'Tổng hợp', columns: COLUMNS, rows: toRows(list) });

  const groups = new Map();
  const multiProv = cfg.area.length > 1;
  if (cfg.splitBy === 'segment') {
    // Đối tác / KHTN theo mô hình / Loại → mỗi nhóm 1 sheet, dùng làm danh sách cho từng kịch bản Chốt Care
    const order = ['partner', 'customer', 'exclude'];
    const sorted = list.map(withClass).sort((a, b) => order.indexOf(a.segment) - order.indexOf(b.segment));
    for (const r of sorted) {
      const name = r.segment === 'partner' ? 'Đối tác giới thiệu' : r.segment === 'exclude' ? 'Loại' : 'KHTN - ' + (r.model || 'Khác');
      if (!groups.has(name)) groups.set(name, { name, items: [] });
      groups.get(name).items.push(r);
    }
  } else if (cfg.splitBy === 'ward') {
    // giữ thứ tự theo danh sách địa bàn đã chọn
    for (const p of cfg.area) for (const w of p.wards) {
      groups.set(`${p.c}|${w.c}`, { name: multiProv ? `${w.n} - ${provinceAbbr(p.s)}` : w.n, items: [] });
    }
    for (const r of list) {
      // xếp theo phường/xã THỰC TẾ nếu nằm trong địa bàn đã chọn, không thì theo phường/xã tìm kiếm
      const g = (r.realWardCode && groups.get(`${r.realProvinceCode}|${r.realWardCode}`)) ||
        groups.get(`${r.provinceCode}|${r.wardCode}`);
      if (g) g.items.push(r);
    }
  } else {
    for (const k of cfg.keywords) groups.set(k.label, { name: k.label, items: [] });
    for (const r of list) {
      if (!groups.has(r.keyword)) groups.set(r.keyword, { name: r.keyword, items: [] });
      groups.get(r.keyword).items.push(r);
    }
  }
  for (const g of groups.values()) {
    if (g.items.length) sheets.push({ name: g.name, columns: COLUMNS, rows: toRows(g.items) });
  }
  if (!sheets.length) sheets.push({ name: 'Tổng hợp', columns: COLUMNS, rows: [] });
  return { sheets, count: list.length, outside, raw: places.length, sameId: dd.sameId, sameListing: dd.sameListing };
}

export function fileName(job, date = new Date()) {
  const cfg = job.config;
  const kws = cfg.keywords.map(k => slug(k.label));
  let kw = kws[0] || 'du-lieu';
  if (kws.length === 2) kw = kws.join('_');
  else if (kws.length > 2) kw = `${kws[0]}_va-${kws.length - 1}-tu-khoa`;
  let area;
  if (cfg.area.length >= 34) area = 'ToanQuoc';
  else if (cfg.area.length <= 3) area = cfg.area.map(p => provinceAbbr(p.s)).join('-');
  else area = `${cfg.area.length}-tinh`;
  const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${kw}_${area}_${d}.xlsx`;
}

export async function makeWorkbook(places, job) {
  const b = buildSheets(places, job);
  const blob = await buildXlsx(b.sheets);
  return { blob, count: b.count, outside: b.outside, raw: b.raw, sameId: b.sameId, sameListing: b.sameListing, sheets: b.sheets.length, name: fileName(job, new Date(job.startedAt || Date.now())) };
}

export function loadJobPlaces(jobId) {
  return db.byIndex('places', 'jobId', jobId);
}

// Tạo file Excel cho một phiên và tải xuống. overrides: { splitBy, summarySheet }
export async function exportJob(job, { splitBy, summarySheet, onlyArea, saveAs = true } = {}) {
  const places = await loadJobPlaces(job.id);
  if (!places.length) throw new Error('Phiên này chưa có dữ liệu để xuất.');
  const cfg = { ...job.config };
  if (splitBy) cfg.splitBy = splitBy;
  if (summarySheet !== undefined) cfg.summarySheet = summarySheet;
  if (onlyArea !== undefined) cfg.onlyArea = onlyArea;
  const r = await makeWorkbook(places, { ...job, config: cfg });
  const url = URL.createObjectURL(r.blob);
  await chrome.downloads.download({ url, filename: r.name, saveAs });
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  await chrome.storage.local.set({ exported: job.id });
  return r;
}

// Gộp nhiều phiên quét thành 1 file tổng (lọc trùng xuyên suốt các phiên).
export function mergeConfigs(jobs) {
  const kw = new Map(), area = new Map();
  for (const j of jobs) {
    for (const k of j.config.keywords) if (!kw.has(k.label)) kw.set(k.label, k);
    for (const p of j.config.area) {
      const a = area.get(p.c) || { ...p, wards: [] };
      const have = new Set(a.wards.map(w => w.c));
      for (const w of p.wards) if (!have.has(w.c)) a.wards.push(w);
      area.set(p.c, a);
    }
  }
  return { ...jobs[0].config, keywords: [...kw.values()], area: [...area.values()] };
}
export async function exportMerged(jobs, { splitBy, summarySheet, onlyArea, saveAs = true } = {}) {
  if (!jobs.length) throw new Error('Chưa chọn phiên nào.');
  let places = [];
  for (const j of jobs) places = places.concat(await loadJobPlaces(j.id));
  if (!places.length) throw new Error('Các phiên đã chọn chưa có dữ liệu.');
  const cfg = mergeConfigs(jobs);
  if (splitBy) cfg.splitBy = splitBy;
  if (summarySheet !== undefined) cfg.summarySheet = summarySheet;
  if (onlyArea !== undefined) cfg.onlyArea = onlyArea;
  // Khi gộp nhiều phiên, địa bàn = hợp các địa bàn => tính lại "nằm trong địa bàn đã chọn"
  const sel = new Set(cfg.area.flatMap(p => p.wards.map(w => w.c)));
  places = places.map(p => (p.realWardCode ? { ...p, inArea: sel.has(p.realWardCode) } : p));
  const job = { id: 0, startedAt: Date.now(), config: cfg };
  const r = await makeWorkbook(places, job);
  const name = r.name.replace(/\.xlsx$/, `_TONG-HOP-${jobs.length}-phien.xlsx`);
  const url = URL.createObjectURL(r.blob);
  await chrome.downloads.download({ url, filename: name, saveAs });
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return { ...r, name };
}
