// Digital Worker – chiến dịch tiếp cận qua Chốt Care.
// Luồng: /gui (lên kế hoạch từ 1 phiên quét) → /xacnhan → tạo kịch bản trên Chốt Care bằng cách CHÉP kịch bản mẫu
// anh soạn sẵn, gán số điện thoại → chạy → cứ 2 phút đọc hộp tin Chốt Care → ai trả lời thì cập nhật dữ liệu và
// báo ngay về Telegram.
// An toàn: chỉ gửi số di động; mỗi số chỉ được đưa vào chiến dịch 1 lần (sổ "đã liên hệ"); mặc định bỏ địa điểm
// nằm ngoài địa bàn và nhóm "Loại"; phải /xacnhan trên Telegram mới tạo + chạy.
import { db } from './db.js';
import { cc, ccQuiet, CC_STATUS } from './chotcare.js';
import { classifyPlace } from './classify.js';
import { dedupe, loadJobPlaces } from './export.js';
import { getLicense } from './auth.js';
import { buildXlsx } from './xlsx.js';

const PENDING_TTL = 10 * 60 * 1000;
const WATCH_MINUTES = 2;
const fmtN = (n) => Number(n || 0).toLocaleString('vi-VN');
const phoneOf = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
const today = () => new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

let pending = null;
let notify = async () => {};          // gửi tin về Telegram (do remote.js cấp)
let pushDash = null;                  // đẩy dữ liệu lên IBB5 Dashboard qua tổng đài (do remote.js cấp)

async function getState() {
  const { outreach } = await chrome.storage.local.get('outreach');
  return { campaigns: [], contacted: {}, replied: {}, ...(outreach || {}) };
}
async function setState(s) { await chrome.storage.local.set({ outreach: s }); }

export function hasPendingOutreach() { return !!pending && Date.now() - pending.at < PENDING_TTL; }
export function setOutreachNotifier(fn) { notify = fn; }
export function setOutreachSync(fn) { pushDash = fn; }
// Máy này thuộc nhân viên nào / dùng công cụ gửi gì (Chốt Care | Top Zalo) – do AI Zalo Maps trên dashboard quyết định
const device = { tool: null, api: null, connected: false };
export function setOutreachDevice(d) {
  Object.assign(device, d || {});
  if (device.connected && device.api) ensureWatcher();   // máy đã kết nối AI Zalo Maps: luôn canh phản hồi + chiến dịch tự tạo
}
const TOOL_TEXT = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
// Việc chạy ngầm (canh phản hồi, nhận chiến dịch, cập nhật số liệu): máy nhân viên được tự mở tab Chốt Care nền như cũ;
// máy Trưởng phòng (chỉ nhận báo qua Telegram, không chạy Chốt Care) thì KHÔNG tự mở tab, chỉ dùng tab đang mở sẵn.
async function bgCc() {
  let role = device.role;
  if (role == null) { const { remoteOwner } = await chrome.storage.local.get('remoteOwner'); role = remoteOwner && remoteOwner.role; }
  return role === 'manager' ? ccQuiet : cc;
}
// Sổ liên hệ chung toàn phòng: số đã có người khác nhắn trong 60 ngày thì bỏ qua (commit=true: giữ chỗ cho mình)
async function registry(phones, commit, campaignId, tool) {
  if (!device.api || !phones.length) return { allowed: phones, blocked: 0, byOwner: {} };
  const r = await device.api('reserve', { phones, commit, campaignId, tool }, 60000);
  return { allowed: r.allowed || [], blocked: r.blocked || 0, byOwner: r.byOwner || {} };
}
// Data trang tính không có trong kho địa điểm: giữ tên + địa chỉ theo chiến dịch để dashboard hiện đúng khách
export const sheetInfo = (list) => Object.fromEntries(list.filter(x => x.info).map(x => [x.phone, { name: String(x.info.name || '').slice(0, 80), address: String(x.info.address || '').slice(0, 150), ward: String(x.info.ward || '').slice(0, 80) }]));
const ownerNote = (byOwner) => Object.entries(byOwner).map(([n, c]) => `${n}: ${c}`).join(', ');

// ---------- /kichban ----------
export async function templatesText() {
  const list = await cc.listScripts();
  if (!list.length) return 'Chốt Care chưa có kịch bản "Nhắn tin đến số điện thoại" nào.';
  return ['📋 Kịch bản Chốt Care (dùng số ở đầu dòng làm kịch bản MẪU cho /gui):',
    ...list.slice(0, 25).map(c => `${c.id} · ${c.name} · ${fmtN(c.count)} số · ${CC_STATUS[c.status] || 'Trạng thái ' + c.status}`),
    '', 'Ví dụ: /gui 1 doitac 123 khtn 456', '(1 = phiên quét số 1 trong /lichsu; 123, 456 = kịch bản mẫu cho Đối tác và KHTN)'].join('\n');
}

// ---------- /gui: lên kế hoạch ----------
// Cú pháp: /gui [số phiên] doitac <id mẫu> khtn <id mẫu> [toida <n>] [ngoaidiaban]
// kho = Kho kịch bản IBB5 (dashboard gửi kèm lệnh): mã nhỏ trong kho → nội dung từ kho; không có trong kho → kịch bản Chốt Care cũ
// sheet = data trang tính của nhân viên (dashboard đọc sẵn, gửi kèm lệnh "/gui tt khtn 3"): thay cho phiên quét Maps
export async function planOutreach(text, recentJobs, kho = null, sheet = null) {
  const t = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  if (/^\s*thu\b/.test(t)) return planTest(t, kho);
  const num = (re) => { const m = t.match(re); return m ? parseInt(m[1], 10) : null; };
  const n = num(/^\s*(\d+)/) || 1;
  const partnerTpl = num(/doi\s*tac\s*:?\s*(\d+)/);
  const customerTpl = num(/khtn\s*:?\s*(\d+)/);
  const max = num(/toi\s*da\s*:?\s*(\d+)/) || 4000;   // anh Tường nâng 300 → 4000 số / chiến dịch (21/12/2026)
  const includeOutside = /ngoai\s*dia\s*ban/.test(t);
  const tool = device.tool === 'top_zalo' ? 'top_zalo' : 'chot_care';
  const wantPartner = /doi\s*tac/.test(t), wantCustomer = /khtn/.test(t);
  if (!partnerTpl && !customerTpl && (tool === 'chot_care' || (kho && kho.length))) {
    return { ok: false, text: 'Cần chọn kịch bản. Gõ /kichban để xem mã trong Kho kịch bản IBB5, rồi gõ ví dụ:\n/gui 1 khtn 3\n(cả hai nhóm: /gui 1 doitac 5 khtn 3)' };
  }
  const fromKho = (id) => (kho || []).find(s => s.code === id) || null;
  if (sheet && partnerTpl && customerTpl) return { ok: false, text: 'Data trang tính chỉ gửi một nhóm mỗi lần: chọn doitac <mã> HOẶC khtn <mã>.' };
  const job = sheet ? { id: null, config: { area: [{ s: sheet.name }], keywords: [{ label: 'Trang tính tt' + (sheet.no || 1) }] } } : recentJobs[n - 1];
  if (!job) return { ok: false, text: 'Không tìm thấy phiên quét số ' + n + '. Gõ /lichsu để xem danh sách.' };
  const st = await getState();
  const sheetSeg = partnerTpl || (!customerTpl && wantPartner && !wantCustomer) ? 'partner' : 'customer';
  const places = sheet
    ? sheet.rows.map(r => ({ phone: r.phone, key: null, segment: sheetSeg, inArea: true, info: { name: r.name || '', address: r.address || '', ward: r.ward || '' } }))
    : dedupe(await loadJobPlaces(job.id)).map(p => (p.segment ? p : { ...p, ...classifyPlace(p) }));
  const pick = (seg) => {
    const seen = new Set();
    const out = [];
    let skipped = { noMobile: 0, contacted: 0, outside: 0 };
    for (const p of places) {
      if (p.segment !== seg) continue;
      if (!includeOutside && p.inArea === false) { skipped.outside++; continue; }
      const ph = phoneOf(p.phone);
      if (!ph) { skipped.noMobile++; continue; }
      if (st.contacted[ph] || seen.has(ph)) { skipped.contacted++; continue; }
      seen.add(ph);
      out.push(p.info ? { phone: ph, key: null, info: p.info } : { phone: ph, key: p.key });
    }
    return { list: out.slice(0, max), over: Math.max(0, out.length - max), skipped };
  };
  const needCc = tool === 'chot_care' && [partnerTpl, customerTpl].some(id => id && !fromKho(id));
  const scripts = needCc ? await cc.listScripts() : [];
  const tplName = (id) => (scripts.find(s => s.id === id) || {}).name;
  // một nhóm: kịch bản trong Kho (ưu tiên) hoặc kịch bản Chốt Care cũ (chỉ Chốt Care)
  const group = (seg, id) => {
    const label = seg === 'partner' ? 'Đối tác giới thiệu' : 'KHTN';
    if (!id) return { segment: seg, label, template: null, templateName: '', script: null, ...pick(seg) };
    const s = fromKho(id);
    if (s) return { segment: seg, label, template: null, templateName: s.name, script: s, ...pick(seg) };
    if (tool === 'chot_care' && tplName(id)) return { segment: seg, label, template: id, templateName: tplName(id), script: null, ...pick(seg) };
    return { error: `Không có kịch bản mã ${id} trong Kho kịch bản IBB5${tool === 'chot_care' ? ' (cũng không có trên Chốt Care)' : ' cho Top Zalo'}. Gõ /kichban để xem.` };
  };
  let groups;
  if (tool === 'top_zalo' && !partnerTpl && !customerTpl) {
    const segs = sheet ? [sheetSeg] : wantPartner || wantCustomer ? [wantPartner && 'partner', wantCustomer && 'customer'].filter(Boolean) : ['partner', 'customer'];
    groups = segs.map(seg => group(seg, null));
  } else groups = [partnerTpl && group('partner', partnerTpl), customerTpl && group('customer', customerTpl)].filter(Boolean);
  const bad = groups.find(g => g.error);
  if (bad) return { ok: false, text: bad.error };
  return finishPlan(sheet ? 'tt' + (sheet.no || 1) : n, job, groups, max, tool, sheet);
}

async function finishPlan(n, job, groups, max, tool, sheet = null) {
  // kiểm tra sổ liên hệ chung (chưa giữ chỗ – giữ chỗ khi /xacnhan)
  for (const g of groups) {
    const r = await registry(g.list.map(x => x.phone), false, null, tool);
    const ok = new Set(r.allowed);
    g.list = g.list.filter(x => ok.has(x.phone));
    g.skipped.others = r.blocked; g.skipped.byOwner = r.byOwner;
  }
  const area = (job.config.area || []).map(p => p.s).join(', ');
  pending = { at: Date.now(), jobId: job.id, area, keywords: (job.config.keywords || []).map(k => k.label).join(', '), groups, tool, source: sheet ? 'import' : 'maps' };
  const lines = [sheet ? `📨 Chuẩn bị gửi Zalo qua ${TOOL_TEXT[tool]} – data trang tính ${n}: ${sheet.name} (${fmtN(sheet.rows.length)} số di động${sheet.noPhone ? `, bỏ ${fmtN(sheet.noPhone)} dòng không có số di động` : ''})`
    : `📨 Chuẩn bị gửi Zalo qua ${TOOL_TEXT[tool]} – phiên ${n}: ${pending.keywords} · ${area}`];
  for (const g of groups) {
    lines.push('', `• ${g.label}: ${fmtN(g.list.length)} số` + (g.script ? ` → kịch bản ${g.script.code} "${g.script.name}" (Kho IBB5)` : g.template ? ` → kịch bản mẫu Chốt Care "${g.templateName}" (#${g.template})` : ''));
    const s = g.skipped;
    const notes = [s.others && `${fmtN(s.others)} số đã có người khác trong phòng nhắn (${ownerNote(s.byOwner)})`, s.contacted && `${fmtN(s.contacted)} số bạn đã liên hệ trước`, s.noMobile && `${fmtN(s.noMobile)} không có số di động`, s.outside && `${fmtN(s.outside)} ngoài địa bàn`, g.over && `${fmtN(g.over)} vượt mức tối đa ${max}`].filter(Boolean);
    if (notes.length) lines.push('  bỏ qua: ' + notes.join(' · '));
  }
  if (!groups.some(g => g.list.length)) { pending = null; return { ok: false, text: lines.concat('', 'Không còn số nào để gửi.').join('\n') }; }
  lines.push('', tool === 'top_zalo'
    ? 'Bấm /xacnhan: hệ thống giữ các số này cho bạn, gửi file Excel danh sách' + (groups.some(g => g.script) ? ' kèm nội dung kịch bản' : '') + ' vào đây để nạp vào Top Zalo.'
    : groups.some(g => g.script)
      ? 'Hệ thống tạo kịch bản trên Chốt Care của bạn với NỘI DUNG từ Kho IBB5; tài khoản gửi, khung giờ, giãn cách lấy theo kịch bản "CẤU HÌNH" của bạn trên Chốt Care (không có thì lấy kịch bản mới nhất) rồi chạy ngay.'
      : 'Hệ thống sẽ CHÉP kịch bản mẫu (nội dung, ảnh, tài khoản gửi, khung giờ, giãn cách) và chạy ngay trên Chốt Care.',
  'Đúng thì bấm /xacnhan, sai thì /huy.');
  return { ok: true, text: lines.join('\n') };
}

// /gui thu <số kịch bản mẫu> <SĐT> [SĐT...] – gửi thử tới đúng các số chỉ định (không lấy từ phiên quét,
// không ghi vào sổ "đã liên hệ" để không chặn lần gửi thật sau này).
async function planTest(t, kho) {
  const phones = [...new Set((t.match(/(?:\+?84|0)\d{9}/g) || []).map(phoneOf).filter(Boolean))];
  const rest = t.replace(/(?:\+?84|0)\d{9}/g, ' ');
  const tm = rest.match(/\b(\d{1,7})\b/);
  if (!tm || !phones.length) return { ok: false, text: 'Cách gõ gửi thử: /gui thu <mã kịch bản> <số điện thoại>\nvd: /gui thu 3 0905123456' };
  if (device.tool === 'top_zalo') return { ok: false, text: 'Gửi thử chỉ dùng cho Chốt Care. Với Top Zalo: /kichban <mã> để lấy nội dung, gửi thử ngay trên Top Zalo.' };
  const template = parseInt(tm[1], 10);
  const script = (kho || []).find(s => s.code === template) || null;
  const tpl = script ? { name: script.name } : (await cc.listScripts()).find(s => s.id === template);
  if (!tpl) return { ok: false, text: `Không thấy kịch bản mã ${template} trong Kho IBB5 hay trên Chốt Care. Gõ /kichban để xem.` };
  pending = { at: Date.now(), jobId: null, test: true, area: 'gửi thử', keywords: 'thử',
    groups: [{ segment: 'customer', label: 'Gửi thử', template: script ? null : template, templateName: tpl.name, script, list: phones.map(p => ({ phone: p, key: null })), over: 0, skipped: {} }] };
  return { ok: true, text: [`🧪 Gửi THỬ qua Chốt Care bằng kịch bản ${script ? `${script.code} "${tpl.name}" (Kho IBB5)` : `mẫu "${tpl.name}" (#${template})`}`,
    `Tới ${phones.length} số: ${phones.join(', ')}`,
    script ? 'Tài khoản gửi, khung giờ, thời gian chờ lấy theo kịch bản "CẤU HÌNH" của bạn trên Chốt Care (không có thì kịch bản mới nhất).' : 'Chốt Care chỉ gửi trong khung giờ và theo thời gian chờ đã đặt trong kịch bản mẫu.',
    'Đúng thì bấm /xacnhan, sai thì /huy. Nhận được tin thì trả lời lại 1 câu để thử báo phản hồi.'].join('\n') };
}

export function cancelOutreach() { const had = !!pending; pending = null; return had; }

// ---------- /xacnhan: tạo kịch bản + chạy ----------
export async function confirmOutreach() {
  if (!hasPendingOutreach()) { pending = null; return { ok: false, text: 'Không có lệnh gửi nào đang chờ (hoặc đã quá 10 phút). Gõ lại /gui.' }; }
  const p = pending; pending = null;
  const st = await getState();
  const tool = p.tool || 'chot_care';
  if (tool === 'top_zalo') return confirmTopZalo(p, st);
  const lines = ['🚀 Đã tạo và chạy chiến dịch trên Chốt Care:'];
  const created = [];
  for (const g of p.groups) {
    if (!g.list.length) continue;
    if (!p.test) {          // giữ chỗ trong sổ chung ngay trước khi gửi (người khác vừa giữ thì bỏ)
      const r = await registry(g.list.map(x => x.phone), true, null, tool);
      const ok = new Set(r.allowed);
      g.list = g.list.filter(x => ok.has(x.phone));
      if (!g.list.length) { lines.push(`• ${g.label}: các số vừa được người khác giữ, không gửi.`); continue; }
    }
    const name = `GM ${today()} ${g.label} – ${p.keywords} – ${p.area}`.slice(0, 120);
    const r = g.script ? await cc.createFromContent(g.script.contents, name, g.list.map(x => x.phone), g.script.images || [])
      : await cc.createFromTemplate(g.template, name, g.list.map(x => x.phone));
    await cc.start([r.id]);
    const lic = await getLicense().catch(() => null);
    const camp = { ccId: r.id, tool: 'chot_care', source: p.source || 'maps', info: sheetInfo(g.list), name, segment: g.segment, jobId: p.jobId, template: g.template, templateName: g.templateName, scriptCode: g.script ? g.script.code : null, keywords: p.keywords, area: p.area,
      createdBy: lic ? lic.username : '', ver: 1, startedAt: Date.now(),
      lastCheck: Date.now() - 60000, phones: Object.fromEntries(g.list.map(x => [x.phone, x.key])), replies: 0, active: true };
    st.campaigns.push(camp);
    if (!p.test) for (const x of g.list) st.contacted[x.phone] = Date.now();
    camp.test = !!p.test;
    created.push(camp);
    // đánh dấu trên dữ liệu địa điểm
    for (const x of g.list) {
      if (!x.key) continue;
      const rec = await db.get('places', x.key);
      if (rec) { rec.outreach = { ccId: r.id, segment: g.segment, at: Date.now(), status: 'Đã đưa vào chiến dịch' }; await db.put('places', rec); }
    }
    lines.push(`• ${g.label}: kịch bản #${r.id} "${name}" · ${fmtN(r.count)} số · ${r.accounts} tài khoản gửi · khung giờ ${String(r.from || '').slice(0, 5)}–${String(r.to || '').slice(0, 5)}` + (g.script ? `\n  nội dung: kịch bản ${g.script.code} (Kho IBB5)${r.images ? ` · kèm ${r.images} ảnh` : ''} · cài đặt gửi lấy từ "${r.base || ''}"` : ''));
  }
  await setState(st);
  ensureWatcher();
  syncDashboard().catch(() => {});
  lines.push('', `Khách / đối tác trả lời sẽ được báo về đây (kiểm tra ${WATCH_MINUTES} phút/lần). Gõ /phanhoi để xem tổng hợp.`);
  return { ok: true, text: lines.join('\n') };
}

// Top Zalo (phần mềm cài máy): giữ số trong sổ chung, gửi file Excel để nhân viên nhập vào Top Zalo.
// Phản hồi được ghi nhận bằng lệnh /phanhoi <SĐT> <nội dung> trên Telegram (dashboard xử lý).
async function confirmTopZalo(p, st) {
  const lines = ['🟦 Đã chuẩn bị danh sách cho Top Zalo:'];
  const lic = await getLicense().catch(() => null);
  let i = 0, bot = null;
  for (const g of p.groups) {
    if (!g.list.length) continue;
    const id = Date.now() + (i++);
    const r = await registry(g.list.map(x => x.phone), true, 'tz-' + id, 'top_zalo');
    const ok = new Set(r.allowed);
    const list = g.list.filter(x => ok.has(x.phone));
    if (!list.length) { lines.push(`• ${g.label}: các số vừa được người khác giữ, không có số nào.`); continue; }
    const rows = [];
    for (const x of list) {
      const rec = x.key ? await db.get('places', x.key).catch(() => null) : null;
      const k = rec && !rec.segment ? { ...rec, ...classifyPlace(rec) } : rec;
      if (!rec && x.info) { rows.push([x.phone, x.info.name, '', '', x.info.address, x.info.ward]); continue; }   // data trang tính
      rows.push([x.phone, rec ? rec.name : '', k ? k.model || '' : '', k ? k.offer || '' : '', rec ? rec.address || '' : '', rec ? rec.realWard || rec.ward || '' : '']);
    }
    const name = `GM ${today()} ${g.label} – ${p.keywords} – ${p.area}`.slice(0, 120);
    const blob = await buildXlsx([{ name: g.label, columns: [{ header: 'Số điện thoại', width: 16 }, { header: 'Tên', width: 36 }, { header: 'Mô hình', width: 22 }, { header: 'Gợi ý dịch vụ', width: 28 }, { header: 'Địa chỉ', width: 55 }, { header: 'Phường/Xã', width: 22 }], rows }]);
    const file = `TopZalo_${g.segment === 'partner' ? 'DoiTac' : 'KHTN'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let j = 0; j < buf.length; j += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(j, j + 0x8000));
    await device.api('file', { name: file, base64: btoa(s), caption: `${name}\n${fmtN(list.length)} số – nhập file này vào Top Zalo để gửi.` }, 90000);
    const camp = { ccId: id, tool: 'top_zalo', source: p.source || 'maps', info: sheetInfo(list), name, segment: g.segment, jobId: p.jobId, template: null, templateName: g.script ? g.script.name : '', scriptCode: g.script ? g.script.code : null, keywords: p.keywords, area: p.area,
      createdBy: lic ? lic.username : '', ver: 1, startedAt: Date.now(), lastCheck: Date.now(),
      phones: Object.fromEntries(list.map(x => [x.phone, x.key])), replies: 0, active: false };
    st.campaigns.push(camp);
    for (const x of list) st.contacted[x.phone] = Date.now();
    for (const x of list) {
      if (!x.key) continue;
      const rec = await db.get('places', x.key);
      if (rec) { rec.outreach = { tool: 'top_zalo', id, segment: g.segment, at: Date.now(), status: 'Đã xuất cho Top Zalo' }; await db.put('places', rec); }
    }
    lines.push(`• ${g.label}: ${fmtN(list.length)} số – file ${file}${r.blocked ? ` (bỏ ${fmtN(r.blocked)} số người khác vừa giữ)` : ''}`);
    // Trợ lý Top Zalo (chương trình trên máy có Top Zalo): tự điền danh sách + nội dung + ảnh – mỗi lần một nhóm, KHÔNG tự chạy
    if (!bot) {
      bot = await device.api('tzjob', { campaignId: 'tz-' + id, name, label: g.label, scriptCode: g.script ? g.script.code : null, phones: list.map(x => x.phone),
        content: g.script ? g.script.contents[0] || '' : '', images: g.script ? (g.script.images || []).map(im => ({ name: im.name, url: im.url })) : [] }, 30000).catch(e => ({ ok: false, error: e.message }));
      bot.label = g.label;
    } else if (bot.queued) lines.push(`  (Trợ lý Top Zalo chỉ điền một nhóm mỗi lần – nhóm này nạp file bằng tay, hoặc gửi riêng sau.)`);
    if (g.script) {
      lines.push(`  📄 Nội dung – kịch bản ${g.script.code} "${g.script.name}" (Kho IBB5):`);
      g.script.contents.forEach((c, k) => lines.push(g.script.contents.length > 1 ? `  — Bản ${k + 1} —` : '', c));
      if ((g.script.images || []).length) lines.push(`  🖼 Kèm ${g.script.images.length} ảnh: gõ /kichban ${g.script.code} để bot gửi ảnh, rồi đính kèm trên Top Zalo.`);
    }
  }
  await setState(st);
  syncDashboard().catch(() => {});
  if (bot && bot.queued) lines.push('', `🤖 Trợ lý Top Zalo đang tự điền nhóm ${bot.label} (danh sách, nội dung, ảnh) vào Top Zalo – sẽ báo lại khi xong.`, 'Kiểm tra trên Top Zalo rồi gõ /chaytz để bấm Chạy gửi (/dungtz để dừng).');
  else lines.push('', 'Nạp file vào Top Zalo, dán nội dung kịch bản rồi chạy.' + (bot && bot.reason ? ` (${bot.reason} – cài "Theo dõi + Trợ lý Top Zalo" để tự điền.)` : ''));
  lines.push('Khách trả lời → máy Theo dõi Top Zalo tự ghi nhận (hoặc /phanhoi <SĐT> <nội dung>).');
  return { ok: true, text: lines.join('\n') };
}

// ---------- Canh phản hồi ----------
export async function ensureWatcher() {
  // tạo lại mỗi lần sẽ đặt lại bộ đếm giờ → chỉ tạo khi chưa có
  if (await chrome.alarms.get('outreach-watch')) return;
  chrome.alarms.create('outreach-watch', { periodInMinutes: WATCH_MINUTES });
}
let watching = false;
// ---------- Nhận chiến dịch nhân viên TỰ NẠP DATA trên Chốt Care (không qua quét Maps) ----------
// 5 phút/lần: kịch bản đang chạy, hoặc kịch bản mới tạo sau khi bật tính năng và đã chạy, mà GM Scanner chưa quản lý
// → thêm vào danh sách theo dõi phản hồi, báo Telegram, đẩy dashboard (nguồn "nạp data").
// Bỏ qua: kịch bản chưa chạy lần nào (mẫu / nháp), kịch bản mẫu GM đã dùng để chép.
const ADOPT_MINUTES = 5;
const segmentByName = (name) => (/doi\s*tac|ctv|gioi\s*thieu/.test(String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')) ? 'partner' : 'customer');
async function adoptChotCare(st) {
  if (!device.api || !device.connected || device.tool !== 'chot_care' || Date.now() - (st.lastAdopt || 0) < ADOPT_MINUTES * 60e3) return false;
  st.lastAdopt = Date.now();
  let list;
  try { list = await (await bgCc()).listScripts(); } catch { return true; }          // chưa đăng nhập Chốt Care: thử lại lần sau
  const maxId = Math.max(0, ...list.map(s => Number(s.id) || 0));
  if (st.ccSeenMax == null) st.ccSeenMax = maxId;                        // lần đầu: chỉ nhận kịch bản đang chạy
  const known = new Set(st.campaigns.filter(c => c.tool !== 'top_zalo').map(c => c.ccId));
  const templates = new Set(st.campaigns.map(c => c.template).filter(Boolean));
  const lic = await getLicense().catch(() => null);
  for (const s of list) {
    if (known.has(s.id) || templates.has(s.id) || s.status == null) continue;
    if (!(s.status === 1 || s.id > st.ccSeenMax)) continue;
    let d;
    try { d = await (await bgCc()).phones(s.id); } catch { continue; }
    if (!d.phones.length) continue;
    const r = await registry(d.phones, true, 'cc-' + s.id, 'chot_care').catch(() => ({ blocked: 0, byOwner: {} }));
    const now = Date.now();
    const camp = { ccId: s.id, tool: 'chot_care', source: 'import', name: s.name || ('Chốt Care #' + s.id), segment: segmentByName(s.name), jobId: null, template: null, templateName: '',
      keywords: '', area: '', createdBy: lic ? lic.username : '', ver: 1, startedAt: now, lastCheck: now - 10 * 60e3,
      phones: Object.fromEntries(d.phones.map(p => [p, null])), replies: 0, active: true };
    st.campaigns.push(camp);
    for (const p of d.phones) if (!st.contacted[p]) st.contacted[p] = now;
    await notify([
      `📥 Đã nhận chiến dịch Chốt Care bạn tự chạy: ${camp.name} (#${s.id})`,
      `• ${fmtN(d.phones.length)} số – khách trả lời sẽ được báo về đây và ghi lên dashboard.`,
      r.blocked ? `⚠️ ${fmtN(r.blocked)} số trong danh sách đã có người khác trong phòng nhắn trong 60 ngày (${ownerNote(r.byOwner)}).` : '',
    ].filter(Boolean).join('\n'), { kind: 'import', log: `Nạp ${d.phones.length} số vào Chốt Care – ${camp.name}` });
  }
  st.ccSeenMax = Math.max(st.ccSeenMax, maxId);
  return true;
}

export async function checkReplies() {
  if (watching) return;
  watching = true;
  try {
    const st = await getState();
    if (await adoptChotCare(st).catch(e => { console.warn('adopt', e); return false; })) await setState(st);
    const active = st.campaigns.filter(c => c.active && c.tool !== 'top_zalo' && Date.now() - c.startedAt < 30 * 86400e3);   // theo dõi 30 ngày (Chốt Care)
    if (!active.length) return;
    const since = Math.min(...active.map(c => c.lastCheck)) - 120000;   // lùi 2 phút cho chắc
    const phoneToCamp = new Map();
    for (const c of active) for (const ph of Object.keys(c.phones)) phoneToCamp.set(ph, c);
    const replies = await (await bgCc()).replies(since, [...phoneToCamp.keys()]);
    const now = Date.now();
    for (const r of replies) {
      const camp = phoneToCamp.get(r.phone);
      if (!camp) continue;
      const prev = st.replied[r.phone];
      if (prev && prev.lastTs >= r.lastTs) continue;          // đã báo tin này rồi
      const first = !prev;
      st.replied[r.phone] = { ccId: camp.ccId, firstTs: prev ? prev.firstTs : r.firstTs, lastTs: r.lastTs, text: r.text };
      if (first) camp.replies = (camp.replies || 0) + 1;
      camp.ver = (camp.ver || 0) + 1;
      st.replied[r.phone].account = r.account;
      if (r.name) st.replied[r.phone].name = r.name;
      st.replied[r.phone].count = (prev ? prev.count || 1 : 0) + 1;
      const key = camp.phones[r.phone];
      const rec = key ? await db.get('places', key).catch(() => null) : null;
      if (rec) {
        rec.outreach = { ...(rec.outreach || {}), status: 'Đã phản hồi', replyAt: r.lastTs, replyText: r.text, replyAccount: r.account };
        await db.put('places', rec);
      }
      const who = camp.test ? '🧪 PHẢN HỒI (gửi thử)' : camp.segment === 'partner' ? '🤝 ĐỐI TÁC phản hồi' : '🙋 KHTN phản hồi';
      await notify([
        `${who}${first ? '' : ' (tin mới)'}`,
        `${rec ? rec.name : r.name} · ${r.phone}`,
        rec ? `${rec.category || ''}${rec.model ? ' · ' + rec.model : ''}` : '',
        rec ? `📍 ${rec.address || ''}${rec.realWard ? ' (' + rec.realWard + ')' : ''}` : '',
        `💬 "${r.text}"`,
        `Zalo nhận: ${r.account} · chiến dịch #${camp.ccId}`,
        rec && rec.offer ? `Gợi ý: ${rec.offer}` : '',
        `⏰ Trả lời khách xong gõ: /xong ${r.phone} (quá 5 phút sẽ nhắc, 15 phút báo Trưởng phòng)`,
      ].filter(Boolean).join('\n'));
    }
    for (const c of active) c.lastCheck = now;
    await setState(st);
    await syncDashboard().catch(e => console.warn('outreach sync', e));
  } catch (e) {
    console.warn('outreach watcher', e);
  } finally { watching = false; }
}

// ---------- Bot Kiểm duyệt yêu cầu đồng bộ lại ----------
// Chỉ ĐỌC lại danh sách số của kịch bản trên Chốt Care rồi đẩy số liệu về dashboard. Không tạo, không chạy, không gửi tin nào.
// Có campaignId: đúng chiến dịch đó; không có: mọi chiến dịch tạo trong 24 giờ qua.
export async function resyncOutreach(campaignId) {
  for (let i = 0; i < 30 && watching; i++) await new Promise(r => setTimeout(r, 1000));
  if (watching) return { ok: false, text: 'Máy đang bận canh phản hồi.' };
  watching = true;                                   // giữ chỗ để lượt canh phản hồi không ghi đè danh sách
  try {
    const st = await getState(), now = Date.now(), idOf = c => (c.tool === 'top_zalo' ? 'tz-' : 'cc-') + c.ccId;
    const list = st.campaigns.filter(c => !c.foreign && (campaignId ? idOf(c) === campaignId : now - c.startedAt < 86400e3));
    let added = 0;
    for (const c of list) {
      if (c.tool !== 'top_zalo' && !c.test) {
        const d = await (await bgCc()).phones(c.ccId).catch(() => null);
        const more = d && !d.__error ? (d.phones || []).filter(p => !Object.hasOwn(c.phones, p)) : [];
        if (more.length) {                           // số thêm vào kịch bản sau khi chạy: ghi sổ chung (bot đối chiếu số chặn) rồi theo dõi phản hồi
          await registry(more, true, idOf(c), 'chot_care');
          for (const p of more) { c.phones[p] = null; if (!st.contacted[p]) st.contacted[p] = now; }
          added += more.length;
        }
      }
      c.ver = (c.ver || 0) + 1;
    }
    if (list.length) await setState(st);
    const r = await syncDashboard();
    return { ok: !!r.ok, found: list.length, added, text: '' };
  } finally { watching = false; }
}

// ---------- Đẩy dữ liệu về IBB5 Dashboard ----------
// Gửi chiến dịch chưa đồng bộ (vừa tạo / có phản hồi mới) và làm mới số liệu gửi của chiến dịch đang chạy mỗi 30 phút.
// Lỗi mạng: giữ cờ chưa đồng bộ để lần canh sau gửi lại (dashboard ghi đè theo chiến dịch + SĐT nên gửi lại không nhân đôi).
let syncing = false;
export async function syncDashboard(force = false) {
  if (!pushDash || syncing) return { ok: false, skipped: true };
  syncing = true;
  try {
    const st = await getState();
    const now = Date.now();
    const due = st.campaigns.filter(c => !c.foreign && (force || (c.ver || 0) !== (c.syncedVer ?? -1) || (c.active && now - c.startedAt < 30 * 86400e3 && now - (c.syncedAt || 0) > 30 * 60e3)));
    let sent = 0;
    for (const c of due) {
      let s = null;
      if (c.tool !== 'top_zalo') { try { s = await (await bgCc()).stats(c.ccId); } catch (e) { /* Chốt Care chưa sẵn sàng: vẫn đẩy phần còn lại */ } }
      if (s && s.__error) s = null;
      const contacts = [];
      for (const [phone, key] of Object.entries(c.phones)) {
        const rec = key ? await db.get('places', key).catch(() => null) : null;
        const inf = (!rec && c.info && c.info[phone]) || {};
        const rp = st.replied[phone] && st.replied[phone].ccId === c.ccId ? st.replied[phone] : null;
        const k = rec && !rec.segment ? { ...rec, ...classifyPlace(rec) } : rec;
        contacts.push({ ccId: c.ccId, tool: c.tool || 'chot_care', phone, placeId: rec ? rec.id : null, name: rec ? rec.name : inf.name || (rp && rp.name) || '', category: rec ? rec.category : '',
          model: k ? k.model : '', offer: k ? k.offer : '', address: rec ? rec.address : inf.address || '',
          ward: rec ? rec.realWard || rec.ward : inf.ward || '', province: rec ? rec.realProvince || rec.province : '', mapsUrl: rec ? rec.link : '',
          firstReplyAt: rp ? rp.firstTs : null, lastReplyAt: rp ? rp.lastTs : null, replyText: rp ? rp.text : '', replyCount: rp ? rp.count || 1 : 0, zaloAccount: rp ? rp.account || '' : '' });
      }
      const campaign = { ccId: c.ccId, tool: c.tool || 'chot_care', source: c.source || 'maps', name: c.name, segment: c.segment, test: !!c.test, template: c.template, templateName: c.templateName || '', scriptCode: c.scriptCode || null,
        keywords: c.keywords || '', area: c.area || '', createdBy: c.createdBy || '', startedAt: c.startedAt, phonesCount: contacts.length,
        sentSuccess: s ? s.success : null, sentFailed: s ? s.failed : null, ccStatus: s && Number.isInteger(s.status) ? s.status : null };
      let r;
      try { r = await pushDash({ campaigns: [campaign], contacts }); }
      catch (e) {
        // Chiến dịch đã được ghi cho nhân viên khác (dùng chung tài khoản Chốt Care, hoặc TP chuyển chủ):
        // máy này ngừng theo dõi để không báo phản hồi nhầm người.
        if (/thuộc nhân viên khác/.test(e && e.message)) { c.foreign = true; continue; }
        throw e;
      }
      if (!r || r.error || r.ok === false) throw new Error((r && r.error) || 'Dashboard chưa nhận dữ liệu');
      // AI trên dashboard soạn sẵn câu trả lời cho tin mới => gửi kèm về Telegram để anh chép rồi gửi
      for (const g of r.suggestions || []) {
        await notify([`🤖 Gợi ý trả lời cho ${g.name || g.phone} · ${g.phone}`, [g.intent, g.package].filter(Boolean).join(' · '), '', g.reply, '', g.next ? '➡ ' + g.next : '',
          '(AI soạn – anh xem lại trước khi gửi qua Zalo/Chốt Care)'].filter((x, i) => x || i === 2 || i === 4).join('\n'));
      }
      c.sentVer = c.ver || 0; c.syncedAt = Date.now(); sent++;
    }
    const foreign = due.filter(c => c.foreign);
    if (foreign.length) {
      const fresh = await getState();
      for (const c of foreign) { const x = fresh.campaigns.find(y => y.ccId === c.ccId); if (x) { x.foreign = true; x.active = false; } }
      await setState(fresh);
      await notify(`ℹ️ Máy này ngừng theo dõi ${foreign.length} chiến dịch đã thuộc nhân viên khác trên dashboard: ${foreign.map(c => c.name).join(', ').slice(0, 300)}`, { kind: 'info' });
    }
    if (sent) {
      const fresh = await getState();          // ghi lại cờ đồng bộ, không đè dữ liệu phản hồi vừa thay đổi
      for (const c of due) { const x = fresh.campaigns.find(y => y.ccId === c.ccId); if (x && c.syncedAt) { x.syncedVer = c.sentVer; x.syncedAt = c.syncedAt; } }
      await setState(fresh);
    }
    return { ok: true, sent };
  } finally { syncing = false; }
}

// ---------- /phanhoi ----------
export async function outreachSummary() {
  const st = await getState();
  const camps = st.campaigns.filter(c => !c.foreign).slice(-8).reverse();
  if (!camps.length) return 'Chưa có chiến dịch tiếp cận nào. Gõ /kichban rồi /gui để bắt đầu.';
  const lines = ['📊 Chiến dịch tiếp cận gần đây:'];
  for (const c of camps) {
    let s = null;
    try { s = await cc.stats(c.ccId); } catch (e) { /* Chốt Care chưa mở / hết phiên */ }
    const total = Object.keys(c.phones).length;
    const rate = s && s.success ? Math.round((c.replies || 0) / s.success * 1000) / 10 : 0;
    lines.push('', `#${c.ccId} ${c.name}`,
      s ? `Gửi: ${fmtN(s.success)} thành công · ${fmtN(s.failed)} lỗi / ${fmtN(total)} số · ${CC_STATUS[s.status] || ''}` : `${fmtN(total)} số (chưa đọc được thống kê Chốt Care)`,
      `Phản hồi: ${fmtN(c.replies || 0)}${s && s.success ? ` (${rate}% trên số đã gửi)` : ''}`);
  }
  const recent = Object.entries(st.replied).sort((a, b) => b[1].lastTs - a[1].lastTs).slice(0, 5);
  if (recent.length) {
    lines.push('', '🕒 Phản hồi mới nhất:');
    for (const [ph, r] of recent) lines.push(`• ${ph}: "${String(r.text).slice(0, 80)}"`);
  }
  return lines.join('\n');
}
