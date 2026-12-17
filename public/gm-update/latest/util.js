// Hàm tiện ích dùng chung.

export function stripAccents(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

export function norm(s) {
  return stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function slug(s) {
  return norm(s).replace(/\s+/g, '-');
}

export function wardShortName(name) {
  return String(name || '').replace(/^(Phường|Xã|Đặc khu)\s+/i, '').trim();
}

const PROVINCE_ABBR = {
  'Hà Nội': 'HN', 'Hồ Chí Minh': 'HCM', 'Đà Nẵng': 'DN', 'Hải Phòng': 'HP', 'Cần Thơ': 'CT', 'Huế': 'Hue',
};

export function provinceAbbr(short) {
  if (PROVINCE_ABBR[short]) return PROVINCE_ABBR[short];
  return stripAccents(short).split(/\s+/).map(w => w[0].toUpperCase() + w.slice(1)).join('');
}

// Lấy ID ổn định của địa điểm từ link Google Maps.
export function placeIdFromHref(href) {
  const s = decodeURIComponent(href || '');
  const ftid = s.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  if (ftid) return ftid[1].toLowerCase();
  const pid = s.match(/!19s(ChIJ[\w-]+)/);
  if (pid) return pid[1];
  return s.split('?')[0];
}

// Link ngắn, mở thẳng địa điểm (ngắn hơn 255 ký tự để dùng được trong Excel).
export function shortLink(href) {
  const s = decodeURIComponent(href || '');
  const pid = s.match(/!19s(ChIJ[\w-]+)/);
  if (pid) return 'https://www.google.com/maps/place/?q=place_id:' + pid[1];
  const ftid = s.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  if (ftid) return 'https://www.google.com/maps?ftid=' + ftid[1];
  return (href || '').split('?')[0];
}

const PRIVATE_USE = /[-]/g;
export function clean(s) {
  return String(s || '').replace(PRIVATE_USE, '').replace(/\s+/g, ' ').trim();
}

export function statusFromText(text) {
  const t = String(text || '').toLowerCase();
  if (/đóng cửa vĩnh viễn|permanently closed/.test(t)) return 'Đóng cửa vĩnh viễn';
  if (/tạm thời đóng cửa|tạm đóng cửa|temporarily closed/.test(t)) return 'Tạm thời đóng cửa';
  return 'Đang hoạt động';
}

const PHONE_RE = /(?:\+84|\b0)(?:[\s.]?\d){8,10}\b/;
export function findPhone(text) {
  const m = String(text || '').replace(PRIVATE_USE, ' ').match(PHONE_RE);
  return m ? m[0].trim() : '';
}

// Tách dữ liệu từ thẻ kết quả trong danh sách (dùng cho chế độ Nhanh và làm dự phòng).
export function parseCard(cardText, name) {
  const raw = String(cardText || '');
  const lines = raw.split('\n').map(clean).filter(l => l && l !== clean(name));
  let category = '', address = '';
  for (const l of lines) {
    if (/^\d[,.]\d/.test(l) || /đánh giá|reviews?/i.test(l)) continue;
    if (/(mở cửa|đóng cửa|sắp|open|close|24 giờ)/i.test(l)) continue;
    if (/được tài trợ|sponsored/i.test(l)) continue;
    if (l.includes('·')) {
      const parts = l.split('·').map(clean).filter(Boolean);
      category = parts[0] || '';
      address = parts.slice(1).join(', ');
      break;
    }
  }
  return { category, address, phone: findPhone(raw), status: statusFromText(raw) };
}

export function wardMatches(address, wardName) {
  const a = norm(address);
  const w = norm(wardShortName(wardName));
  if (!a || !w) return false;
  return (' ' + a + ' ').includes(' ' + w + ' ');
}

// Địa chỉ có nằm trên tuyến đường không (quét theo đường). Tên đường phải đứng sau số nhà / kiệt / "đường",
// để "Núi Thành" trong "..., xã Núi Thành" không bị tính là đường Núi Thành.
export function onStreet(address, street) {
  const a = norm(address), s = norm(street);
  if (!a || !s) return false;
  const re = new RegExp(`(^|\\s)(\\S*\\d\\S*|duong|pho|kiet|hem|ngo|ngach|so)\\s+${s.replace(/\s+/g, '\\s+')}(\\s|$)`);
  return re.test(a);
}

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export const rand = (min, max) => min + Math.random() * Math.max(0, max - min);

// Tọa độ chính xác của địa điểm, lấy từ đường link Google Maps (!3d<vĩ độ>!4d<kinh độ>).
export function latLngFromHref(href) {
  const m = decodeURIComponent(String(href || '')).match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}

// Địa điểm có đúng ngành đang tìm không (so với danh mục + tên trên Google Maps).
// Google hay chen kết quả "liên quan" khác ngành, cột này giúp lọc lại. Đây là gợi ý theo chữ,
// nên vẫn có thể có vài trường hợp ngoại lệ.
const GENERIC = new Set(['quan', 'tiem', 'cua', 'hang', 'cong', 'ty', 'dich', 'vu', 'co', 'so', 'shop', 'store',
  'dai', 'ly', 'trung', 'tam', 'van', 'phong', 'cua hang', 'nha', 'cho', 'va', 'and', 'the']);
export function keywordMatches(terms, category, name) {
  const text = ' ' + norm(`${category || ''} ${name || ''}`) + ' ';
  for (const term of terms || []) {
    const t = norm(term);
    if (!t) continue;
    if (text.includes(' ' + t + ' ') || text.includes(t)) return true;
    const core = t.split(' ').filter(w => w && !GENERIC.has(w));
    if (!core.length) continue;
    const hit = core.filter(w => text.includes(' ' + w + ' ')).length;
    if (hit / core.length >= 0.5) return true;
  }
  return false;
}
