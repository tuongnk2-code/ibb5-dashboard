// AI Zalo Maps – nhân viên tự NẠP DATA (không qua quét Google Maps).
// Top Zalo: gửi file Excel/CSV danh sách vào bot Telegram TRƯỚC khi nạp vào Top Zalo.
//   → hệ thống đọc SĐT (+ tên nếu có cột tên), bỏ số đã có người khác trong phòng nhắn trong 60 ngày,
//     tạo chiến dịch "nạp data" của nhân viên đó, giữ chỗ các số trong sổ chung.
//   → có số bị bỏ thì gửi lại file đã lọc để nạp vào Top Zalo.
// Chốt Care: GM Scanner tự nhận chiến dịch nhân viên tạo tay trên Chốt Care (xem outreach.js trong extension).
import * as XLSX from 'xlsx';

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
    let nameCol = -1;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || [];
      if (nameCol < 0 && i < 10) {
        const k = row.map(toKey);
        const hasPhoneHead = k.some(x => /(sdt|so dien thoai|dien thoai|phone|so dt)/.test(x));
        const ni = k.findIndex(x => /^(ho (va )?ten|ten( khach( hang)?| kh| cua hang| doanh nghiep)?|name|khach hang)$/.test(x.trim()));
        if (hasPhoneHead && ni >= 0) { nameCol = ni; continue; }
      }
      for (const cell of row) {
        for (const part of String(cell ?? '').split(/[,;/|\n]+|\s{2,}/)) {
          const p = mobileOf(part);
          if (p) { if (!out.has(p)) out.set(p, { phone: p, name: nameCol >= 0 ? str(row[nameCol], 200) : '' }); }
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
  const reg = checked(await admin.rpc('zm_reserve', { p_owner: pid, p_campaign: id, p_tool: 'top_zalo', p_phones: all.map(c => c.phone), p_days: REGISTRY_DAYS, p_commit: true }));
  const ok = new Set(reg.filter(r => r.allowed).map(r => r.phone));
  const blocked = reg.filter(r => !r.allowed);
  const keep = all.filter(c => ok.has(c.phone));
  const byOwner = {};
  if (blocked.length) {
    const owners = checked(await admin.from('profiles').select('id,full_name').in('id', [...new Set(blocked.map(r => r.owner_id).filter(Boolean))]));
    for (const r of blocked) { const n = (owners.find(o => o.id === r.owner_id) || {}).full_name || 'người khác'; byOwner[n] = (byOwner[n] || 0) + 1; }
  }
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
  if (all.length - keep.length) lines.push(`• Bỏ ${blocked.length} số đã có người khác nhắn trong 60 ngày (${Object.entries(byOwner).map(([n, c]) => `${n}: ${c}`).join(', ')})`);
  if (parsed.landline) lines.push(`• Bỏ qua ${parsed.landline} số bàn (Zalo không nhắn được)`);
  if (blocked.length) {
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
