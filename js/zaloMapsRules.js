// 🔒 BỘ QUY TẮC PHẢN HỒI KHÁCH – AI ZALO MAPS (anh Tường chốt 17/12/2026)
// KHÓA: không có nút sửa trên dashboard, không lệnh Telegram nào đổi được, máy nhân sự chỉ đọc quy tắc từ máy chủ.
// Chỉ Trưởng phòng quyết định thay đổi (sửa tại đây + hàm zm_sla_tick trong supabase/ai-zalo-maps-sla.sql, kiểm thử khớp nhau).
// Áp dụng toàn phòng: mọi nhân sự, mọi công cụ (Chốt Care, Top Zalo), mọi máy.
export const REPLY_RULES = Object.freeze({
  remind1: 5,     // phút: nhắc nhân sự lần 1 (Telegram của nhân sự)
  remind2: 10,    // phút: nhắc nhân sự lần 2
  escalate: 15,   // phút: báo Trưởng phòng + ghi nhật ký "quá 15p"
  tools: Object.freeze(['chot_care', 'top_zalo']),
  lockedBy: 'Trưởng phòng',
  since: '2026-12-17',
});
export const REPLY_RULES_LINES = Object.freeze([
  `Khách trả lời → đồng hồ bắt đầu chạy (Chốt Care và Top Zalo, mọi máy)`,
  `${REPLY_RULES.remind1} phút chưa xử lý → nhắc nhân sự lần 1`,
  `${REPLY_RULES.remind2} phút → nhắc nhân sự lần 2`,
  `${REPLY_RULES.escalate} phút → báo Trưởng phòng, ghi "quá ${REPLY_RULES.escalate}p"`,
  `Dừng nhắc khi nhân sự đã nhắn lại khách (Top Zalo tự nhận biết) hoặc gõ /xong <SĐT>`,
  `Tài khoản Top Zalo có tin chưa đọc lâu cũng nhắc theo đúng các mốc trên`,
]);

// ---- Đọc danh sách trò chuyện Top Zalo (chữ máy theo dõi đọc được trên màn hình) ----
const PHONE = /((?:\+?84|0)[35789](?:[ .]?\d){8})/;
const TIME = /^(vừa xong|vài giây|\d+\s*(giây|phút|giờ|ngày|tuần|tháng|năm)( trước)?|hôm qua|\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}(\/\d{2,4})?|t[2-7]|cn)$/i;
const BADGE = /^\d{1,2}\+?$/;
const UNIT = /^(giây|phút|giờ|ngày|tuần|tháng|năm)( trước)?$|^trước$/i;   // Top Zalo có bản tách "18" và "phút" thành 2 chữ rời
const ICONS = /[\ue000-\uf8ff]/g;   // ký hiệu icon của phông chữ (đã gửi, đã xem…), không phải nội dung tin
const OWN = /^bạn\s*:/i;
const EMPTY = /^(chưa có tin nhắn|đã gửi lời mời|bắt đầu trò chuyện)/i;
// Thông báo của Zalo "<Tên>-<SĐT> đã đồng ý kết bạn" (có khi bị cắt còn "… đã đồng", "… đã"): không phải tin khách nhắn.
// Phải có đúng tên + SĐT của chính khách đứng trước, để không bỏ sót tin thật như "đã nhận được em nhé".
const ACCEPTED = 'đã đồng ý kết bạn';
const isAccepted = s => { const x = String(s || '').replace(/(\.\.\.|…)$/, '').replace(/\s+/g, ' ').trim().toLowerCase(); return x.startsWith('đã') && (ACCEPTED.startsWith(x) || x.startsWith(ACCEPTED)); };
const normPhone = s => { let d = String(s).replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
export function minutesOf(t, now = new Date()) {
  const s = String(t || '').toLowerCase().trim();
  let m;
  if (/^(vừa xong|vài giây|\d+\s*giây)/.test(s)) return 0;
  if ((m = s.match(/^(\d+)\s*phút/))) return +m[1];
  if ((m = s.match(/^(\d+)\s*giờ/))) return +m[1] * 60;
  if ((m = s.match(/^(\d+)\s*ngày/))) return +m[1] * 1440;
  if ((m = s.match(/^(\d+)\s*(tuần|tháng|năm)/))) return +m[1] * 1440 * { 'tuần': 7, 'tháng': 30, 'năm': 365 }[m[2]];
  if ((m = s.match(/^(\d{1,2}):(\d{2})$/))) {   // giờ Việt Nam
    const vn = new Date(now.getTime() + 7 * 3600e3), cur = vn.getUTCHours() * 60 + vn.getUTCMinutes(), at = +m[1] * 60 + +m[2];
    return cur >= at ? cur - at : cur + 1440 - at;
  }
  return null;
}
// row = [chữ có SĐT, các chữ tiếp theo…] → { phone, name, preview, own, mins, unread }
export function parseTzRow(row, now = new Date()) {
  const texts = (Array.isArray(row) ? row : []).map(x => String(x || '').replace(ICONS, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8);
  if (!texts.length) return null;
  const m = texts[0].match(PHONE);
  const phone = m && normPhone(m[1]);
  if (!phone || texts[0].length > 400) return null;
  const name = texts[0].slice(0, m.index).replace(/[\s\-–:|]+$/, '').trim();
  let rest = texts[0].slice(m.index + m[1].length).replace(/^[\s\-–:|]+/, '');
  const raw = [...(rest ? [rest] : []), ...texts.slice(1)], parts = [];
  // Ghép lại thời gian bị tách rời: "18" + "phút" → "18 phút"; đơn vị đứng một mình thì bỏ, không bao giờ là tin của khách
  for (const p of raw) {
    if (!UNIT.test(p)) parts.push(p);
    else if (/^\d{1,3}$/.test(parts.at(-1) || '')) parts.push(parts.pop() + ' ' + p);
  }
  let preview = '', mins = null, unread = 0, own = false, system = isAccepted(rest);
  for (const p of parts) {
    if (PHONE.test(p) && normPhone((p.match(PHONE) || [])[1]) !== phone) break;   // sang dòng khách khác
    if (TIME.test(p)) { if (mins == null) mins = minutesOf(p, now); continue; }
    if (BADGE.test(p)) { unread = parseInt(p, 10); continue; }
    if (OWN.test(p)) own = true;   // "Bạn:" có thể là chữ rời, đứng trước hoặc sau phần còn lại của tin
    if (!preview || OWN.test(preview) && !preview.replace(OWN, '').trim()) {
      // dòng gộp: "<thời gian> <nội dung>" hoặc "<nội dung> <thời gian>"
      const tm = p.match(/(\d+\s*(?:giây|phút|giờ|ngày)|\d{1,2}:\d{2})\s*$/i);
      if (tm && tm.index > 0) { mins = mins ?? minutesOf(tm[1], now); preview = p.slice(0, tm.index).trim(); } else preview = p;
    }
  }
  if (!preview || EMPTY.test(preview)) return null;
  const lm = preview.match(PHONE);
  if (lm && normPhone(lm[1]) === phone && preview.slice(0, lm.index).replace(/[\s\-–:|]+$/, '').trim().toLowerCase() === name.toLowerCase() && isAccepted(preview.slice(lm.index + lm[1].length))) system = true;
  return { ...(system && !own ? { system: true } : {}), phone, name: name.slice(0, 80), preview: preview.replace(/^bạn\s*:\s*/i, '').slice(0, 1000), own, mins, unread };
}
// hai nội dung coi là một tin (bản xem trước có thể bị cắt "...")
export function sameText(a, b) {
  const k = s => String(s || '').replace(/(\.\.\.|…)$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const x = k(a), y = k(b);
  return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x));
}
