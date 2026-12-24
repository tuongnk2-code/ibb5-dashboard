// Data từ trang tính của từng nhân viên (luồng 2 và 4 – anh Tường chốt 21/12/2026):
// • Kịch bản lấy từ Kho kịch bản IBB5 (chung), DATA lấy từ trang tính Google riêng của mỗi nhân viên.
// • Nhân viên khai link trang tính trên dashboard (📚 Kho Kịch Bản → Trang tính data) hoặc Telegram: /trangtinh <link> [tên].
// • Chạy: /gui tt khtn 3 (trang tính 1) · /gui tt2 doitac 5 → GM Scanner lọc số đã liên hệ / người khác đã giữ rồi gửi như phiên quét Maps.
// • Máy chủ chỉ ĐỌC trang tính (link "Bất kỳ ai có đường liên kết đều xem được"), không lưu nội dung trang tính.
const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const fold = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const phoneOf = v => { let d = String(v ?? '').replace(/\D/g, ''); if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2); if (d.length === 9 && /^[35789]/.test(d)) d = '0' + d; return /^0[35789]\d{8}$/.test(d) ? d : ''; };

export const MAX_SHEETS = 5, MAX_ROWS = 4000, MAX_BYTES = 5 * 1024 * 1024;
// Mẫu trang tính chung IBB5 (anh Tường chốt 21/12/2026) – tải trên dashboard → 📚 Kho Kịch Bản → "⬇ Mẫu chung"
export const TEMPLATE_URL = (process.env.PUBLIC_ORIGIN || 'https://ibb5-dashboard.vercel.app') + '/downloads/IBB5-Mau-data-khach-hang.xlsx';
export const SEGMENTS = { customer: 'KHTN', partner: 'Đối tác', old: 'KH cũ' };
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
  segment: /(^|\s)(doi tuong|loai khach|phan loai)(\s|$)/,
  group: /(^|\s)(nhom khach|nhom|nganh nghe|nganh|mo hinh)(\s|$)/,
  date: /(^|\s)(ngay nhap|ngay)(\s|$)/,
  source: /(^|\s)(nguon|nguon data)(\s|$)/,
  skip: /(^|\s)(khong gui)(\s|$)/,
};
// "KHTN", "Đối tác", "KH cũ" (gõ tay kiểu gì cũng nhận) → customer | partner | old ; trống → ''
export function segmentOf(v) {
  const f = fold(v).replace(/[^a-z]/g, '');
  if (!f) return '';
  if (/^(doitac|dt|doitacgioithieu|ctv|partner)/.test(f)) return 'partner';
  if (/^(khcu|khachcu|khachhangcu|cu|old)/.test(f)) return 'old';
  if (/^(khtn|khtiemnang|khachtiemnang|khachhangtiemnang|tiemnang|moi|khmoi|khachmoi|customer)/.test(f)) return 'customer';
  return 'other';
}
// Ngày nhập: 21/12/2026, 21/12/26, 2026-12-21, có giờ phía sau, hoặc số ngày kiểu Excel → "2026-12-21"
export function dateOf(v) {
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  let d, mo, y;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
  else if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if (/^\d{5}(\.\d+)?$/.test(t) && +t > 40000 && +t < 60000) { const x = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5); return x.toISOString().slice(0, 10); }
  else return '';
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y < 2100)) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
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
  const sc = find(HEAD.segment), gc = find(HEAD.group), dc = find(HEAD.date), oc = find(HEAD.source), kc = find(HEAD.skip);
  let skipped = 0;
  const out = [], seen = new Set(); let noPhone = 0, dup = 0;
  for (const r of rows.slice(isHead ? 1 : 0)) {
    const phone = phoneOf(r[pc]);
    if (!phone) { noPhone++; continue; }
    if (kc >= 0 && str(r[kc])) { skipped++; continue; }          // cột "Không gửi" có đánh dấu → bỏ
    if (seen.has(phone)) { dup++; continue; }
    seen.add(phone);
    out.push({ phone, name: nc >= 0 ? str(r[nc], 120) : '', address: ac >= 0 ? str(r[ac], 200) : '', ward: wc >= 0 ? str(r[wc], 60) : '',
      segment: sc >= 0 ? segmentOf(r[sc]) : '', group: gc >= 0 ? str(r[gc], 60) : '', date: dc >= 0 ? dateOf(r[dc]) : '', source: oc >= 0 ? str(r[oc], 60) : '' });
  }
  return { rows: out, total: rows.length - (isHead ? 1 : 0), noPhone, dup, skipped, cols: { segment: sc >= 0, group: gc >= 0, date: dc >= 0, source: oc >= 0 }, phoneCol: isHead ? str(rows[0][pc], 40) || `cột ${pc + 1}` : `cột ${pc + 1}` };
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
  ? ['📗 Trang tính data của bạn:', ...list.map(sheetLine), '', 'Chạy: /gui tt khtn <mã kịch bản> (tt = trang tính 1, tt2 = trang tính 2…)', 'Kiểm tra: /trangtinh xem 1 · Xóa: /trangtinh xoa 2', 'Thêm: /trangtinh <link> [tên]', '', 'Lọc khi gửi: /gui tt khcu 3 nhom chu tro tu 01/12 den 15/12', 'Mẫu chung: /trangtinh mau'].join('\n')
  : ['📗 Bạn chưa khai trang tính data nào.', 'Thêm: /trangtinh <link trang tính> [tên]', '(hoặc dashboard → 📚 Kho Kịch Bản → Trang tính data)', '', SHARE_HELP, 'Dùng MẪU CHUNG của IBB5 để lọc được theo đối tượng, nhóm khách, ngày nhập: ' + TEMPLATE_URL].join('\n');
// Tóm tắt trang tính: theo đối tượng, nhóm khách nhiều nhất, khoảng ngày nhập – để nhân viên biết gõ lệnh lọc gì
export function sheetSummary(r) {
  const by = k => { const m = new Map(); for (const x of r.rows) { const v = x[k] || ''; m.set(v, (m.get(v) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  const dates = r.rows.map(x => x.date).filter(Boolean).sort();
  return {
    count: r.rows.length, noPhone: r.noPhone, dup: r.dup, skipped: r.skipped || 0, phoneCol: r.phoneCol, cols: r.cols || {},
    segments: r.cols?.segment ? by('segment').map(([k, n]) => ({ key: k, label: SEGMENTS[k] || (k === 'other' ? 'Khác' : 'Chưa ghi'), n })) : [],
    groups: r.cols?.group ? by('group').filter(([k]) => k).slice(0, 8).map(([k, n]) => ({ label: k, n })) : [],
    from: dates[0] || '', to: dates[dates.length - 1] || '', noDate: r.cols?.date ? r.rows.length - dates.length : 0,
    sample: r.rows.slice(0, 3).map(x => ({ phone: x.phone, name: x.name })),
  };
}
export const vnDate = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
export function checkText(s, r) {
  const m = sheetSummary(r);
  const missing = ['segment', 'group', 'date'].filter(k => !m.cols[k]).map(k => ({ segment: 'Đối tượng', group: 'Nhóm khách', date: 'Ngày nhập' })[k]);
  return [`📗 ${s.name}: ${m.count} số di động dùng được (cột ${m.phoneCol || '?'})`,
    [m.noPhone && `${m.noPhone} dòng không có số di động`, m.dup && `${m.dup} số trùng`, m.skipped && `${m.skipped} dòng đánh dấu Không gửi`].filter(Boolean).join(' · '),
    m.segments.length && '• Đối tượng: ' + m.segments.map(x => `${x.label} ${x.n}`).join(' · '),
    m.groups.length && '• Nhóm khách: ' + m.groups.map(x => `${x.label} ${x.n}`).join(' · '),
    m.from && `• Ngày nhập: ${vnDate(m.from)} → ${vnDate(m.to)}${m.noDate ? ` (${m.noDate} dòng chưa ghi ngày)` : ''}`,
    missing.length && `⚠️ Chưa theo mẫu chung (thiếu cột ${missing.join(', ')}) – vẫn gửi được nhưng không lọc được. Mẫu: ${TEMPLATE_URL}`,
  ].filter(Boolean).join('\n');
}

// ---------- Lọc data trang tính khi /gui ----------
// /gui tt khcu 3 nhom chu tro nguon maps tu 01/12 den 15/12   (hoặc: ngay 20/12 · thang 12 · thang 11/2026)
const KW = '(?:nhom|nguon|tu|den|ngay|thang|toi\\s*da|khtn|doi\\s*tac|kh\\s*cu|ngoai\\s*dia\\s*ban|tt\\d*|trang\\s*tinh)';
const ddmm = (v, today) => {
  const m = String(v || '').match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (!m) return '';
  let y = m[3] ? +m[3] : +today.slice(0, 4); if (y < 100) y += 2000;
  const d = dateOf(`${m[1]}/${m[2]}/${y}`);
  return !m[3] && d > today ? dateOf(`${m[1]}/${m[2]}/${y - 1}`) : d;   // không ghi năm: ngày chưa tới → năm trước
};
export function parseSheetFilters(args, today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)) {
  const t = fold(args).replace(/\s+/g, ' ').trim();
  const f = {};
  if (/(?:^|\s)kh\s*cu(?:\s|:|$)/.test(t)) f.segment = 'old';
  else if (/(?:^|\s)doi\s*tac(?:\s|:|$)/.test(t)) f.segment = 'partner';
  else if (/(?:^|\s)khtn(?:\s|:|$)/.test(t)) f.segment = 'customer';
  const word = k => { const m = t.match(new RegExp(`(?:^|\\s)${k}\\s+(.+?)(?=\\s+${KW}(?:\\s|:|$)|$)`)); return m ? m[1].trim() : ''; };
  const g = word('nhom'); if (g) f.group = g;
  const o = word('nguon'); if (o) f.source = o;
  const from = t.match(/(?:^|\s)tu\s+(\S+)/), to = t.match(/(?:^|\s)den\s+(\S+)/), day = t.match(/(?:^|\s)ngay\s+(\S+)/), mon = t.match(/(?:^|\s)thang\s+(\d{1,2})(?:\/(\d{4}))?(?:\s|$)/);
  if (day) { f.from = f.to = ddmm(day[1], today); if (!f.from) f.bad = 'ngay ' + day[1]; }
  if (from) { f.from = ddmm(from[1], today); if (!f.from) f.bad = 'tu ' + from[1]; }
  if (to) { f.to = ddmm(to[1], today); if (!f.to) f.bad = 'den ' + to[1]; }
  if (mon) {
    const y = mon[2] || (+mon[1] > +today.slice(5, 7) ? +today.slice(0, 4) - 1 : today.slice(0, 4)), mo = String(+mon[1]).padStart(2, '0');
    if (+mon[1] < 1 || +mon[1] > 12) f.bad = 'thang ' + mon[1];
    else { f.from = `${y}-${mo}-01`; f.to = `${y}-${mo}-31`; }
  }
  return f;
}
const has = (v, q) => fold(v).replace(/\s+/g, ' ').includes(fold(q).replace(/\s+/g, ' ').trim());
// Lọc theo đối tượng (dòng chưa ghi đối tượng tính là KHTN), nhóm khách, nguồn, ngày nhập
export function filterSheet(r, f) {
  const notes = [], cols = r.cols || {};
  let rows = r.rows;
  if (f.segment && cols.segment) rows = rows.filter(x => (x.segment || 'customer') === f.segment);
  if (f.segment) notes.push(SEGMENTS[f.segment] + (cols.segment ? '' : ' (trang tính chưa có cột Đối tượng – lấy tất cả)'));
  if (f.group) { if (cols.group) rows = rows.filter(x => has(x.group, f.group)); notes.push(`nhóm "${f.group}"` + (cols.group ? '' : ' (chưa có cột Nhóm khách – bỏ qua)')); }
  if (f.source) { if (cols.source) rows = rows.filter(x => has(x.source, f.source)); notes.push(`nguồn "${f.source}"` + (cols.source ? '' : ' (chưa có cột Nguồn – bỏ qua)')); }
  if (f.from || f.to) {
    if (cols.date) rows = rows.filter(x => x.date && (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to));
    notes.push((f.from === f.to ? `ngày ${vnDate(f.from)}` : `ngày nhập ${f.from ? vnDate(f.from) : '…'} → ${f.to ? vnDate(f.to) : '…'}`) + (cols.date ? '' : ' (chưa có cột Ngày nhập – bỏ qua)'));
  }
  return { rows, notes, over: Math.max(0, rows.length - MAX_ROWS) };
}
// Lệnh gửi cho GM Scanner: bỏ phần lọc, "khcu" → nhóm khtn (GM Scanner chỉ có 2 nhóm Đối tác / KHTN)
export function deviceText(args) {
  return fold(args).replace(/\s+/g, ' ').replace(/(?:^|\s)kh\s*cu(?=\s|:|$)/g, ' khtn')
    .replace(new RegExp(`(?:^|\\s)(?:nhom|nguon)\\s+.+?(?=\\s+${KW}(?:\\s|:|$)|$)`, 'g'), ' ')
    .replace(/(?:^|\s)(?:tu|den|ngay)\s+\S+/g, ' ').replace(/(?:^|\s)thang\s+\d{1,2}(?:\/\d{4})?(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
}

// /trangtinh: xem danh sách · /trangtinh <link> [tên] · /trangtinh xem <số> · /trangtinh xoa <số>
export async function sheetCommand(admin, pid, args, fetchFn = fetch) {
  const a = String(args || '').trim(), f = fold(a);
  const list = await listSheets(admin, pid);
  if (!a) return sheetsText(list);
  if (/^(mau|mau chung|template)$/.test(f)) return '📄 Mẫu trang tính chung IBB5: ' + TEMPLATE_URL + '\nTải về → mở bằng Google Trang tính (Tệp → Nhập) → nhập data theo đúng cột.';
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
