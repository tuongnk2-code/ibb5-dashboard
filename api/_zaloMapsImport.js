// AI Zalo Maps – nhân viên tự NẠP DATA (không qua quét Google Maps).
// Top Zalo: gửi file Excel/CSV danh sách vào bot Telegram TRƯỚC khi nạp vào Top Zalo.
//   → hệ thống đọc SĐT (+ tên nếu có cột tên), bỏ số đã có người khác trong phòng nhắn trong 60 ngày,
//     tạo chiến dịch "nạp data" của nhân viên đó, giữ chỗ các số trong sổ chung.
//   → có số bị bỏ thì gửi lại file đã lọc để nạp vào Top Zalo.
// Chốt Care: GM Scanner tự nhận chiến dịch nhân viên tạo tay trên Chốt Care (xem outreach.js trong extension).
import * as XLSX from 'xlsx';

import { gateCheck } from './_zaloMapsGate.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const toKey = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_PHONES = 5000;
const REGISTRY_DAYS = 60;

// Chuẩn hóa SĐT di động VN. Excel hay làm mất số 0 đầu (905123456) → tự thêm lại.
export function mobileOf(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2);
  if (d.length === 9 && /^[35789]/.test(d)) d = '0' + d;
  return /^0[35789]\d{8}$/.test(d) ? d : '';
}

// Đọc mọi sheet: tìm SĐT trong mọi ô; nếu có dòng tiêu đề chứa "tên"/"name" thì lấy tên ở cột đó.
export function extractContacts(buf) {
  const book = XLSX.read(buf, { type: 'buffer', cellDates: false, dense: true });
  const out = new Map();
  let landline = 0;
  for (const sn of book.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(book.Sheets[sn], { header: 1, raw: true, defval: '' });
    let nameCol = -1, textCol = -1;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || [];
      if (nameCol < 0 && i < 10) {
        const k = row.map(toKey);
        const hasPhoneHead = k.some(x => /(sdt|so dien thoai|dien thoai|phone|so dt)/.test(x));
        const ni = k.findIndex(x => /^(ho (va )?ten|ten( khach( hang)?| kh| cua hang| doanh nghiep)?|name|khach hang)$/.test(x.trim()));
        const ti = k.findIndex(x => /(noi dung|tin nhan|phan hoi|tra loi|message|ghi chu)/.test(x));
        if (hasPhoneHead && (ni >= 0 || ti >= 0)) { nameCol = ni; textCol = ti; continue; }
      }
      for (const cell of row) {
        for (const part of String(cell ?? '').split(/[,;/|\n]+|\s{2,}/)) {
          const p = mobileOf(part);
          if (p) { if (!out.has(p)) out.set(p, { phone: p, name: nameCol >= 0 ? str(row[nameCol], 200) : '', text: textCol >= 0 ? str(row[textCol], 1000) : '' }); }
          else if (/^0?2\d{9}$/.test(String(part).replace(/\D/g, ''))) landline++;
        }
      }
    }
  }
  return { contacts: [...out.values()], landline };
}

const segmentOf = name => (/doi tac|ctv|gioi thieu/.test(toKey(name)) ? 'partner' : 'customer');

// doc = message.document của Telegram; deps = { tg, tgText, tgFile, logEvent } từ _zaloMaps.js
export async function importTopZaloFile(admin, { pid, chatId, doc, caption }, deps) {
  const fileName = str(doc.file_name, 120) || 'danh-sach.xlsx';
  if (!/\.(xlsx|xls|csv)$/i.test(fileName)) return 'Chỉ nhận file Excel (.xlsx, .xls) hoặc .csv có cột số điện thoại.';
  if (doc.file_size > MAX_IMPORT_BYTES) return 'File lớn quá 10 MB. Hãy chia nhỏ danh sách rồi gửi lại.';
  const info = await deps.tg(admin, 'getFile', { file_id: doc.file_id });
  const buf = Buffer.from(await (await fetch(`https://api.telegram.org/file/bot${deps.token}/${info.file_path}`, { signal: AbortSignal.timeout(20000) })).arrayBuffer());
  let parsed;
  try { parsed = extractContacts(buf); } catch { return 'Không đọc được file này. Mở bằng Excel, lưu lại dạng .xlsx rồi gửi lại.'; }
  const all = parsed.contacts;
  if (!all.length) return `Không thấy số di động nào trong file ${fileName}.${parsed.landline ? ` (có ${parsed.landline} số bàn – Zalo không nhắn được)` : ''}`;
  if (all.length > MAX_IMPORT_PHONES) return `File có ${all.length} số, quá giới hạn ${MAX_IMPORT_PHONES} số một lần. Hãy chia nhỏ rồi gửi.`;

  const id = 'tz-' + Date.now();
  // Sổ liên hệ chung: số người khác đã nhắn trong 60 ngày → bỏ; số còn lại giữ chỗ cho nhân viên này
  // Bot Kiểm duyệt loại số trong trang tính số chặn trước, rồi mới giữ chỗ
  const gate = await gateCheck(admin, { pid, phones: all.map(c => c.phone), tool: 'top_zalo', source: 'import', stage: 'file',
    reserve: async list => checked(await admin.rpc('zm_reserve', { p_owner: pid, p_campaign: id, p_tool: 'top_zalo', p_phones: list, p_days: REGISTRY_DAYS, p_commit: true })) }, deps);
  if (!gate.ok) return `🛡 Bot Kiểm duyệt: CHƯA ĐẠT – ${gate.reason}. Chưa tạo chiến dịch, KHÔNG nạp file này vào Top Zalo. Gửi lại file sau ít phút.`;
  const ok = new Set(gate.allowed);
  const blocked = gate.others;
  const keep = all.filter(c => ok.has(c.phone));
  const byOwner = {};
  if (blocked.length) {
    const owners = checked(await admin.from('profiles').select('id,full_name').in('id', [...new Set(blocked.map(r => r.owner_id).filter(Boolean))]));
    for (const r of blocked) { const n = (owners.find(o => o.id === r.owner_id) || {}).full_name || 'người khác'; byOwner[n] = (byOwner[n] || 0) + 1; }
  }
  if (!keep.length && all.length !== blocked.length) return gate.line + ' Không tạo chiến dịch.';
  if (!keep.length) return `⚠️ Cả ${all.length} số trong file đều đã có người khác trong phòng nhắn trong 60 ngày (${Object.entries(byOwner).map(([n, c]) => `${n}: ${c}`).join(', ')}). Không tạo chiến dịch.`;

  const name = str(caption, 120) || fileName.replace(/\.(xlsx|xls|csv)$/i, '');
  const now = new Date().toISOString();
  checked(await admin.from('outreach_campaigns').insert({ id, cc_id: null, tool: 'top_zalo', source: 'import', owner_id: pid, name, segment: segmentOf(name),
    is_test: false, started_at: now, phones_count: keep.length, created_by: 'Nạp data qua Telegram', updated_at: now }));
  for (let i = 0; i < keep.length; i += 500) {
    checked(await admin.from('outreach_contacts').insert(keep.slice(i, i + 500).map(c => ({ campaign_id: id, phone: c.phone, name: c.name, status: 'sent', updated_at: now }))));
  }
  await deps.logEvent(admin, pid, 'import', `Nạp ${keep.length} số vào Top Zalo – ${name}`);

  const lines = [`📥 Đã nạp chiến dịch Top Zalo: ${name}`, `• ${keep.length} số được nhận và giữ chỗ cho bạn`];
  lines.push(gate.line);
  if (blocked.length) lines.push(`• Bỏ ${blocked.length} số đã có người khác nhắn trong 60 ngày (${Object.entries(byOwner).map(([n, c]) => `${n}: ${c}`).join(', ')})`);
  if (parsed.landline) lines.push(`• Bỏ qua ${parsed.landline} số bàn (Zalo không nhắn được)`);
  if (all.length > keep.length) {
    const sheet = XLSX.utils.aoa_to_sheet([['Số điện thoại', 'Tên'], ...keep.map(c => [c.phone, c.name])]);
    sheet['!cols'] = [{ wch: 16 }, { wch: 36 }];
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'Danh sách');
    const out = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
    await deps.tgFile(admin, chatId, fileName.replace(/\.(xlsx|xls|csv)$/i, '') + '_da-loc.xlsx', out, `File đã lọc – ${keep.length} số. Nạp file NÀY vào Top Zalo.`).catch(() => {});
    lines.push('', '👉 Nạp file "đã lọc" vừa gửi vào Top Zalo (không dùng file gốc).');
  } else lines.push('', '👉 Nạp file này vào Top Zalo và chạy như bình thường.');
  lines.push('Khách trả lời → gõ /phanhoi <SĐT> <nội dung>. Trả lời khách xong → /xong <SĐT>.');
  return lines.join('\n');
}

// Top Zalo: gửi file danh sách KHÁCH ĐÃ TRẢ LỜI (chú thích file bắt đầu bằng "phanhoi") → ghi nhận hàng loạt,
// thay cho gõ /phanhoi từng số. Cột nội dung (nếu có: "Nội dung"/"Tin nhắn"/"Phản hồi") được lưu làm tin khách trả lời.
export const isReplyCaption = c => /^\s*\/?(phan ?hoi|phản ?hồi)\b/i.test(String(c || '').normalize('NFC')) || /^\s*\/?phan ?hoi\b/.test(toKey(c));
export async function importRepliesFile(admin, { pid, doc }, deps) {
  const fileName = str(doc.file_name, 120) || 'phan-hoi.xlsx';
  if (!/\.(xlsx|xls|csv)$/i.test(fileName)) return 'Chỉ nhận file Excel (.xlsx, .xls) hoặc .csv có cột số điện thoại.';
  if (doc.file_size > MAX_IMPORT_BYTES) return 'File lớn quá 10 MB.';
  const info = await deps.tg(admin, 'getFile', { file_id: doc.file_id });
  const buf = Buffer.from(await (await fetch(`https://api.telegram.org/file/bot${deps.token}/${info.file_path}`, { signal: AbortSignal.timeout(20000) })).arrayBuffer());
  let list;
  try { list = extractContacts(buf).contacts; } catch { return 'Không đọc được file này. Mở bằng Excel, lưu lại dạng .xlsx rồi gửi lại.'; }
  if (!list.length) return 'Không thấy số di động nào trong file.';
  const camps = checked(await admin.from('outreach_campaigns').select('id').eq('owner_id', pid));
  if (!camps.length) return 'Bạn chưa có chiến dịch nào để ghi nhận phản hồi.';
  const ids = camps.map(c => c.id), byPhone = new Map();
  for (let i = 0; i < list.length; i += 500) {
    const rows = checked(await admin.from('outreach_contacts').select('id,phone,status,reply_count,first_reply_at,campaign_id').in('campaign_id', ids).in('phone', list.slice(i, i + 500).map(c => c.phone)).order('id', { ascending: false }));
    for (const r of rows) if (!byPhone.has(r.phone)) byPhone.set(r.phone, r);     // chiến dịch mới nhất của số đó
  }
  const now = new Date().toISOString();
  let ok = 0;
  for (const c of list) {
    const r = byPhone.get(c.phone);
    if (!r) continue;
    checked(await admin.from('outreach_contacts').update({ reply_text: c.text || '(khách đã trả lời)', last_reply_at: now, first_reply_at: r.first_reply_at || now,
      reply_count: (r.reply_count || 0) + 1, status: ['sent', 'replied'].includes(r.status) ? 'replied' : r.status, updated_at: now }).eq('id', r.id));
    ok++;
  }
  if (ok) await deps.logEvent(admin, pid, 'reply', `Ghi nhận ${ok} khách phản hồi từ Top Zalo`);
  const miss = list.length - ok;
  return [`✅ Đã ghi nhận ${ok} khách phản hồi.`, miss ? `• ${miss} số không có trong chiến dịch nào của bạn – bỏ qua.` : '', 'Trả lời từng khách xong gõ /xong <SĐT> – quá 15 phút chưa xử lý hệ thống báo Trưởng phòng.'].filter(Boolean).join('\n');
}
