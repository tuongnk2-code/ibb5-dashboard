// AI gợi ý trả lời cho KHTN / đối tác vừa phản hồi tin Zalo. Chỉ SOẠN SẴN để người duyệt gửi, không tự gửi.
// Giá lấy từ API công khai của FPT (cùng nguồn tab "Tra cứu giá"), hoa hồng lấy từ outreach_settings.
import { askAI } from './_assistantAI.js';

const FPT = 'https://apis.fpt.vn/ecp/public';
const DA_NANG = 511;
const KEEP = new Set(['Internet', 'FPT Camera', 'FPT Play', 'AP', 'Ultrafast', 'Hyperfast']);
let priceCache = { at: 0, list: null };

async function fpt(path, body) {
  const r = await fetch(FPT + path, { method: 'POST', headers: { 'content-type': 'application/json', 'client-id': 'fptvn' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const j = await r.json();
  if (!r.ok || j.success === false) throw Error('Bảng giá FPT chưa phản hồi.');
  return j.data;
}

export function compactPackages(items) {
  return (items || []).filter(p => KEEP.has(p.type_name) && p.price && Number.isFinite(p.price.price)).map(p => ({
    loai: p.type_name, goi: p.name, gia_thang: p.price.price, gia_tu_den: p.price.max_price > p.price.min_price ? [p.price.min_price, p.price.max_price] : undefined,
    uu_dai: String(p.tagline || '').slice(0, 120), mo_ta: String(p.card_description || '').split('\n').slice(0, 4).join('; ').slice(0, 260),
  }));
}

export async function packagesDaNang() {
  if (priceCache.list && Date.now() - priceCache.at < 6 * 3600e3) return priceCache.list;
  const wards = await fpt('/v1/locations/wards/list', { location_id: DA_NANG });
  const ward = (wards || [])[0];
  const list = compactPackages(await fpt('/v1.1/packages/list', { page_size: 100, location: { province_id: DA_NANG, ward_id: ward.id } }));
  if (!list.length) throw Error('Bảng giá FPT trống.');
  priceCache = { at: Date.now(), list };
  return list;
}

export const suggestSchema = { type: 'object', additionalProperties: false, required: ['intent', 'reply', 'package', 'next_step'], properties: {
  intent: { type: 'string', enum: ['quan_tam', 'hoi_gia', 'hoi_hoa_hong', 'can_tu_van_truc_tiep', 'khong_quan_tam', 'khac'] },
  reply: { type: 'string' }, package: { type: 'string' }, next_step: { type: 'string' } } };

export const INTENT_TEXT = { quan_tam: 'Quan tâm', hoi_gia: 'Hỏi giá', hoi_hoa_hong: 'Hỏi hoa hồng', can_tu_van_truc_tiep: 'Cần tư vấn trực tiếp', khong_quan_tam: 'Không quan tâm', khac: 'Khác' };

const INSTRUCTIONS = `Bạn là nhân viên kinh doanh FPT Telecom (phòng IBB5, Đà Nẵng) đang trả lời tin Zalo của một cơ sở kinh doanh vừa phản hồi tin nhắn giới thiệu.
- Viết câu trả lời Zalo tiếng Việt tự nhiên, lịch sự, xưng "em", gọi "anh/chị", tối đa 5 câu, không dùng markdown.
- Nhóm "customer" (KHTN): dựa vào ngành nghề/mô hình và câu khách hỏi, chọn 1–2 gói phù hợp nhất trong danh sách gói (ví dụ quán ăn/cà phê cần Wi-Fi mạnh cho khách + camera; nhà trọ/khách sạn cần Wi-Fi phủ nhiều phòng). Chỉ dùng đúng tên gói và giá tháng trong danh sách; ghi rõ giá là cước tháng tham khảo, ưu đãi cụ thể theo địa chỉ lắp đặt.
- Nhóm "partner" (đối tác giới thiệu): mời hợp tác giới thiệu khách lắp FPT, nêu đúng mức hoa hồng trong chính sách; không hứa thêm điều gì ngoài chính sách.
- Không bịa giá, khuyến mãi, quà tặng, thời gian lắp hay điều khoản không có trong dữ liệu. Câu nào không có dữ liệu thì nói em kiểm tra và báo lại.
- Nếu khách từ chối/không quan tâm: cảm ơn ngắn gọn, không nài ép.
- Luôn kết thúc bằng 1 câu hỏi để chốt bước tiếp (địa chỉ lắp đặt để khảo sát, thời gian tiện gọi điện, số lượng thiết bị dùng...).
Trả về: intent; reply (tin nhắn gửi khách); package (gói/chính sách đề xuất, ngắn); next_step (việc nhân viên nên làm tiếp, 1 câu).`;

export async function suggestReply(contact, segment, commission, packages) {
  const input = {
    nhom: segment, ten_co_so: contact.name || '', nganh: contact.category || '', mo_hinh: contact.model || '', goi_y_he_thong: contact.offer || '',
    dia_chi: contact.address || '', khach_tra_loi: String(contact.reply_text || '').slice(0, 800),
    chinh_sach_hoa_hong: segment === 'partner' ? commission : undefined,
    danh_sach_goi: segment === 'partner' ? packages.filter(p => p.loai === 'Internet').slice(0, 12) : packages,
  };
  const r = await askAI({ instructions: INSTRUCTIONS, input, schema: suggestSchema, schemaName: 'outreach_reply', maxTokens: 700 });
  return {
    ai_intent: Object.hasOwn(INTENT_TEXT, r.intent) ? r.intent : 'khac',
    ai_reply: String(r.reply || '').slice(0, 1500), ai_package: String(r.package || '').slice(0, 300), ai_next: String(r.next_step || '').slice(0, 300),
  };
}
