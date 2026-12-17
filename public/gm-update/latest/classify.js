// Agent Phân loại (bản luật, miễn phí, chạy ngay trên máy).
// Chia mỗi địa điểm vào 1 trong 3 nhóm để Digital Worker gửi đúng kịch bản:
//   partner  – Đối tác giới thiệu: nơi bán / lắp / môi giới liên quan Internet, Camera, nhà ở → mời làm đại lý giới thiệu khách.
//   customer – KHTN: gắn MÔ HÌNH kinh doanh + gợi ý NHÓM DỊCH VỤ FPT phù hợp (không ghi giá: giá lấy từ Tra cứu giá).
//   exclude  – Loại: đã đóng cửa, chuỗi lớn / cơ quan / đối thủ, … (không gửi).
// Kèm cờ zalo: có SĐT di động (Zalo cá nhân dùng số di động) hay không.
import { norm } from './util.js';

const has = (text, words) => words.some(w => text.includes(' ' + w + ' '));
const list = (s) => s.split('|').map(x => norm(x)).filter(Boolean);

// Chuỗi lớn / doanh nghiệp có IT riêng / đối thủ / chính FPT → không chào mời
const EXCLUDE_BRANDS = list('highlands|starbucks|phuc long|the coffee house|katinat|circle k|familymart|gs25|7 eleven|ministop|winmart|bach hoa xanh|co op|coopmart|lotte|aeon|big c|go!|mm mega|the gioi di dong|dien may xanh|fpt shop|fpt telecom|fpt|viettel|vnpt|mobifone|vinaphone|pharmacity|long chau|an khang|guardian|watsons|kfc|lotteria|jollibee|mcdonald|pizza hut|domino|vietcombank|vietinbank|bidv|agribank|techcombank|vpbank|mb bank|acb|sacombank|tpbank|shb|hdbank|ocb|vib|scb|seabank|petrolimex|pvoil');
// Cơ quan, công cộng, tôn giáo, y tế lớn → loại
const EXCLUDE_TYPES = list('ngan hang|atm|uy ban|ubnd|cong an|tram y te|benh vien|truong dai hoc|truong cao dang|truong thpt|truong thcs|truong tieu hoc|co quan|so |chua|nha tho|thanh that|dinh|mieu|lang|cong vien|nghia trang|ben xe|san bay|ga |cay xang|tram xang|buu dien|toa an|vien kiem sat|kho bac|chi cuc|tram thu phi');

// Đối tác giới thiệu khách: liên quan Internet / Camera / nhà ở / điện – điện tử
const PARTNER = [
  ['Cửa hàng điện thoại – sim', 'cua hang dien thoai|dien thoai di dong|sim the|phu kien dien thoai|sua dien thoai'],
  ['Điện máy – máy tính', 'dien may|may tinh|laptop|linh kien may tinh|sua may tinh|thiet bi van phong|may in|sua chua dien tu|dien tu'],
  ['Lắp đặt camera – an ninh', 'camera|an ninh|bao dong|thiet bi an ninh|khoa thong minh|cong tu dong'],
  ['Điện nước – thợ điện', 'tho dien|dien nuoc|dien dan dung|thiet bi dien|lap dat dien|dien lanh|sua dieu hoa|may lanh'],
  ['Môi giới – bất động sản', 'bat dong san|moi gioi|nha dat|can ho cho thue|cho thue nha|san giao dich'],
  ['Xây dựng – nội thất', 'xay dung|thau xay dung|noi that|thiet ke nha|sua nha|vat lieu xay dung|nhom kinh'],
  ['Viễn thông – mạng', 'lap dat mang|wifi|internet|thiet bi mang|vien thong'],
];

// KHTN: mô hình → nhóm dịch vụ FPT gợi ý (tên dịch vụ, không ghi giá)
const CUSTOMER = [
  ['Ăn uống', 'quan ca phe|ca phe|cafe|coffee|tra sua|quan an|nha hang|quan nhau|bia|bar|pub|lau|nuong|banh mi|tiem banh|kem|che|com|pho|bun|an vat|karaoke', 'WiFi cho khách + Camera'],
  ['Lưu trú – nhà trọ', 'khach san|nha nghi|homestay|hotel|motel|resort|nha tro|phong tro|can ho dich vu|ky tuc xa|villa', 'WiFi phủ nhiều phòng (Mesh) + Camera'],
  ['Làm đẹp – sức khỏe', 'spa|salon|toc|cat toc|nail|my vien|tham my|gym|the hinh|yoga|massage|phong kham|nha khoa|nha thuoc|thu y|vat ly tri lieu', 'WiFi cho khách + Camera'],
  ['Giáo dục', 'trung tam|day hoc|luyen thi|ngoai ngu|tieng anh|mam non|nha tre|lop hoc|day nghe|tin hoc', 'Internet ổn định + Camera lớp học'],
  ['Bán lẻ – cửa hàng', 'tap hoa|bach hoa|sieu thi|cua hang|shop|thoi trang|quan ao|giay dep|my pham|hoa|qua tang|van phong pham|nha sach|tiem vang|dong ho|me va be|do choi|trai cay|thuc pham', 'Internet + Camera chống trộm'],
  ['Văn phòng – doanh nghiệp', 'cong ty|van phong|ke toan|luat|tu van|dai ly|logistic|van chuyen|du lich|bao hiem', 'Internet doanh nghiệp'],
  ['Kho xưởng – sửa chữa', 'xuong|kho|garage|sua xe|rua xe|co khi|in an|det may|san xuat|che bien', 'Camera + Internet'],
];

const isMobile = (phone) => /^0[35789]\d{8}$/.test(String(phone || '').replace(/\D/g, '').replace(/^84/, '0'));

export function classifyPlace(p) {
  const text = ' ' + norm(`${p.category || ''} ${p.name || ''}`) + ' ';
  const cat = ' ' + norm(p.category || '') + ' ';
  const zalo = isMobile(p.phone);
  const out = (segment, model, offer, reason) => ({ segment, model, offer, reason, zalo });

  if (/vinh vien/.test(norm(p.status))) return out('exclude', '', '', 'Đã đóng cửa vĩnh viễn');
  if (EXCLUDE_BRANDS.some(b => text.includes(' ' + b + ' ') || text.startsWith(' ' + b))) return out('exclude', '', '', 'Chuỗi lớn / đối thủ / ngân hàng');
  if (has(cat, EXCLUDE_TYPES) || has(text, list('ubnd|uy ban nhan dan|cong an|benh vien'))) return out('exclude', '', '', 'Cơ quan / công cộng');

  for (const [model, words] of PARTNER) {
    if (has(text, list(words))) return out('partner', model, 'Mời làm đối tác giới thiệu khách', 'Ngành liên quan Internet / Camera / nhà ở');
  }
  for (const [model, words, offer] of CUSTOMER) {
    if (has(text, list(words))) return out('customer', model, offer, 'Theo danh mục / tên trên Google Maps');
  }
  return out('customer', 'Khác (cần xem lại)', 'Internet + Camera', 'Chưa rõ mô hình');
}

export const SEGMENT_TEXT = { partner: 'Đối tác giới thiệu', customer: 'KHTN', exclude: 'Loại' };
