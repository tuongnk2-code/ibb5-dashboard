// Data từ trang tính của từng nhân viên (luồng 2 và 4 – anh Tường chốt 21/12/2026):
// • Kịch bản lấy từ Kho kịch bản IBB5 (chung), DATA lấy từ trang tính Google riêng của mỗi nhân viên.
// • Nhân viên khai link trang tính trên dashboard (📚 Kho Kịch Bản → Trang tính data) hoặc Telegram: /trangtinh <link> [tên].
// • Chạy: /gui tt khtn 3 (trang tính 1) · /gui tt2 doitac 5 → GM Scanner lọc số đã liên hệ / người khác đã giữ rồi gửi như phiên quét Maps.
// • Máy chủ chỉ ĐỌC trang tính (link "Bất kỳ ai có đường liên kết đều xem được"), không lưu nội dung trang tính.
const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const fold = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const phoneOf = v => { let d = String(v ?? '').replace(/\D/g, ''); if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2); if (d.length === 9 && /^[35789]/.test(d)) d = '0' + d; return /^0[35789]\d{8}$/.test(d) ? d : ''; };

export const MAX_SHEETS = 5, MAX_ROWS = 3000, MAX_BYTES = 5 * 1024 * 1024;
export const SHARE_HELP = 'Mở trang tính → Chia sẻ → "Quyền truy cập chung": Bất kỳ ai có đường liên kết → Người xem.';

// https://docs.google.com/spreadsheets/d/<id>/edit?gid=123#gid=123 → { id, gid }
export function parseSheetUrl(url) {
  const u = String(url || '').trim();
  const m = u.match(/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,100})/);
  if (!m) return null;
  const g = u.match(/[#?&]gid=(\d{1,12})/);
  return { id: m[1], gid: g ? g[1] : '0' };
}
export const csvUrl = s => `https://docs.google.com/spreadsheets/d/${s.sheet_id}/export?format=csv&gid=${s.gid}`;
export const viewUrl = s => `https://docs.google.com/spreadsheets/d/${s.sheet_id}/edit#gid=${s.gid}`;

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const HEAD = {
  phone: /(^|\s)(sdt|so dien thoai|dien thoai|dt|phone|mobile|zalo|so dt|so zalo)(\s|$)/,
  name: /(^|\s)(ten|ho ten|ho va ten|khach hang|ten kh|ten khach|ten cua hang|name|cua hang|doanh nghiep)(\s|$)/,
  address: /(^|\s)(dia chi|address|duong)(\s|$)/,
  ward: /(^|\s)(phuong|xa|phuong xa|phuong\/xa)(\s|$)/,
};
// Dò cột: ưu tiên tiêu đề (SĐT, Tên, Địa chỉ…); không có tiêu đề thì lấy cột có nhiều số di động nhất
export function sheetRows(table) {
  const rows = (table || []).filter(r => r.some(c => String(c).trim()));
  if (!rows.length) return { rows: [], total: 0, noPhone: 0, dup: 0, phoneCol: null };
  const width = Math.max(...rows.slice(0, 50).map(r => r.length));
  const head = rows[0].map(c => fold(c).replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim());
  const isHead = !rows[0].some(c => phoneOf(c));
  const find = re => isHead ? head.findIndex(h => re.test(h)) : -1;
  let pc = find(HEAD.phone);
  if (pc < 0) {
    let best = -1, bestN = 0;
    for (let c = 0; c < width; c++) { const n = rows.slice(0, 200).filter(r => phoneOf(r[c])).length; if (n > bestN) { best = c; bestN = n; } }
    pc = best;
  }
  if (pc < 0) return { rows: [], total: rows.length - (isHead ? 1 : 0), noPhone: rows.length - (isHead ? 1 : 0), dup: 0, phoneCol: null };
  const nc = find(HEAD.name), ac = find(HEAD.address), wc = find(HEAD.ward);
  const out = [], seen = new Set(); let noPhone = 0, dup = 0;
  for (const r of rows.slice(isHead ? 1 : 0)) {
    const phone = phoneOf(r[pc]);
    if (!phone) { noPhone++; continue; }
    if (seen.has(phone)) { dup++; continue; }
    seen.add(phone);
    out.push({ phone, name: nc >= 0 ? str(r[nc], 120) : '', address: ac >= 0 ? str(r[ac], 200) : '', ward: wc >= 0 ? str(r[wc], 60) : '' });
  }
  return { rows: out.slice(0, MAX_ROWS), total: rows.length - (isHead ? 1 : 0), noPhone, dup, over: Math.max(0, out.length - MAX_ROWS), phoneCol: isHead ? str(rows[0][pc], 40) || `cột ${pc + 1}` : `cột ${pc + 1}` };
}

// Đọc trang tính qua link xuất CSV (cần mở quyền xem bằng đường liên kết)
export async function fetchSheet(sheet, fetchFn = fetch) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  let r;
  try { r = await fetchFn(csvUrl(sheet), { redirect: 'follow', signal: ctl.signal }); }
  catch { throw Error('Không mở được trang tính (mạng chậm hoặc link sai). Thử lại sau.'); }
  finally { clearTimeout(timer); }
  const type = String(r.headers?.get?.('content-type') || '');
  if (r.status === 404) throw Error('Không tìm thấy trang tính hoặc trang con (gid). Kiểm tra lại link.');
  if (!r.ok || /text\/html/i.test(type)) throw Error('Trang tính chưa mở quyền xem. ' + SHARE_HELP);
  const text = await r.text();
  if (text.length > MAX_BYTES) throw Error('Trang tính quá lớn (trên 5 MB). Tách bớt sang trang con khác.');
  return sheetRows(parseCsv(text));
}

export async function listSheets(admin, pid) {
  return checked(await admin.from('zm_sale_sheets').select('id,name,sheet_id,gid,created_at').eq('profile_id', pid).order('id'));
}
export async function addSheet(admin, pid, { url, name }) {
  const p = parseSheetUrl(url);
  if (!p) throw Error('Link không phải trang tính Google (docs.google.com/spreadsheets/…).');
  const list = await listSheets(admin, pid);
  if (list.some(s => s.sheet_id === p.id && s.gid === p.gid)) throw Error('Trang tính này đã có trong danh sách.');
  if (list.length >= MAX_SHEETS) throw Error(`Tối đa ${MAX_SHEETS} trang tính. Xóa bớt trước khi thêm.`);
  const row = { profile_id: pid, name: str(name, 60) || `Trang tính ${list.length + 1}`, sheet_id: p.id, gid: p.gid };
  checked(await admin.from('zm_sale_sheets').insert(row));
  return listSheets(admin, pid);
}
export async function removeSheet(admin, pid, id) {
  checked(await admin.from('zm_sale_sheets').delete().eq('profile_id', pid).eq('id', Number(id)));
  return listSheets(admin, pid);
}

const sheetLine = (s, i) => `tt${i + 1} · ${s.name}`;
export const sheetsText = list => list.length
  ? ['📗 Trang tính data của bạn:', ...list.map(sheetLine), '', 'Chạy: /gui tt khtn <mã kịch bản> (tt = trang tính 1, tt2 = trang tính 2…)', 'Kiểm tra: /trangtinh xem 1 · Xóa: /trangtinh xoa 2', 'Thêm: /trangtinh <link> [tên]'].join('\n')
  : ['📗 Bạn chưa khai trang tính data nào.', 'Thêm: /trangtinh <link trang tính> [tên]', '(hoặc dashboard → 📚 Kho Kịch Bản → Trang tính data)', '', SHARE_HELP, 'Trang tính cần 1 cột SĐT (tiêu đề "SĐT" hoặc "Số điện thoại"); có thêm cột Tên, Địa chỉ càng tốt.'].join('\n');
export const checkText = (s, r) => [`📗 ${s.name}: ${r.rows.length} số di động dùng được (cột ${r.phoneCol || '?'})`,
  [r.noPhone && `${r.noPhone} dòng không có số di động`, r.dup && `${r.dup} số trùng`, r.over && `${r.over} số vượt mức ${MAX_ROWS}/lần`].filter(Boolean).join(' · '),
  r.rows.slice(0, 3).map(x => `• ${x.phone}${x.name ? ' – ' + x.name : ''}`).join('\n')].filter(Boolean).join('\n');

// /trangtinh: xem danh sách · /trangtinh <link> [tên] · /trangtinh xem <số> · /trangtinh xoa <số>
export async function sheetCommand(admin, pid, args, fetchFn = fetch) {
  const a = String(args || '').trim(), f = fold(a);
  const list = await listSheets(admin, pid);
  if (!a) return sheetsText(list);
  try {
    const m = f.match(/^(xem|kiem tra|xoa)\s*(?:tt)?\s*(\d+)/);
    if (m) {
      const s = list[Number(m[2]) - 1];
      if (!s) return `Không có trang tính số ${m[2]}.\n\n` + sheetsText(list);
      if (m[1] === 'xoa') return '🗑 Đã xóa.\n\n' + sheetsText(await removeSheet(admin, pid, s.id));
      return checkText(s, await fetchSheet(s, fetchFn));
    }
    const u = a.match(/https?:\/\/\S+/);
    if (!u) return sheetsText(list);
    const after = await addSheet(admin, pid, { url: u[0], name: a.replace(u[0], '').trim() });
    const s = after[after.length - 1];
    let check;
    try { check = checkText(s, await fetchSheet(s, fetchFn)); } catch (e) { check = '⚠️ ' + e.message; }
    return `✅ Đã thêm tt${after.length} · ${s.name}\n${check}\n\nChạy: /gui tt${after.length === 1 ? '' : after.length} khtn <mã kịch bản>`;
  } catch (e) { if (e instanceof Error && !e.code) return '⚠️ ' + e.message; throw e; }
}

// "/gui tt2 khtn 3" → 2 ; "/gui tt khtn 3" → 1 ; không có → 0 (phiên quét Maps như cũ)
export function guiSheetNo(args) {
  const m = fold(args).match(/(?:^|\s)(?:tt|trang\s*tinh)\s*:?\s*(\d*)(?=\s|$)/);
  return m ? Number(m[1] || 1) : 0;
}
