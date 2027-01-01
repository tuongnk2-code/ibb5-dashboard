import { PROVINCE_BY } from './growthProvinces.js';
// KÊNH TĂNG TRƯỞNG – các hàm thuần (dùng chung máy chủ + giao diện, có kiểm thử).
export const GROWTH_TABS = [
  ['zalo', '📨 AI Zalo'],
  ['radar', '📡 Radar nhà mới'],
  ['business', '🏢 Doanh nghiệp mới'],
  ['neighbor', '🏘 Hàng xóm vừa lắp'],
  ['learn', '🧪 Chiến dịch tự học'],
  ['partners', '🔗 Đối tác & link'],
];
export const PARTNER_KIND = { partner: 'Đối tác giới thiệu', neighbor: 'Hàng xóm vừa lắp', staff: 'Link riêng nhân sự' };
export const ITEM_STATUS = { new: 'Mới', assigned: 'Đã giao', contacted: 'Đã tiếp cận', won: 'Ra HĐ', skip: 'Bỏ qua' };
// Doanh nghiệp mới: tình trạng chăm sóc do sale cập nhật (cột status của growth_items)
export const BIZ_STATUS = { new: 'Chưa giao', assigned: 'Chưa gọi', noanswer: 'Không nghe máy', callback: 'Hẹn gọi lại', contacted: 'Đang tư vấn', won: 'Ra HĐ', skip: 'Không nhu cầu', wrong: 'Sai số' };
export const CARE_CHOICES = ['noanswer', 'callback', 'contacted', 'won', 'skip', 'wrong'];   // sale chọn sau khi liên hệ
export const localPhone = v => String(v || '').trim().replace(/^\+84\s*/, '0');
// SĐT di động VN. Số bàn, tổng đài 1800/1900, số nước ngoài không tính (anh Tường chốt 01/01/2027: chỉ giữ DN có di động).
export const isMobile = v => /^0[35789]\d{8}$/.test(String(v || '').replace(/[^\d+]/g, '').replace(/^(\+84|84)0?/, '0'));
// Ghi một lần cập nhật tình trạng: trả về phần cần lưu, hoặc { error }
export function carePatch(item, { status, note, next }, by, now = new Date().toISOString()) {
  const st = status || item.status;
  if (!CARE_CHOICES.includes(st)) return { error: 'Chọn tình trạng sau khi liên hệ.' };
  const text = String(note ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, 500);
  let at = null;
  if (st === 'callback') { const t = Date.parse(next || ''); if (Number.isNaN(t)) return { error: 'Chọn ngày giờ hẹn gọi lại.' }; at = new Date(t).toISOString(); }
  return { patch: { status: st, note: text || null, care_at: now, care_next: at, updated_at: now,
    care_log: [...(item.care_log || []), { at: now, by, status: st, note: text, next: at }].slice(-50) } };
}
// Thứ tự việc của sale: đến hẹn → chưa gọi → không nghe máy → hẹn sau → đang tư vấn → đã xong
export function careRank(i, now = Date.now()) {
  if (i.status === 'callback') return Date.parse(i.care_next) <= now ? 0 : 3;
  return { assigned: 1, new: 1, noanswer: 2, contacted: 4, won: 5, skip: 6, wrong: 6 }[i.status] ?? 6;
}
// Đối tượng quét đối tác quanh khu đang mọc nhà (gửi kèm lệnh /quet cho nhân sự)
export const RADAR_PARTNER_KEYWORDS = ['cửa hàng vật liệu xây dựng', 'nhà thầu xây dựng', 'điện nước', 'thiết kế nội thất', 'môi giới nhà đất'];

const strip = s => String(s || '').normalize('NFC');
const decode = s => strip(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
export const toKey = s => strip(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

// ---- Radar lớp 1: tin công khai (Google Tin tức RSS) ----
export const NEWS_QUERIES = ['Đà Nẵng khu tái định cư bàn giao', 'Đà Nẵng giao đất tái định cư', 'Đà Nẵng khu dân cư mới', 'Đà Nẵng khu đô thị bàn giao',
  'Đà Nẵng nhà ở xã hội', 'Đà Nẵng đấu giá đất', 'Đà Nẵng khởi công khu dân cư', 'Đà Nẵng cấp giấy phép xây dựng nhà ở'];
export const newsUrl = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:45d')}&hl=vi&gl=VN&ceid=VN:vi`;
export function parseRss(xml) {
  return [...String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, b]) => {
    const tag = t => decode((b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || '');
    const title = tag('title'), source = tag('source');
    return { title: source && title.endsWith(' - ' + source) ? title.slice(0, -(source.length + 3)) : title, url: tag('link'), source, published: tag('pubDate') };
  }).filter(i => i.title && /^https?:\/\//.test(i.url));
}
const DN_AREA = /(đà nẵng|hội an|điện bàn|hòa vang|liên chiểu|cẩm lệ|sơn trà|ngũ hành sơn|hải châu|thanh khê|hòa xuân|hòa khánh|hòa quý|hòa minh|an hải|tam kỳ|duy xuyên|đại lộc)/i;
const SIGNALS = [[/tái định cư|tđc/i, 3, 'Tái định cư'], [/giao đất|bàn giao (đất|lô|nền)/i, 3, 'Giao đất'], [/bàn giao/i, 2, 'Bàn giao'], [/khu dân cư|kdc/i, 2, 'Khu dân cư'],
  [/khu đô thị/i, 2, 'Khu đô thị'], [/nhà ở xã hội/i, 2, 'Nhà ở xã hội'], [/đấu giá (quyền sử dụng )?đất|lô đất/i, 2, 'Đấu giá đất'], [/cấp (giấy )?phép xây dựng/i, 2, 'Cấp phép xây dựng'],
  [/khởi công|động thổ/i, 1, 'Khởi công'], [/phân lô|nền đất/i, 1, 'Phân lô']];
const NOISE = /(khởi tố|bắt giữ|lừa đảo|tai nạn|cháy|truy nã|xét xử|hà nội|tp\.? ?hcm|hồ chí minh|bắc ninh|hải phòng|cần thơ|nghệ an|khánh hòa)/i;
// Tên khu trong tiêu đề tin: chỉ nhận TÊN RIÊNG (viết hoa, "số 3"…), không lấy số tiền, diện tích hay cả câu. Không có tên → '' (không cắm bản đồ bừa).
const W = String.raw`\p{Lu}[\p{L}\d]*`, B = String.raw`(?<![\p{L}\d])`;
const PROPER = String.raw`(?:Đại học )?${W}(?: (?:(?:cầu|sông|hồ|bến) )?${W})*`;
const AT = String.raw`(?:tại|ở) (?:(?:xã|phường|thôn) )?(?!Đà Nẵng|TP|Thành phố)${PROPER}`;
const KIND = '(?:[Tt]ái định cư|[Dd]ân cư|[Đđ]ô thị|[Cc]hung cư|TĐC|KDC)', DESC = '(?: (?:quốc tế|kiểu mẫu|hỗn hợp|sinh thái|mới))*';
const PLACES = [
  `${B}[Kk]hu ${KIND}${DESC}(?: số \\d+)? (?!Đà Nẵng)${PROPER}(?: ${AT})?`, `${B}[Kk]hu ${KIND}${DESC}(?: số \\d+)?(?: ${AT})`, `${B}[Kk]hu ${KIND}${DESC} số \\d+`,
  `${B}[Tt]ái định cư (?!Đà Nẵng)${PROPER}`, `${B}[Nn]hà ở xã hội (?!Đà Nẵng|Chung cư)${PROPER}`, `${B}(?:[Pp]hường|[Xx]ã|thôn) ${PROPER}`, `(?<=${B}(?:tại|ở) )(?!Đà Nẵng|TP|Thành phố|Khu|Dự)${PROPER}`,
].map(s => new RegExp(s, 'u'));
export function newsPlace(title) {
  const t = strip(title);
  for (const re of PLACES) { const m = t.match(re); if (m) return m[0].trim(); }
  return '';
}
export function newsSignal(item) {
  const t = strip(item.title);
  if (!DN_AREA.test(t) || NOISE.test(t)) return null;
  let score = 0; const tags = [];
  for (const [re, w, tag] of SIGNALS) if (re.test(t)) { score += w; tags.push(tag); }
  if (score < 2) return null;
  const place = newsPlace(t);
  const qty = (t.match(/(\d[\d.,]*)\s*(lô|căn|hộ|nền|ha)(?=[\s,.;:)]|$)/i) || []);
  return { score, tags, place: place.trim(), qty: qty[0] || '' };
}

// ---- Săn doanh nghiệp mới thành lập (trang danh sách công khai theo tỉnh) ----
export function parseBusinessList(html) {
  const out = [];
  for (const raw of String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').split('class="company-name"').slice(1)) {
    const blk = raw.split(/<!--\s*\/\.company-item|class="pagination|<\/ul>/)[0];   // không đọc lan sang thanh bên (ngày cập nhật trang)
    const url = (blk.match(/href="(https:\/\/infodoanhnghiep\.com\/thong-tin\/[^"]+)"/) || [])[1];
    const text = decode(blk.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
    const name = decode((blk.match(/title="([^"]+)"/) || [])[1] || '');
    const mst = (text.match(/Mã số thuế:\s*([0-9-]{10,14})/) || [])[1];
    const date = (text.match(/(\d{2})\/(\d{2})\/(\d{4})/) || []);
    const address = decode((blk.match(/Địa chỉ:\s*([^<]+)/) || [])[1] || '').replace(/\s+/g, ' ').trim();
    if (!name || !mst || !url) continue;
    out.push({ name, mst, url, address, ward: wardOf(address), founded: date[0] ? `${date[3]}-${date[2]}-${date[1]}` : null, branch: mst.includes('-') });
  }
  return out;
}
export const wardOf = addr => ((strip(addr).match(/((?:Phường|Xã|Đặc khu) [^,]+)/) || [])[1] || '').trim();
export function parseIndustry(html) {
  const text = decode(String(html || '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  const m = text.match(/(\d{4})\s+([^()]{3,120}?)\s*\(Ngành chính\)/);
  return m ? { code: m[1], name: m[2].trim() } : null;
}
// Ngành dễ cần mạng/camera ngay khi mở → ưu tiên lên đầu
export function businessPriority(b) {
  const k = toKey((b.industry?.name || '') + ' ' + b.name);
  if (/(nha hang|an uong|cafe|ca phe|khach san|luu tru|homestay|spa|lam dep|ban le|cua hang|sieu thi|phong kham|giao duc|dao tao|van phong|phan mem|cong nghe)/.test(k)) return 2;
  if (/(xay dung|bat dong san|tu van|thuong mai|dich vu)/.test(k)) return 1;
  return 0;
}

// ---- Chiến dịch tự học: xếp hạng mẫu tin và khung giờ ----
// Cận dưới Wilson 90%: mẫu ít tin không được xếp trên mẫu nhiều tin chỉ vì may mắn
export function wilson(k, n, z = 1.645) {
  if (!n) return 0;
  const p = k / n, d = 1 + z * z / n;
  return Math.max(0, (p + z * z / (2 * n) - z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d);
}
export const hourVN = iso => (new Date(Date.parse(iso) + 7 * 3600e3)).getUTCHours();
export const SLOTS = [[7, 9, '7–9h'], [9, 11, '9–11h'], [11, 14, '11–14h'], [14, 17, '14–17h'], [17, 20, '17–20h'], [20, 24, '20–24h']];
export function learnStats(camps, replies, minSent = 30) {
  const by = (key) => {
    const m = new Map();
    for (const c of camps) {
      const k = key(c); if (!k) continue;
      const r = m.get(k) || { key: k, campaigns: 0, sent: 0, replies: 0, positive: 0, won: 0, tools: new Set(), owners: new Set() };
      const rp = replies.get(c.id) || { replies: 0, positive: 0, won: 0 };
      r.campaigns++; r.sent += c.sent_success || 0; r.replies += rp.replies; r.positive += rp.positive; r.won += rp.won; r.tools.add(c.tool); r.owners.add(c.owner_id);
      m.set(k, r);
    }
    return [...m.values()].map(r => ({ ...r, tools: [...r.tools], owners: r.owners.size, rate: r.sent ? r.replies / r.sent : 0, score: wilson(r.replies, r.sent), enough: r.sent >= minSent }))
      .sort((a, b) => (b.enough - a.enough) || b.score - a.score || b.sent - a.sent);
  };
  const templates = by(c => (c.template_name || '').trim() || null);
  const slots = by(c => { const h = hourVN(c.started_at); return (SLOTS.find(([a, b]) => h >= a && h < b) || [])[2] || null; });
  const winner = templates.find(t => t.enough) || null;
  const challenger = templates.find(t => t !== winner && !t.enough) || templates.find(t => t !== winner) || null;
  return { templates, slots, winner, challenger, bestSlot: slots.find(s => s.enough) || null };
}

// ---- Link giới thiệu ----
export const cleanPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
export const leadLink = (origin, code) => `${origin.replace(/\/$/, '')}/gt.html?c=${code}`;

// Gom ô vệ tinh 200 m liền nhau thành cụm (khu)
export function clusterCells(cells, maxKm = 0.45) {
  const out = [];
  for (const c of [...cells].sort((a, b) => b.change - a.change)) {
    const g = out.find(k => Math.hypot((k.lat - c.lat) * 111, (k.lng - c.lng) * 107) < maxKm + Math.sqrt(k.cells.length) * 0.12);
    if (g) { g.cells.push(c); const m = g.cells.length; g.lat += (c.lat - g.lat) / m; g.lng += (c.lng - g.lng) / m; g.change = Math.max(g.change, c.change); }
    else out.push({ lat: c.lat, lng: c.lng, change: c.change, cells: [c] });
  }
  return out.map(g => ({ ...g, id: 'cl-' + g.lat.toFixed(3) + '-' + g.lng.toFixed(3), ha: g.cells.length * 4 })).sort((a, b) => b.cells.length - a.cells.length);
}


// ---- Tra Google Maps cho doanh nghiệp mới (qua GM Scanner trên máy nhân viên) ----
// Tên thương mại: bỏ loại hình DN và cụm chung chung để tìm trên Maps ("CÔNG TY TNHH PALLET BEER" → "PALLET BEER")
const LEGALP = ['chi nhanh', 'van phong dai dien', 'dia diem kinh doanh', 'cong ty', 'cty', 'tnhh', 'trach nhiem huu han', 'co phan', 'cp', 'mtv', 'mot thanh vien', '1 thanh vien',
  'hai thanh vien tro len', 'hai thanh vien', '2 thanh vien', 'doanh nghiep tu nhan', 'dntn', 'hop tac xa', 'htx', 'ho kinh doanh', 'tap doan'];
const GENP = ['thuong mai', 'dich vu', 'tm', 'dv', 'tmdv', 'san xuat', 'xuat nhap khau', 'xnk', 'dau tu', 'phat trien', 'tu van', 'giai phap', 'cong nghe', 'ky thuat', 'xay dung',
  'va', 'viet nam', 'vn', 'da nang', 'quoc te', 'group'].sort((a, b) => b.length - a.length);
const words = s => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
function dropPhrases(w, list) {
  const k = w.map(toKey), keep = w.map(() => true);
  for (let i = 0; i < w.length; i++) for (const p of list) { const n = p.split(' ').length; if (k.slice(i, i + n).join(' ') === p) { for (let j = i; j < i + n; j++) keep[j] = false; break; } }
  return w.filter((_, i) => keep[i]);
}
// Từ khóa tên thương mại, GIỮ DẤU ("CÔNG TY TNHH THƯƠNG MẠI NGUYÊN YÊN" → ["nguyên","yên"])
export function coreWords(name) {
  const base = dropPhrases(words(String(name || '').split(/\s+-\s+/)[0]), [...LEGALP].sort((a, b) => b.length - a.length));
  const core = dropPhrases(base, GENP);
  return core.join('').length >= 3 ? core : base;
}
export const coreName = name => coreWords(name).join(' ');
// So từng tiếng có dấu: gom dấu thanh ra cuối để "hoà" = "hòa"; "nguyên" ≠ "nguyễn"
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;
const syll = w => { const d = w.normalize('NFD'); return d.replace(TONES, '').normalize('NFC') + ((d.match(TONES) || [''])[0]); };
const hasMarks = s => /[\u0300-\u036f]/.test(String(s).normalize('NFD')) || /đ/i.test(s);
// "Số 12 Nguyễn Sinh Sắc, Phường…" → { no: '12', street: 'nguyen sinh sac' }. Thửa/lô/tổ/thôn không có số nhà → null
export function houseAddr(text) {
  for (const seg of String(text || '').normalize('NFC').replace(/((?:số(?:\s*nhà)?|sn)\s*:?\s*[\dk][\w/-]*)\s*,\s*(?=đường|đ\.|phố|\p{Lu})/iu, '$1 ').replace(/^\s*(k?\d[\w/-]*)\s*,\s*/iu, '$1 ').split(',')) {
    const m = seg.trim().match(/^(?:(?:số\s*nhà|số|sn)\s*:?\s*)?(k?\d+[a-z]?(?:\s*[/-]\s*\d+[a-z]?)*)\s+(.+)$/iu);
    if (!m) continue;
    const street = toKey(m[2]).replace(/^(duong|pho|d)[. ]+(?=\S)/, '').replace(/^\.\s*/, '').split(/\/(?=\d+ )/)[0].replace(/[^a-z0-9/]+/g, ' ').trim();
    if (street.length < 3 || /^(to|thon|khu|lo|thua|tang|ap|xom|khoi|block|toa|kdc)\b/.test(street)) continue;
    return { no: m[1].toLowerCase().replace(/\s+/g, '').replace(/^0+(?=\d)/, ''), street };
  }
  return null;
}
const areaKey = s => toKey(s).replace(/^(phuong|xa|dac khu)\s+/, '').replace(/\s+\d{4,6}$/, '').trim();
// Nhận địa điểm khi: (1) đúng trọn tên VÀ cùng đường/phường; hoặc (2) đúng số nhà + tên đường + phường (biển hiệu thường khác tên đăng ký);
// Giống một phần tên, hoặc đúng tên nhưng khác khu vực thì KHÔNG nhận: dễ lấy nhầm SĐT đơn vị khác.
export function mapsMatch(item, place) {
  if (!place?.name) return { score: 0, level: 'none' };
  const addr = toKey(place.address), keys = (PROVINCE_BY[item.province || 'Da-Nang'] || PROVINCE_BY['Da-Nang']).keys;
  if (!keys.some(k => new RegExp('(^|[^a-z])' + k + '([^a-z]|$)').test(addr))) return { score: 0, level: 'none', far: true };   // khác tỉnh hoặc không có địa chỉ để đối chiếu
  const want = coreWords(item.title || item.name), got = words(place.name);
  const strict = hasMarks(place.name);                 // tên Maps có dấu → so cả dấu; tên Maps không dấu (tiếng Anh) → so không dấu
  const eq = (a, b) => strict ? syll(a) === syll(b) : toKey(a) === toKey(b);
  let j = 0, n = 0;
  for (const w of want) { const k = got.findIndex((x, i) => i >= j && eq(w, x)); if (k >= 0) { n++; j = k + 1; } }
  const hit = want.length ? n / want.length : 0, score = Math.round(hit * 100) / 100;
  const ward = areaKey(item.ward), sameWard = !!ward && String(place.address || '').split(',').some(x => areaKey(x) === ward);
  const a = houseAddr(item.place), b = houseAddr(place.address);
  const sameStreet = !!a && !!b && a.street === b.street, sameHouse = sameStreet && a.no === b.no && sameWard;
  if (hit >= 0.99 && (sameWard || sameStreet)) return { score, level: 'high' };
  // Cao ốc/chung cư nhiều đơn vị chung số nhà: SĐT trên Maps thường là của tòa nhà, không phải của DN
  const shared = /(^|[^a-z])(tang|lau|toa nha|toa|can ho|chung cu|building|tower|plaza)([^a-z]|$)/.test(toKey(item.place));
  if (sameHouse && !shared && !/vĩnh viễn/i.test(place.status || '')) return { score, level: 'addr' };
  return { score, level: 'none' };
}
export const MATCH_LABEL = { high: 'Khớp chắc', addr: 'Đúng địa chỉ', medium: 'Khớp tên', low: 'Gần đúng', none: 'Không thấy' };

// Các kênh hiển thị trên VP 3D. Trưởng phòng bật/tắt được 3 kênh tự động; 4 kênh của nhân sự (view) chỉ báo trạng thái, trạm luôn hiện. "effect" nói rõ tắt thì điều gì dừng thật.
export const CHANNELS = [
  { key: 'business', icon: '🏢', name: 'Doanh nghiệp mới', color: '#a78bfa', effect: 'Tắt: dừng lịch quét toàn quốc 8h/14h và tự tra Maps' },
  { key: 'radar', icon: '📡', name: 'Radar nhà mới', color: '#38bdf8', effect: 'Tắt: dừng tự lấy tin dự án/khu dân cư mới (6 giờ/lần, 8h–23h)' },
  { key: 'partners', icon: '🤝', name: 'Đối tác & link', color: '#facc15', effect: 'Tắt: link/QR giới thiệu tạm ngưng nhận khách' },
  { key: 'maps', icon: '🗺', name: 'Google Maps', color: '#34d399', effect: 'Tự báo theo máy GM Scanner đang kết nối', view: true },
  { key: 'import', icon: '📥', name: 'Nạp data', color: '#60a5fa', effect: 'Tự báo theo chiến dịch nạp data hôm nay', view: true },
  { key: 'chotcare', icon: '💬', name: 'Chốt Care', color: '#fb923c', effect: 'Tự báo theo máy kết nối và chiến dịch hôm nay', view: true },
  { key: 'topzalo', icon: '📨', name: 'Top Zalo', color: '#22d3ee', effect: 'Tự báo theo máy đồng bộ và chiến dịch hôm nay', view: true },
];
// Trạng thái THẬT của từng kênh (nhãn BẬT/TẮT):
// · 3 kênh tự động (business, radar, partners): theo công tắc của Trưởng phòng, vì công tắc này dừng/chạy kênh thật.
// · 4 kênh của nhân sự (view): theo máy đang kết nối và chiến dịch hôm nay.
// · note = dòng chữ ngắn dưới trạm 3D. busy = số người đang chạy từng trạm lúc này (linksOf). Thanh công cụ và trạm 3D dùng CHUNG kết quả này.
export function channelStates(off = [], office = {}, chan = {}, busy = {}) {
  const offs = new Set(off), desks = office.desks || [], camps = office.campaigns || [];
  const machines = f => desks.filter(d => d.device?.online && f(d.device)).length;
  const count = f => camps.filter(f).length;
  const real = (key, sub, m, c, detail) => { const b = busy[key] || 0, on = !!(b || m || c);
    return { on, detail, note: b ? `${b} người ${sub}` : m ? `${m} máy sẵn sàng` : c ? `${c} chiến dịch hôm nay` : 'đang tắt' }; };
  const scanners = machines(() => true), ccM = machines(d => d.tool === 'chot_care'), ccC = count(c => c.tool === 'chot_care');
  const tzM = desks.filter(d => d.watch?.online).length, tzC = count(c => c.tool === 'top_zalo'), imp = count(c => c.source === 'import');
  const live = {
    maps: real('maps', 'đang quét', scanners, 0, `${scanners} máy GM Scanner đang kết nối`),
    import: real('import', 'đang chạy', 0, imp, `${imp} chiến dịch nạp data hôm nay`),
    chotcare: real('chotcare', 'đang gửi', ccM, ccC, `${ccM} máy dùng Chốt Care đang kết nối · ${ccC} chiến dịch hôm nay`),
    topzalo: real('topzalo', 'đang gửi', tzM, tzC, `${tzM} máy đồng bộ Top Zalo đang kết nối · ${tzC} chiến dịch hôm nay`),
  };
  const auto = {
    business: `${chan.biz?.crawled || 0} doanh nghiệp mới hôm nay`,
    radar: `${chan.radar?.today || 0} tin mới hôm nay` + (chan.radar?.at ? ` · lấy tin lần cuối ${new Date(chan.radar.at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}` : ''),
    partners: `${chan.partners?.active || 0} link đang mở · ${chan.partners?.leads || 0} khách hôm nay`,
  };
  return Object.fromEntries(CHANNELS.map(c => [c.key, c.view ? live[c.key] : { on: !offs.has(c.key), detail: auto[c.key] }]));
}
