import { gmRelease } from './_zaloMapsRelease.js';
import { teamOf } from '../js/dailyReportModel.js';
import { canOperateDigitalOffice } from '../js/digitalWorkerAccess.js';
// AI Zalo Maps – trung tâm điều khiển Digital Worker trên dashboard.
// • Bot Telegram chung (webhook): mỗi nhân viên liên kết Telegram với tài khoản dashboard bằng mã /lienket.
// • Mỗi máy GM Scanner có khóa riêng (chỉ lưu SHA-256), hỏi lệnh qua hàm zm_poll trên Supabase, gửi kết quả về đây.
// • Sổ liên hệ chung: số đã được người khác nhắn trong 60 ngày thì không ai khác được nhắn lại.
// • Phân quyền: nhân viên chỉ thấy của mình, Trưởng phòng thấy toàn phòng.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';
import { importTopZaloFile, importRepliesFile, isReplyCaption } from './_zaloMapsImport.js';
import { topZaloSync, isWatch, TZ_NAME } from './_zaloMapsTopZalo.js';
import { tzJob, tzBotCommand, tzBotOf, tzBotLine } from './_zaloMapsTzBot.js';
import { afterTick, tzFail } from './_zaloMapsGateAfter.js';
import { gateCheck, gateManual, gateSummary, gateOffice, gateBlocklist } from './_zaloMapsGate.js';
import { scanCheck, scanHold, rescanResult } from './_zaloMapsGateScan.js';
import { lookupCheck } from './_zaloMapsGateFlow.js';
import { REPLY_RULES, REPLY_RULES_LINES } from '../js/zaloMapsRules.js';
import { listSheets, fetchSheet, sheetCommand, guiSheetNo, parseSheetFilters, filterSheet, deviceText, checkText, SHARE_HELP, MAX_ROWS, TEMPLATE_URL } from './_zaloMapsSheets.js';
import { listScripts, scriptsText, scriptDetail, scriptsForDevice, withImageUrls, saleInfo, saleCommand, missingVars, guiCodes, guiPairs, MISSING_HELP } from './_zaloMapsScripts.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
const sha = v => createHash('sha256').update(String(v)).digest('hex');
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
export const TOOLS = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
export const REGISTRY_DAYS = 60;
const ONLINE_MS = 90_000;

// ---------------- Telegram ----------------
let secretCache = { at: 0, v: null };
export async function tgSecrets(admin) {
  if (secretCache.v && Date.now() - secretCache.at < 300_000) return secretCache.v;
  const rows = checked(await admin.from('zm_secrets').select('key,value'));
  const v = Object.fromEntries(rows.map(r => [r.key, r.value]));
  secretCache = { at: Date.now(), v };
  return v;
}
async function tg(admin, method, payload, isForm = false) {
  const { telegram_bot_token: token } = await tgSecrets(admin);
  if (!token) throw Error('Chưa cài bot Telegram cho dashboard.');
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, isForm ? { method: 'POST', body: payload, signal: AbortSignal.timeout(25000) }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw Error('Telegram: ' + (j.description || r.status));
  return j.result;
}
export async function tgText(admin, chatId, text) {
  const parts = String(text || '').match(/[\s\S]{1,3900}/g) || [];
  for (const p of parts) await tg(admin, 'sendMessage', { chat_id: chatId, text: p, disable_web_page_preview: true });
}
async function tgFile(admin, chatId, name, buf, caption) {
  const f = new FormData();
  f.append('chat_id', String(chatId));
  if (caption) f.append('caption', str(caption, 1000));
  f.append('document', new Blob([buf]), name);
  return tg(admin, 'sendDocument', f, true);
}
let botName = '';
async function botUsername(admin) {
  if (botName) return botName;
  try { botName = (await tg(admin, 'getMe', {})).username || ''; } catch { botName = ''; }
  return botName;
}
async function chatOf(admin, profileId) {
  const row = checked(await admin.from('zm_telegram_links').select('chat_id').eq('profile_id', profileId).maybeSingle());
  return row ? row.chat_id : null;
}
export async function notifyProfile(admin, profileId, text) {
  const chat = await chatOf(admin, profileId);
  if (chat) await tgText(admin, chat, text);
  return !!chat;
}
// Báo tất cả Trưởng phòng (trừ chính người vi phạm)
export async function notifyManagers(admin, exceptId, text) {
  const bosses = checked(await admin.from('profiles').select('id').eq('role', 'manager'));
  for (const b of bosses) if (b.id !== exceptId) await notifyProfile(admin, b.id, text).catch(() => false);
}
const gateDeps = { logEvent, notifyManagers, notifyProfile };
export const gateTick = admin => afterTick(admin, gateDeps);
async function logEvent(admin, profileId, kind, text) {
  await admin.from('zm_events').insert({ profile_id: profileId, kind: str(kind, 30), text: str(text, 500) });
}

// ---------------- Lệnh ----------------
const toKey = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
export const DEVICE_COMMANDS = {
  '/gm': () => ({ type: 'status' }), '/quet': a => ({ type: 'plan', args: { text: a } }), '/xacnhan': () => ({ type: 'confirm' }),
  '/huy': () => ({ type: 'cancel' }), '/tamdung': () => ({ type: 'pause' }), '/tieptuc': () => ({ type: 'resume' }), '/dung': () => ({ type: 'stop' }),
  '/lichsu': () => ({ type: 'history' }), '/xuat': a => ({ type: 'export', args: { n: a } }), '/cuaso': () => ({ type: 'focus' }),
  '/kichban': () => ({ type: 'templates' }), '/gui': a => ({ type: 'outreach', args: { text: a } }),
};
const SERVER_COMMANDS = ['/trogiup', '/start', '/help', '/lienket', '/trangthai', '/phanhoi', '/xong', '/nap', '/congcu', '/tongquan', '/sdt', '/trangtinh', '/chaytz', '/dungtz', '/dientz'];
const KNOWN = [...Object.keys(DEVICE_COMMANDS), ...SERVER_COMMANDS];

export function parseCommand(raw) {
  const m = String(raw || '').trim().match(/^(\S+)\s*([\s\S]*)$/) || [];
  let cmd = toKey(m[1]).replace(/@.*$/, ''), args = (m[2] || '').trim();
  if (!KNOWN.includes(cmd) && args) {               // "/xác nhận", "/tạm dừng"
    const [w, ...rest] = args.split(/\s+/);
    if (KNOWN.includes(cmd + toKey(w))) { cmd = cmd + toKey(w); args = rest.join(' '); }
  }
  return { cmd, args, known: KNOWN.includes(cmd) };
}

export const HELP = [
  '🤖 AI ZALO MAPS – IBB5',
  '/trangthai — máy GM Scanner của bạn có đang kết nối không',
  '',
  '📍 Quét Google Maps',
  '/quet <ngành nghề>, <phường/xã hoặc đường>, <tỉnh>',
  '   vd: /quet quán cà phê, Thanh Khê, Đà Nẵng',
  '/xacnhan — bắt đầu · /huy — bỏ',
  '/gm — tiến độ · /tamdung · /tieptuc · /dung',
  '/lichsu — các phiên gần đây · /xuat [số] — file Excel',
  '',
  '📨 Gửi Zalo (Chốt Care hoặc Top Zalo)',
  '/congcu — xem / đổi công cụ gửi (vd: /congcu topzalo)',
  '/kichban — Kho kịch bản IBB5 · /kichban <mã> — xem nội dung',
  '/sdt 0905xxxxxx [tên xưng] — SĐT liên hệ điền vào kịch bản',
  '/gui <số phiên> doitac <mã> khtn <mã> → /xacnhan',
  '   vd: /gui 1 khtn 3 (Chốt Care chạy luôn; Top Zalo nhận file + nội dung)',
  '🤖 Trợ lý Top Zalo (máy có cài): /xacnhan là tự điền danh sách + nội dung + ảnh vào Top Zalo',
  '/chaytz — bấm Chạy gửi · /dungtz — bấm Dừng gửi · /dientz — điền lại nếu lần trước chưa điền được',
  '📗 Data từ trang tính của bạn (thay cho phiên quét Maps)',
  '/trangtinh — xem / thêm trang tính · /trangtinh <link> [tên]',
  '/gui tt khtn 3 — gửi data trang tính 1 bằng kịch bản 3 (tt2 = trang tính 2)',
  '   lọc thêm: khcu · nhom chu tro · nguon maps · tu 01/12 den 15/12 · thang 12',
  '/trangtinh mau — mẫu trang tính chung IBB5',
  '📥 Tự nạp data (không quét Maps)',
  'Chốt Care: tạo và chạy chiến dịch trên Chốt Care như thường – hệ thống tự nhận, tự báo phản hồi',
  'Top Zalo: gửi file Excel/CSV danh sách vào đây TRƯỚC khi nạp Top Zalo (gõ /nap để xem hướng dẫn)',
  '',
  '/phanhoi — tổng hợp phản hồi của bạn',
  '/phanhoi <SĐT> <nội dung> — ghi nhận khách trả lời (khi dùng Top Zalo)',
  '/xong <SĐT> — đã trả lời khách (dừng nhắc)',
  '',
  '⏰ Khách trả lời mà chưa xử lý: 5 phút nhắc lần 1, 10 phút nhắc lần 2, 15 phút báo Trưởng phòng.',
  '',
  'Số đã có người trong phòng nhắn trong 60 ngày sẽ tự được bỏ qua.',
].join('\n');


const NAP_HELP = [
  '📥 NẠP DATA CÓ SẴN',
  '',
  '🟧 Chốt Care: cứ nạp danh sách và chạy kịch bản trên Chốt Care như mọi khi. GM Scanner (đang mở Chrome, đã đăng nhập Chốt Care) tự nhận chiến dịch trong vài phút, khách trả lời sẽ báo về đây và lên dashboard.',
  '',
  '🟦 Top Zalo: TRƯỚC khi nạp vào Top Zalo, gửi file Excel/CSV danh sách vào đây (gõ tên chiến dịch ở phần chú thích file nếu muốn).',
  '• Hệ thống bỏ số đã có người khác trong phòng nhắn trong 60 ngày và gửi lại file đã lọc nếu có số bị bỏ.',
  '• Khách trả lời: /phanhoi <SĐT> <nội dung>. Nhiều khách: xuất danh sách đã trả lời từ Top Zalo ra Excel, gửi vào đây với chú thích "phanhoi".',
].join('\n');

async function linkByChat(admin, chatId) {
  return checked(await admin.from('zm_telegram_links').select('profile_id,profiles(id,role,full_name,acc)').eq('chat_id', chatId).maybeSingle());
}
async function activeDevice(admin, profileId) {
  const rows = checked(await admin.from('zm_devices').select('id,tool,last_seen,status,version').eq('profile_id', profileId).is('revoked_at', null).not('name', 'like', TZ_NAME + '%').order('last_seen', { ascending: false, nullsFirst: false }).limit(1));
  return rows[0] || null;
}
// Máy mới kết nối giữ công cụ gửi của máy GM Scanner dùng gần nhất (kể cả máy vừa gỡ); chưa có máy nào thì Chốt Care
export async function lastTool(admin, profileId) {
  const rows = checked(await admin.from('zm_devices').select('tool').eq('profile_id', profileId).not('name', 'like', TZ_NAME + '%').order('last_seen', { ascending: false, nullsFirst: false }).limit(1));
  return Object.hasOwn(TOOLS, rows[0]?.tool) ? rows[0].tool : 'chot_care';
}
// GM Scanner từ bản này mới hiểu data trang tính (bản cũ sẽ lấy nhầm phiên quét Maps)
export const SHEET_MIN_VER = '3.9.0';
export const verLt = (a, b) => { const x = String(a || '0').split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
const online = d => !!(d && d.last_seen && Date.now() - Date.parse(d.last_seen) < ONLINE_MS);
const watchOnline = d => !!(d && d.last_seen && Date.now() - Date.parse(d.last_seen) < 12 * 60_000);   // máy theo dõi báo về ít nhất 5 phút/lần
// Đồng bộ bắt buộc: dùng Top Zalo thì phải có máy theo dõi đang chạy; dùng Chốt Care thì GM Scanner phải đang kết nối
export function syncState(d, w, campsAll = []) {
  const campsToday = campsAll.filter(c => Date.now() - Date.parse(c.started_at || 0) < 4 * 3600e3);   // bắt buộc trong 4 giờ sau khi chạy chiến dịch
  const usesTz = d?.tool === 'top_zalo' || campsToday.some(c => c.tool === 'top_zalo');
  const usesCc = (!d || d.tool === 'chot_care') && campsToday.some(c => c.tool === 'chot_care');
  const miss = [];
  if (usesTz && !watchOnline(w)) miss.push(w ? 'Máy theo dõi Top Zalo đang tắt' : 'Chưa cài máy theo dõi Top Zalo');
  if (usesCc && !online(d)) miss.push('GM Scanner mất kết nối');
  return { ok: !miss.length, miss, need: usesTz || usesCc };
}
const ago = t => { if (!t) return 'chưa kết nối lần nào'; const s = Math.round((Date.now() - Date.parse(t)) / 1000); return s < 90 ? `${s} giây trước` : s < 5400 ? `${Math.round(s / 60)} phút trước` : `${Math.round(s / 3600)} giờ trước`; };

// POST ?mode=tg – Telegram webhook
export async function telegramWebhook(req, res, adminOverride) {
  const ok = () => res.status(200).json({ ok: true });
  const admin = adminOverride || getSupabaseAdmin();
  const { telegram_webhook_secret: secret } = await tgSecrets(admin);
  const got = Buffer.from(String(req.headers['x-telegram-bot-api-secret-token'] || ''));
  if (!secret || got.length !== Buffer.byteLength(secret) || !timingSafeEqual(got, Buffer.from(secret))) return res.status(401).json({ ok: false });
  const msg = req.body?.message || req.body?.edited_message;
  if (!msg || !msg.chat || msg.chat.type !== 'private' || (typeof msg.text !== 'string' && !msg.document)) return ok();
  const chatId = msg.chat.id, reply = t => tgText(admin, chatId, t).catch(() => {});
  try {
    const { cmd, args, known } = parseCommand(msg.text || '');
    if (cmd === '/lienket') { await reply(await linkTelegram(admin, chatId, args, msg.from)); return ok(); }
    const link = await linkByChat(admin, chatId);
    if (!link) {
      await reply('👋 Chào bạn! Đây là AI Zalo Maps của IBB5.\nĐể dùng, mở dashboard → Nhân sự số → AI Zalo Maps → bấm "Liên kết Telegram", rồi gửi mã ở đây:\n/lienket 123456');
      return ok();
    }
    const me = link.profiles, pid = link.profile_id;
    if (msg.document) {
      await reply('⏳ Đang đọc file danh sách…');
      const { telegram_bot_token: token } = await tgSecrets(admin);
      const deps = { tg, tgFile, logEvent, notifyManagers, token };
      await reply(isReplyCaption(msg.caption) ? await importRepliesFile(admin, { pid, doc: msg.document }, deps)
        : await importTopZaloFile(admin, { pid, chatId, doc: msg.document, caption: msg.caption }, deps));
      return ok();
    }
    if (cmd === '/nap') { await reply(NAP_HELP); return ok(); }
    if (['/trogiup', '/start', '/help'].includes(cmd) || !known) { await reply((known ? '' : `Chưa hiểu lệnh "${str(msg.text, 50)}".\n\n`) + HELP); return ok(); }
    if (cmd === '/tongquan') { await reply(me.role === 'manager' ? await overviewText(admin) : 'Lệnh này dành cho Trưởng phòng.'); return ok(); }
    if (cmd === '/sdt') { await reply(await saleCommand(admin, pid, args)); return ok(); }
    if (cmd === '/trangtinh') { await reply(await sheetCommand(admin, pid, args)); return ok(); }
    if (cmd === '/xong') { await reply(await markHandled(admin, pid, args)); return ok(); }
    if (cmd === '/chaytz' || cmd === '/dungtz' || cmd === '/dientz') { await reply(await tzBotCommand(admin, pid, chatId, cmd, { checked, gate: (n) => gateBlocklist(admin, pid, { stage: 'run', tool: 'top_zalo', total: n }, gateDeps) })); return ok(); }
    if (cmd === '/phanhoi') { await reply(args ? await recordManualReply(admin, pid, args) : await replySummary(admin, pid)); return ok(); }
    const dev = await activeDevice(admin, pid);
    if (cmd === '/congcu') { await reply(await setTool(admin, pid, dev, args)); return ok(); }
    if (cmd === '/trangthai') {
      await reply(dev ? `${online(dev) ? '🟢 GM Scanner đang kết nối' : '🔴 GM Scanner mất kết nối'} (lần cuối ${ago(dev.last_seen)})\nCông cụ gửi: ${TOOLS[dev.tool]}${dev.version ? ' · bản ' + dev.version : ''}`
        : 'Chưa có máy GM Scanner nào. Vào dashboard → AI Zalo Maps → "Kết nối GM Scanner" để lấy mã.');
      if (dev?.tool === 'top_zalo') await reply(tzBotLine(await tzBotOf(admin, checked, pid)));
      return ok();
    }
    // Kho kịch bản IBB5 (chung cả phòng, cả hai kênh): trả lời ngay từ máy chủ, không cần máy GM Scanner
    const tool = dev?.tool === 'top_zalo' ? 'top_zalo' : 'chot_care';
    if (cmd === '/kichban') {
      const code = parseInt(args, 10), list = await listScripts(admin);
      const s = Number.isInteger(code) ? list.find(x => x.code === code) : null;
      await reply(Number.isInteger(code) ? scriptDetail(s, tool, await saleInfo(admin, pid)) : scriptsText(list, tool));
      if (s && (s.images || []).length) {          // ảnh đính kèm: gửi từng ảnh để nhân viên lưu / dùng trên Top Zalo
        const [withUrl] = await withImageUrls(admin, [s], 600);
        for (const im of withUrl.images) if (im.url) await tg(admin, 'sendPhoto', { chat_id: chatId, photo: im.url, caption: `Kịch bản ${s.code} · ${im.name}` }).catch(() => reply('⚠️ Chưa gửi được ảnh ' + im.name));
      }
      return ok();
    }
    if (cmd === '/quet' && !args) { await reply('Gõ ngành nghề và địa bàn, cách nhau dấu phẩy.\nvd: /quet quán cà phê, Thanh Khê, Đà Nẵng'); return ok(); }
    if (!online(dev)) { await reply(`🔌 GM Scanner của bạn đang mất kết nối (${dev ? ago(dev.last_seen) : 'chưa kết nối'}).\nKiểm tra: máy bật, Chrome mở, GM Scanner bật "Điều khiển từ xa".`); return ok(); }
    const c = DEVICE_COMMANDS[cmd](args);
    if (cmd === '/gui') {
      const me = await saleInfo(admin, pid), active = await listScripts(admin, { activeOnly: true });
      const lack = guiCodes(args).map(n => active.find(s => s.code === n)).filter(s => s && missingVars(s, me).length);
      const isTest = /^\s*th[uử]/i.test(args.normalize('NFC')), codes = guiCodes(args);
      // FTQ AI – kịch bản: phải có trong Kho, đang bật, đúng công cụ, đúng nhóm khách (gửi thử thì không xét)
      if (!isTest) {
        const hold = await scanHold(admin, pid, dev, args);          // phiên quét gần nhất chưa đủ / sai địa bàn thì chưa cho gửi
        if (hold) { await reply(hold); return ok(); }
        const bad = codes.filter(n => !active.some(s => s.code === n && s.channels.includes(tool)));
        if (bad.length) { await reply(`🛡 FTQ AI: CHƯA ĐẠT – kịch bản ${bad.join(', ')} không có trong Kho kịch bản IBB5, đang tắt hoặc không dùng cho ${TOOLS[tool]}.\nGõ /kichban để lấy mã đúng rồi gửi lại lệnh.`); return ok(); }
        const wrong = guiPairs(args).filter(([seg, n]) => (active.find(s => s.code === n)?.audience === 'partner') !== (seg === 'partner'));
        if (wrong.length) { await reply(`🛡 FTQ AI: CHƯA ĐẠT – kịch bản ${wrong.map(x => x[1]).join(', ')} không đúng nhóm khách (đối tác / khách hàng).\nGõ /kichban để chọn kịch bản đúng nhóm.`); return ok(); }
      } else {
        const phones = [...new Set((args.match(/(?:\+?84|0)\d{9}/g) || []).map(phoneOf).filter(Boolean))];
        const list = await gateBlocklist(admin, pid, { stage: 'test', tool, total: phones.length }, gateDeps);
        if (list.error) { await reply(`🛡 FTQ AI: CHƯA ĐẠT – ${list.error}.`); return ok(); }
        const hit = phones.filter(p => list.phones.has(p));
        if (hit.length) { await reply(`🛡 FTQ AI: CHƯA ĐẠT – ${hit.join(', ')} nằm trong danh sách số chặn, không được gửi.`); return ok(); }
      }
      if (lack.length) { await reply(`⚠️ Kịch bản ${lack.map(s => s.code).join(', ')}: ${MISSING_HELP}`); return ok(); }
      c.args.kho = scriptsForDevice(await withImageUrls(admin, active), tool, me);
      const no = guiSheetNo(args);
      if (no) {           // data từ trang tính của nhân viên thay cho phiên quét Maps
        if (verLt(dev.version, SHEET_MIN_VER)) { await reply(`⚠️ GM Scanner bản ${dev.version || 'cũ'} chưa đọc được trang tính. Mở Chrome cho GM Scanner tự cập nhật lên bản ${SHEET_MIN_VER} trở lên rồi gõ lại.`); return ok(); }
        const sheets = await listSheets(admin, pid), sh = sheets[no - 1];
        if (!sh) { await reply(sheets.length ? `Không có trang tính số ${no}. Gõ /trangtinh để xem danh sách.` : 'Bạn chưa khai trang tính data. Gõ /trangtinh <link trang tính> [tên].\n' + SHARE_HELP); return ok(); }
        let r;
        try { r = await fetchSheet(sh); } catch (e) { await reply(`⚠️ ${sh.name}: ${e.message}`); return ok(); }
        if (!r.rows.length) { await reply(`⚠️ ${sh.name}: không thấy số di động nào. Trang tính cần 1 cột SĐT – dùng mẫu chung: ${TEMPLATE_URL}`); return ok(); }
        const flt = parseSheetFilters(args);
        if (flt.bad) { await reply(`⚠️ Không hiểu "${flt.bad}". Ngày gõ dạng 01/12 hoặc 01/12/2026, tháng gõ "thang 12".`); return ok(); }
        const got = filterSheet(r, flt);
        if (!got.rows.length) { await reply(`🔎 Lọc ${sh.name}: ${got.notes.join(' · ') || 'tất cả'} → không có số nào.\n\n` + checkText(sh, r)); return ok(); }
        const label = [sh.name, ...got.notes.map(n => n.replace(/ \(.*\)$/, ''))].join(' · ').slice(0, 90);
        if (got.notes.length) await reply(`🔎 Lọc ${sh.name}: ${got.notes.join(' · ')} → ${got.rows.length}/${r.rows.length} số${got.over ? ` (gửi ${MAX_ROWS} số đầu, lần sau gõ lại để gửi tiếp)` : ''}`);
        c.args.text = deviceText(args);
        c.args.sheet = { no, name: label, rows: got.rows.slice(0, MAX_ROWS).map(x => ({ phone: x.phone, name: x.name, address: x.address, ward: x.ward })), noPhone: r.noPhone, dup: r.dup };
      } else if (/(?:^|\s)kh\s*c[uũ](?:\s|:|$)/i.test(args.normalize('NFC'))) { await reply('KH cũ chỉ lọc được trong data trang tính, vd: /gui tt khcu 3'); return ok(); }
    }
    checked(await admin.from('zm_commands').insert({ profile_id: pid, chat_id: chatId, type: c.type, args: c.args || {} }));
  } catch (e) {
    console.error('zalo-maps webhook:', e.code || e.message);
    await reply('⚠️ Hệ thống đang bận, bạn thử lại sau ít phút.');
  }
  return ok();
}

async function linkTelegram(admin, chatId, code, from) {
  code = String(code || '').replace(/\D/g, '');
  if (code.length !== 6) return 'Gửi đúng mã 6 số lấy trên dashboard, vd: /lienket 123456';
  const row = checked(await admin.from('zm_link_codes').update({ used_at: new Date().toISOString() }).eq('code_hash', sha(code)).is('used_at', null).gt('expires_at', new Date().toISOString()).select('profile_id').maybeSingle());
  if (!row) return 'Mã không đúng hoặc đã hết hạn (10 phút). Lấy mã mới trên dashboard.';
  await admin.from('zm_telegram_links').delete().or(`chat_id.eq.${Number(chatId)},profile_id.eq.${row.profile_id}`);
  checked(await admin.from('zm_telegram_links').insert({ chat_id: chatId, profile_id: row.profile_id, tg_name: str([from?.first_name, from?.last_name].filter(Boolean).join(' ') || from?.username, 100) }));
  const p = checked(await admin.from('profiles').select('full_name').eq('id', row.profile_id).maybeSingle());
  await logEvent(admin, row.profile_id, 'link', 'Đã liên kết Telegram');
  return `✅ Đã liên kết Telegram với tài khoản ${p?.full_name || ''}.\n\n` + HELP;
}

async function setTool(admin, pid, dev, args) {
  if (!dev) return 'Chưa có máy GM Scanner nào. Vào dashboard → AI Zalo Maps → "Kết nối GM Scanner".';
  const k = toKey(args).replace(/\s+/g, '');
  const tool = /topzalo|top/.test(k) ? 'top_zalo' : /chot|care/.test(k) ? 'chot_care' : null;
  if (!tool) return `Công cụ gửi hiện tại: ${TOOLS[dev.tool]}.\nĐổi: /congcu chotcare hoặc /congcu topzalo`;
  checked(await admin.from('zm_devices').update({ tool }).eq('profile_id', pid).is('revoked_at', null));
  await logEvent(admin, pid, 'tool', 'Đổi công cụ gửi sang ' + TOOLS[tool]);
  return `✅ Đã đổi công cụ gửi sang ${TOOLS[tool]}.`;
}

const phoneOf = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
async function recordManualReply(admin, pid, args) {
  const m = args.match(/((?:\+?84|0)[\d .]{9,13})\s*([\s\S]*)/);
  const phone = m && phoneOf(m[1]);
  if (!phone) return 'Cách ghi nhận: /phanhoi <SĐT khách> <nội dung khách trả lời>\nvd: /phanhoi 0905123456 cho em xin báo giá';
  const camps = checked(await admin.from('outreach_campaigns').select('id').eq('owner_id', pid));
  const rows = camps.length ? checked(await admin.from('outreach_contacts').select('id,name,status,reply_count,first_reply_at').in('campaign_id', camps.map(c => c.id)).eq('phone', phone).order('id', { ascending: false }).limit(1)) : [];
  if (!rows.length) return `Không thấy ${phone} trong các chiến dịch của bạn.`;
  const r = rows[0], now = new Date().toISOString();
  // Bộ quy tắc khóa: ghi nhận phản hồi = bắt đầu tính giờ nhắc 5/10/15 phút, chỉ dừng khi /xong hoặc đã nhắn lại khách
  checked(await admin.from('outreach_contacts').update({ reply_text: str(m[2], 1000) || '(khách đã trả lời)', last_reply_at: now, first_reply_at: r.first_reply_at || now,
    reply_count: (r.reply_count || 0) + 1, status: ['sent', 'replied'].includes(r.status) ? 'replied' : r.status, updated_at: now }).eq('id', r.id));
  await logEvent(admin, pid, 'reply', `Khách ${r.name || phone} phản hồi`);
  return `✅ Đã ghi nhận phản hồi của ${r.name || phone}. Trả lời khách xong gõ: /xong ${phone} (quá ${REPLY_RULES.escalate} phút hệ thống báo Trưởng phòng).`;
}

// /xong <SĐT>: đã trả lời khách → dừng nhắc. Không có SĐT: liệt kê các phản hồi đang chờ.
export async function markHandled(admin, pid, args) {
  const camps = checked(await admin.from('outreach_campaigns').select('id').eq('owner_id', pid));
  if (!camps.length) return 'Bạn chưa có chiến dịch nào.';
  const ids = camps.map(c => c.id);
  const phone = phoneOf((String(args || '').match(/(?:\+?84|0)[\d .]{9,13}/) || [])[0]);
  if (!phone) {
    const wait = checked(await admin.from('outreach_contacts').select('phone,name,last_reply_at').in('campaign_id', ids).lt('sla_level', 3).order('last_reply_at', { ascending: true }).limit(15));
    if (!wait.length) return '✅ Không có phản hồi nào đang chờ xử lý.';
    return ['⏳ Phản hồi đang chờ bạn xử lý:', ...wait.map(w => `• ${w.name || w.phone} · ${w.phone} · chờ ${Math.max(0, Math.round((Date.now() - Date.parse(w.last_reply_at)) / 60000))} phút`), '', 'Trả lời khách xong gõ: /xong <SĐT>'].join('\n');
  }
  const rows = checked(await admin.from('outreach_contacts').select('id,name').in('campaign_id', ids).eq('phone', phone).not('last_reply_at', 'is', null));
  if (!rows.length) return `Không thấy phản hồi của ${phone} trong các chiến dịch của bạn.`;
  checked(await admin.from('outreach_contacts').update({ handled_at: new Date().toISOString() }).in('id', rows.map(r => r.id)));
  await logEvent(admin, pid, 'handled', `Đã xử lý phản hồi của ${rows[0].name || phone}`);
  return `✅ Đã ghi nhận xử lý ${rows[0].name || phone} – dừng nhắc. Cập nhật kết quả (đồng ý tư vấn / ký HĐ…) trên dashboard khi có.`;
}

async function replySummary(admin, pid) {
  const camps = checked(await admin.from('outreach_campaigns').select('id,cc_id,name,tool,is_test,phones_count,sent_success,started_at').eq('owner_id', pid).order('started_at', { ascending: false }).limit(8));
  if (!camps.length) return 'Bạn chưa có chiến dịch nào. Gõ /gui để bắt đầu.';
  const contacts = checked(await admin.from('outreach_contacts').select('campaign_id,phone,name,status,reply_text,last_reply_at').in('campaign_id', camps.map(c => c.id)));
  const lines = ['📊 Chiến dịch gần đây của bạn:'];
  for (const c of camps) {
    const k = contacts.filter(x => x.campaign_id === c.id), rep = k.filter(x => x.status !== 'sent').length;
    lines.push('', `${c.tool === 'top_zalo' ? '🟦 Top Zalo' : '🟧 Chốt Care'} · ${c.name}${c.is_test ? ' (thử)' : ''}`, `${k.length} số · gửi OK ${c.sent_success ?? '—'} · phản hồi ${rep}`);
  }
  const recent = contacts.filter(x => x.last_reply_at).sort((a, b) => Date.parse(b.last_reply_at) - Date.parse(a.last_reply_at)).slice(0, 5);
  if (recent.length) { lines.push('', '🕒 Phản hồi mới nhất:'); for (const r of recent) lines.push(`• ${r.name || r.phone}: "${str(r.reply_text, 80)}"`); }
  return lines.join('\n');
}

// Thứ tự theo cấu trúc bầy của dashboard (js/staffRoster.js): Bầy 1 → 2 → 3, Trưởng phòng/ngoài danh sách sau cùng
export const byTeamOrder = (a, b) => (teamOf(a) || 9) - (teamOf(b) || 9) || String(a.acc || '').localeCompare(String(b.acc || ''));
// ---------------- Văn phòng ảo / tổng quan ----------------
const dayStartVN = () => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCHours(0, 0, 0, 0); return new Date(d - 7 * 3600e3).toISOString(); };
// Chiến dịch "đang gửi": chưa gửi hết VÀ (mới tạo ≤45 phút, hoặc đã có tin đi và tạo ≤8 giờ).
// Tạo đã lâu mà vẫn 0 gửi / 0 lỗi = đứng yên → không vẽ đường đang gửi.
// Gom việc TP đã giao còn mở theo từng nhân sự: { id, n, late } (late = có việc quá hạn, giờ VN)
export function assignLinks(tasks, assignees, ids, now = Date.now()) {
  const byTask = new Map(tasks.map(x => [x.id, x])), out = new Map(), allow = new Set(ids);
  for (const a of assignees) {
    const x = byTask.get(a.task_id);
    if (!x || !allow.has(a.assignee_id) || a.assignee_id === x.created_by) continue;
    const due = x.due_date ? Date.parse(x.due_date + 'T' + (x.due_time || '23:59:59') + '+07:00') : NaN;
    const o = out.get(a.assignee_id) || { id: a.assignee_id, n: 0, late: false };
    o.n++; if (due < now) o.late = true;
    out.set(a.assignee_id, o);
  }
  return [...out.values()];
}
// Che SĐT khách của nhân sự khác: chỉ hiện 3 số cuối
export const maskPhone = p => { const s = String(p || ''); return s.length > 3 ? '•'.repeat(Math.max(0, s.length - 3)) + s.slice(-3) : s; };
// Danh sách khách khi bấm chỉ số: k=waiting (đang chờ xử lý) | k=replies (đã trả lời, chiến dịch hôm nay)
// TP và chính nhân sự phụ trách thấy đủ SĐT + nội dung; người khác chỉ thấy 3 số cuối, không thấy nội dung.
export async function contactList(admin, caller, q) {
  if (caller.role === 'ctv') return { rows: [] };
  const people = checked(await admin.from('profiles').select('id,acc,full_name').in('role', ['manager', 'lead', 'staff']));
  const accOf = new Map(people.map(p => [p.id, p.acc || p.full_name]));
  const cols = 'campaign_id,phone,name,status,reply_text,first_reply_at,last_reply_at,sla_start,sla_level,handled_at';
  let rows;
  if (q.k === 'waiting') {
    const a = checked(await admin.from('outreach_contacts').select(cols).lt('sla_level', 3).not('sla_start', 'is', null).limit(500));
    const b = checked(await admin.from('outreach_contacts').select(cols).eq('sla_level', 3).gte('sla_start', new Date(Date.now() - 86400e3).toISOString()).is('handled_at', null).limit(500));
    rows = [...a, ...b];
  } else {
    const camps = checked(await admin.from('outreach_campaigns').select('id').eq('is_test', false).gte('started_at', dayStartVN()));
    rows = camps.length ? checked(await admin.from('outreach_contacts').select(cols).in('campaign_id', camps.map(c => c.id)).neq('status', 'sent').limit(1000)) : [];
  }
  const ids = [...new Set(rows.map(r => r.campaign_id))];
  const camps = ids.length ? checked(await admin.from('outreach_campaigns').select('id,owner_id,name,tool').in('id', ids)) : [];
  const byId = new Map(camps.map(c => [c.id, c]));
  const out = rows.map(r => {
    const c = byId.get(r.campaign_id) || {}, mine = caller.role === 'manager' || c.owner_id === caller.id;
    return { acc: accOf.get(c.owner_id) || '', team: teamOf({ acc: accOf.get(c.owner_id) }), campaign: c.name || '', tool: c.tool || '', phone: mine ? r.phone : maskPhone(r.phone), name: mine ? r.name || '' : '',
      status: r.status, text: mine ? r.reply_text || '' : '', at: r.last_reply_at || r.first_reply_at || r.sla_start, late: r.sla_level === 3, mine };
  }).sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
  return { rows: out };
}
export function sendingActive(c, now = Date.now()) {
  const phones = c.phones_count || 0, ok = c.sent_success || 0, bad = c.sent_failed || 0;
  if (!phones || ok + bad >= phones) return false;
  const age = now - Date.parse(c.started_at);
  if (!(age >= 0)) return false;
  return age <= 45 * 60e3 || (ok + bad > 0 && age <= 8 * 3600e3);
}
// Chiến dịch nhân sự TỰ nạp data và chạy trên Top Zalo (máy theo dõi tự đồng bộ): không biết trước tổng số, số gửi luôn bằng số khách
// → nhận biết bằng nhịp gửi thật: 20 phút qua còn khách mới đồng bộ về. Trợ lý đọc được nút Chạy gửi thì theo nút đó (đã dừng: chỉ giữ thêm 5 phút).
export function selfRunning(c, watch, now = Date.now()) {
  if (c?.created_by !== 'Máy theo dõi Top Zalo') return false;
  const bot = watch?.bot_seen && now - Date.parse(watch.bot_seen) < 90e3 ? watch.bot_status?.running : undefined;
  if (bot === true) return true;
  return now - Date.parse(c.updated_at) < (bot === false ? 5 : 20) * 60e3;
}
// Chiến dịch này đã qua FTQ AI: có lượt chốt ĐẠT cùng người, cùng công cụ, sát giờ tạo
export const gatePassed = (rows, c) => (rows || []).some(r => ['send', 'file'].includes(r.stage) && r.result === 'pass' && r.profile_id === c.owner_id && r.tool === c.tool && Math.abs(Date.parse(r.created_at) - Date.parse(c.started_at)) < 10 * 60e3);
export async function officeData(admin, caller) {
  const isManager = caller.role === 'manager';
  let profiles = checked(await admin.from('profiles').select('id,role,full_name,acc').in('role', ['manager', 'lead', 'staff']).order('acc')).sort(byTeamOrder);
  // Toàn bộ nhân sự và CTV (chỉ xem) được xem văn phòng cả phòng; thao tác máy vẫn theo quyền riêng
  const ids = profiles.map(p => p.id);
  const [devices, links, camps, events, gate] = await Promise.all([
    admin.from('zm_devices').select('id,profile_id,name,tool,last_seen,status,version,created_at,revoked_at,bot_seen,bot_status').in('profile_id', ids).is('revoked_at', null).then(checked),
    admin.from('zm_telegram_links').select('profile_id,tg_name,linked_at').in('profile_id', ids).then(checked),
    admin.from('outreach_campaigns').select('id,owner_id,tool,source,name,is_test,phones_count,sent_success,sent_failed,started_at,updated_at,created_by').in('owner_id', ids).gte('started_at', dayStartVN()).then(checked),
    admin.from('zm_events').select('profile_id,kind,text,created_at').in('profile_id', ids).order('created_at', { ascending: false }).limit(40).then(checked),
    gateOffice(admin, dayStartVN()),
  ]);
  const realCamps = camps.filter(c => !c.is_test);
  // Trưởng phòng / Trưởng bầy giao việc (mục Giao việc) cho nhân sự, nhân sự chưa báo xong → đường nối người giao → nhân sự
  const bossIds = profiles.filter(p => p.role === 'manager' || p.role === 'lead').map(p => p.id);
  const openTasks = bossIds.length ? checked(await admin.from('staff_tasks').select('id,created_by,due_date,due_time').in('created_by', bossIds).is('cancelled_at', null)
    .gte('created_at', new Date(Date.now() - 14 * 86400e3).toISOString()).limit(500)) : [];
  const openAssign = openTasks.length ? checked(await admin.from('staff_task_assignees').select('task_id,assignee_id').in('task_id', openTasks.map(x => x.id)).is('done_at', null).limit(2000)) : [];
  const assignsOf = bossId => assignLinks(openTasks.filter(x => x.created_by === bossId), openAssign, ids);
  // Phản hồi đang chờ xử lý (nhắc 5/10/15 phút) – tính cả chiến dịch các ngày trước
  const waitRows = checked(await admin.from('outreach_contacts').select('campaign_id,sla_start,handled_at,last_reply_at').lt('sla_level', 3).not('sla_start', 'is', null).limit(1000));
  const late = checked(await admin.from('outreach_contacts').select('campaign_id').eq('sla_level', 3).gte('sla_start', new Date(Date.now() - 86400e3).toISOString()).is('handled_at', null).limit(1000));
  const waitCamps = [...new Set([...waitRows, ...late].map(r => r.campaign_id))];
  const ownerOf = new Map(waitCamps.length ? checked(await admin.from('outreach_campaigns').select('id,owner_id').in('id', waitCamps)).map(c => [c.id, c.owner_id]) : []);
  const replies = realCamps.length ? checked(await admin.from('outreach_contacts').select('campaign_id,status').in('campaign_id', realCamps.map(c => c.id)).neq('status', 'sent')) : [];
  const desks = profiles.map(p => {
    const w = devices.filter(x => x.profile_id === p.id && isWatch(x)).sort((a, b) => Date.parse(b.last_seen || 0) - Date.parse(a.last_seen || 0))[0] || null;
    const d = devices.filter(x => x.profile_id === p.id && !isWatch(x)).sort((a, b) => Date.parse(b.last_seen || 0) - Date.parse(a.last_seen || 0))[0] || null;
    const mine = realCamps.filter(c => c.owner_id === p.id), mineIds = new Set(mine.map(c => c.id));
    // Dây chuyền của chiến dịch gần nhất hôm nay: quét Maps hoặc nạp data → gửi tin → phản hồi
    const byNew = [...mine].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)), self = byNew.find(c => selfRunning(c, w));
    const last = self && !(byNew[0] && sendingActive(byNew[0])) ? self : byNew[0];      // chiến dịch tự chạy còn đang gửi được ưu tiên hơn chiến dịch đã xong
    const flow = last ? { source: last.source || 'maps', tool: last.tool, name: last.name, phones: last.phones_count || 0, sent: last.sent_success, active: last === self || sendingActive(last), live: last === self, gated: gatePassed(gate.rows, last), replies: replies.filter(r => r.campaign_id === last.id).length } : null;
    return { id: p.id, name: p.full_name, acc: p.acc, role: p.role, team: teamOf(p), telegram: !!links.find(l => l.profile_id === p.id),
      device: d ? { online: online(d), last_seen: d.last_seen, tool: d.tool, status: d.status, version: d.version } : null,
      watch: w ? { online: watchOnline(w), last_seen: w.last_seen, status: w.status } : null,
      sync: syncState(d, w, mine),
      flow,
      assigns: bossIds.includes(p.id) ? assignsOf(p.id) : [],
      imports: mine.filter(c => c.source === 'import').length,
      waiting: waitRows.filter(r => ownerOf.get(r.campaign_id) === p.id).length,
      late: late.filter(r => ownerOf.get(r.campaign_id) === p.id).length,
      today: { campaigns: mine.length, phones: mine.reduce((s, c) => s + (c.phones_count || 0), 0), replies: replies.filter(r => mineIds.has(r.campaign_id)).length } };
  });
  const names = Object.fromEntries(profiles.map(p => [p.id, p.full_name])), accs = Object.fromEntries(profiles.map(p => [p.id, p.acc || p.full_name]));
  // danh sách chiến dịch hôm nay (không có thông tin khách) – dùng khi bấm chỉ số
  const campaigns = realCamps.map(c => ({ id: c.id, owner_id: c.owner_id, acc: accs[c.owner_id] || '', team: teamOf({ acc: accs[c.owner_id] }), name: c.name, tool: c.tool, source: c.source || 'maps',
    phones: c.phones_count || 0, sent: c.sent_success, failed: c.sent_failed, replies: replies.filter(r => r.campaign_id === c.id).length, started_at: c.started_at }))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  // Nhật ký có tên khách hàng → không gửi cho CTV; nhân sự thao tác được VP thì xem nhật ký cả phòng
  const seenEvents = caller.role === 'ctv' ? [] : canOperateDigitalOffice(caller) ? events : events.filter(e => e.profile_id === caller.id);
  const { rows: _rows, ...gateView } = gate;
  return { isManager, desks, campaigns, gate: gateView, events: seenEvents.map(e => ({ ...e, name: names[e.profile_id] || '', acc: accs[e.profile_id] || '' })),
    myDevices: devices.filter(d => d.profile_id === caller.id).map(d => ({ id: d.id, name: d.name, tool: d.tool, last_seen: d.last_seen, version: d.version, watch: isWatch(d), online: isWatch(d) ? watchOnline(d) : online(d) })),
    rules: REPLY_RULES_LINES,
    myTelegram: links.find(l => l.profile_id === caller.id) || null, bot: await botUsername(admin).catch(() => '') };
}

async function overviewText(admin) {
  const o = await officeData(admin, { role: 'manager' });
  const on = o.desks.filter(d => d.device?.online).length;
  const lines = [`🏢 AI ZALO MAPS – hôm nay`, `${on}/${o.desks.length} máy đang kết nối`];
  const active = o.desks.filter(d => d.today.campaigns || d.device?.online).sort((a, b) => b.today.phones - a.today.phones);
  for (const d of active) lines.push(`${d.device?.online ? '🟢' : '⚪'} ${d.name}: ${d.today.campaigns} chiến dịch · ${d.today.phones} số · ${d.today.replies} phản hồi`);
  if (!active.length) lines.push('Chưa có ai chạy chiến dịch hôm nay.');
  return lines.join('\n');
}

// GET/POST ?mode=zm (đăng nhập dashboard)
export async function zaloMapsUser(req, res, admin, caller) {
  const fail = (s, error) => res.status(s).json({ error });
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.view === 'stats') return res.status(200).json(await statsData(admin, caller, q));
    if (q.view === 'contacts') return res.status(200).json(await contactList(admin, caller, q));
    if (q.view === 'map') return res.status(200).json(await mapData(admin, caller, q));
    return res.status(200).json(await officeData(admin, caller));
  }
  if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
  const b = req.body || {};
  if (b.op === 'link-code') {
    const code = String(randomInt(0, 1e6)).padStart(6, '0');
    checked(await admin.from('zm_link_codes').insert({ code_hash: sha(code), profile_id: caller.id, expires_at: new Date(Date.now() + 600e3).toISOString() }));
    return res.status(200).json({ code, bot: await botUsername(admin) });
  }
  if (b.op === 'device-key') {
    const n = checked(await admin.from('zm_devices').select('id', { count: 'exact', head: false }).eq('profile_id', caller.id).is('revoked_at', null)).length;
    if (n >= 3) return fail(400, 'Mỗi người tối đa 3 máy. Gỡ máy cũ trước khi thêm.');
    const key = 'zm_' + randomBytes(24).toString('base64url');
    const watch = b.kind === 'tz';
    checked(await admin.from('zm_devices').insert({ profile_id: caller.id, name: watch ? `${TZ_NAME} ${new Date().toLocaleDateString('vi-VN')}` : (str(b.name, 60).replace(new RegExp('^' + TZ_NAME), '') || 'GM Scanner'), key_hash: sha(key), tool: watch ? 'top_zalo' : (Object.hasOwn(TOOLS, b.tool) ? b.tool : await lastTool(admin, caller.id)) }));
    await logEvent(admin, caller.id, 'device', watch ? 'Thêm máy theo dõi Top Zalo' : 'Thêm máy GM Scanner');
    return res.status(200).json({ key });
  }
  if (b.op === 'revoke' || b.op === 'tool') {
    const d = checked(await admin.from('zm_devices').select('id,profile_id').eq('id', String(b.id || '')).maybeSingle());
    if (!d || (d.profile_id !== caller.id && caller.role !== 'manager')) return fail(404, 'Không tìm thấy máy.');
    if (b.op === 'tool' && !Object.hasOwn(TOOLS, b.tool)) return fail(400, 'Công cụ không hợp lệ.');
    checked(await admin.from('zm_devices').update(b.op === 'revoke' ? { revoked_at: new Date().toISOString() } : { tool: b.tool }).eq('id', d.id));
    return res.status(200).json({ ok: true });
  }
  if (b.op === 'unlink') { checked(await admin.from('zm_telegram_links').delete().eq('profile_id', caller.id)); return res.status(200).json({ ok: true }); }
  return fail(400, 'Thao tác không hợp lệ.');
}

// ---------------- Máy GM Scanner ----------------
export async function deviceAuth(req, admin) {
  const key = String(req.headers['x-device-key'] || '');
  if (key.length < 32 || key.length > 200) return null;
  const d = checked(await admin.from('zm_devices').select('id,profile_id,tool,name,version,status').eq('key_hash', sha(key)).is('revoked_at', null).maybeSingle());
  return d || null;
}

// Lệnh /gui gần nhất lấy data từ trang tính (nạp data) hay từ phiên quét Maps
async function sourceOf(admin, pid) {
  try { const c = checked(await admin.from('zm_commands').select('text:args->>text').eq('profile_id', pid).eq('type', 'outreach').order('id', { ascending: false }).limit(1))[0]; return /^\s*tt/i.test(c?.text || '') ? 'import' : 'maps'; } catch { return 'maps'; }
}
// POST ?mode=device (header x-device-key) {op, ...}
export async function deviceApi(req, res, { admin: adminOverride, ingest, growthLookup } = {}) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (s, error) => res.status(s).json({ ok: false, error });
  try {
    if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
    const admin = adminOverride || getSupabaseAdmin();
    const dev = await deviceAuth(req, admin);
    if (!dev) return fail(401, 'Mã kết nối GM Scanner không hợp lệ hoặc đã bị gỡ.');
    const b = req.body || {}, pid = dev.profile_id;
    switch (b.op) {
      case 'hello': {
        const p = checked(await admin.from('profiles').select('full_name,acc,role').eq('id', pid).maybeSingle());
        return res.status(200).json({ ok: true, name: p?.full_name || '', acc: p?.acc || '', role: p?.role || '', tool: dev.tool, telegram: !!(await chatOf(admin, pid)) });
      }
      case 'result': {
        const id = Number(b.id);
        const c = checked(await admin.from('zm_commands').update({ status: 'done', done_at: new Date().toISOString(), result: { ok: !!b.result?.ok } }).eq('id', id).eq('profile_id', pid).select('chat_id,type,args,claimed_at').maybeSingle());
        let text = str(b.result?.text, 12000);
        if (c && text && ['outreach', 'confirm'].includes(c.type)) {       // kết quả FTQ AI đi kèm câu trả lời
          const line = await gateSummary(admin, pid, c.claimed_at, c.type === 'outreach' ? 'plan' : 'send');
          if (line) text += '\n\n' + line;
        }
        if (c?.type === 'resync') text = '';          // bot tự đồng bộ lại: im lặng, lượt soát sau tự xét kết quả
        if (c?.type === 'rescan') text = await rescanResult(admin, pid, c, b.result, gateDeps);
        if (c?.type === 'lookup') {                   // FTQ AI soát lượt tra Google Maps vừa xong
          const line = await lookupCheck(admin, pid, id, c, b.result, gateDeps).catch(e => { console.error('gate lookup:', e.code || e.message); return ''; });
          if (line && text) text += '\n\n' + line;
        }
        if (c && text && !(c.type === 'lookup' && c.args?.auto && b.result?.ok)) await tgText(admin, c.chat_id || await chatOf(admin, pid), text);
        if (c && ['plan', 'confirm', 'outreach'].includes(c.type) && b.result?.ok) await logEvent(admin, pid, c.type, str(text.split('\n')[0], 200));
        return res.status(200).json({ ok: !!c });
      }
      case 'event': {               // thông báo cho chính nhân viên (xong phiên quét, khách phản hồi…)
        await logEvent(admin, pid, b.kind || 'event', str(b.log || String(b.text || '').split('\n')[0], 300));
        let text = str(b.text, 12000);
        if (['done', 'stopped'].includes(b.kind)) {              // FTQ AI soát phiên vừa quét
          const line = await scanCheck(admin, pid, dev, b, gateDeps).catch(e => { console.error('gate scan:', e.code || e.message); return ''; });
          if (line) text = (/CHƯA ĐẠT/.test(line) ? text.replace(/\n→ Gõ \/xuat.*/, '') : text) + '\n\n' + line;
        }
        const sent = text ? await notifyProfile(admin, pid, text) : false;
        return res.status(200).json({ ok: true, sent });
      }
      case 'file': {
        const buf = Buffer.from(String(b.base64 || ''), 'base64');
        if (!buf.length || buf.length > 3_200_000) return fail(400, 'File rỗng hoặc lớn quá 3 MB.');
        const chat = await chatOf(admin, pid);
        if (!chat) return fail(400, 'Chưa liên kết Telegram.');
        await tgFile(admin, chat, str(b.name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'file.xlsx', buf, b.caption);
        return res.status(200).json({ ok: true });
      }
      case 'reserve': {             // sổ liên hệ chung toàn phòng
        const phones = [...new Set((Array.isArray(b.phones) ? b.phones : []).map(phoneOf).filter(Boolean))].slice(0, 5000);
        const tool = Object.hasOwn(TOOLS, b.tool) ? b.tool : dev.tool, campaignId = str(b.campaignId, 40) || null;
        const reserve = async list => checked(await admin.rpc('zm_reserve', { p_owner: pid, p_campaign: campaignId, p_tool: tool, p_phones: list, p_days: REGISTRY_DAYS, p_commit: b.commit === true }));
        let allowed = [], blocked = [];
        if (phones.length && /^cc-/.test(campaignId || '')) {      // chiến dịch nhân sự tự chạy trên Chốt Care: đã chạy rồi, chỉ ghi nhận + báo nếu có số chặn
          const rows = await reserve(phones);
          allowed = rows.filter(r => r.allowed).map(r => r.phone); blocked = rows.filter(r => !r.allowed);
          await gateManual(admin, { pid, phones, tool, campaign: '#' + campaignId.slice(3) }, gateDeps);
        } else if (phones.length) {
          const g = await gateCheck(admin, { pid, phones, tool, source: await sourceOf(admin, pid), stage: b.commit === true ? 'send' : 'plan', reserve }, gateDeps);
          allowed = g.allowed; blocked = g.others;
        }
        const owners = blocked.length ? checked(await admin.from('profiles').select('id,full_name').in('id', [...new Set(blocked.map(r => r.owner_id).filter(Boolean))])) : [];
        const byOwner = {};
        for (const r of blocked) { const n = (owners.find(o => o.id === r.owner_id) || {}).full_name || 'người khác'; byOwner[n] = (byOwner[n] || 0) + 1; }
        return res.status(200).json({ ok: true, allowed, blocked: blocked.length, byOwner });
      }
      case 'scan': {                // khu vực vừa quét → bản đồ nhiệt
        const row = scanRow(b);
        if (!row) return fail(400, 'Dữ liệu phiên quét không hợp lệ.');
        checked(await admin.from('zm_scans').upsert({ ...row, profile_id: pid }, { onConflict: 'profile_id,job_id' }));
        return res.status(200).json({ ok: true });
      }
      case 'tzjob': return res.status(200).json(await tzJob(admin, dev, b, { checked, chatOf, gate: (n) => gateBlocklist(admin, pid, { stage: 'run', tool: 'top_zalo', total: n }, gateDeps) }));
      case 'tz':
        try { return res.status(200).json(await topZaloSync(admin, dev, b, { checked, logEvent, notifyProfile, notifyManagers, REGISTRY_DAYS, gateManual })); }
        catch (e) { await tzFail(admin, pid, gateDeps); throw e; }
      case 'release': {             // Trưởng phòng duyệt bản GM Scanner → máy nhân viên tự nâng cấp
        const { status, error, ...r } = await gmRelease(admin, dev, b, { checked, logEvent, notifyProfile,
          names: async (a, ids) => Object.fromEntries(checked(await a.from('profiles').select('id,full_name').in('id', [...new Set(ids)])).map(x => [x.id, x.full_name])) });
        return error ? fail(status, error) : res.status(200).json({ ok: true, ...r });
      }
      case 'ingest': return ingest(req, res, admin, pid);
      case 'lookup': return res.status(200).json(await growthLookup(admin, pid, b));
      default: return fail(400, 'Thao tác không hợp lệ.');
    }
  } catch (e) {
    console.error('zalo-maps device:', e.code || e.message);
    return fail(500, e.message?.startsWith('Telegram') || e.message?.startsWith('Chưa') ? e.message : 'Máy chủ chưa xử lý được yêu cầu.');
  }
}

// ---------------- Bản đồ nhiệt & thống kê ----------------
const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
const isoOf = v => { const d = new Date(typeof v === 'number' ? v : String(v || '')); return Number.isNaN(+d) ? null : d.toISOString(); };
export function scanRow(b) {
  const jobId = str(b.jobId, 40);
  if (!jobId) return null;
  const points = [];
  for (const p of Array.isArray(b.points) ? b.points : []) {
    const lat = num(p?.[0], 5, 25), lng = num(p?.[1], 100, 112);      // khung lãnh thổ Việt Nam
    // máy ≥3.4.0 gửi kèm mã địa điểm + mã SĐT (SHA-256 rút gọn) để đếm data trùng; điểm không toạ độ vẫn giữ mã
    const pk = /^[0-9a-f]{12}$/.test(p?.[2]) ? p[2] : '', tk = /^[0-9a-f]{12}$/.test(p?.[3]) ? p[3] : '';
    const ll = lat != null && lng != null ? [Math.round(lat * 1e4) / 1e4, Math.round(lng * 1e4) / 1e4] : [null, null];
    if (pk) points.push([...ll, pk, tk]);
    else if (ll[0] != null) points.push(ll);
    if (points.length >= 20000) break;
  }
  const arr = (v, n) => (Array.isArray(v) ? v : []).map(x => str(x, 80)).filter(Boolean).slice(0, n);
  return { job_id: jobId, keywords: str(b.keywords, 500), area: str(b.area, 1000), street: str(b.street, 300),
    provinces: arr(b.provinces, 70), wards: arr(b.wards, 300),
    places: Math.max(0, Math.min(1e6, parseInt(b.places, 10) || 0)), phones: Math.max(0, Math.min(1e6, parseInt(b.phones, 10) || 0)),
    points, started_at: isoOf(b.startedAt), finished_at: isoOf(b.finishedAt) || new Date().toISOString() };
}
// Khoảng ngày theo giờ Việt Nam: from/to dạng YYYY-MM-DD (mặc định hôm nay), tối đa 366 ngày
export function rangeOf(q = {}) {
  const ymd = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null;
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  let from = ymd(q.from) || today, to = ymd(q.to) || from;
  if (to < from) [from, to] = [to, from];
  const a = Date.parse(from + 'T00:00:00+07:00'), z = Date.parse(to + 'T00:00:00+07:00') + 86400e3;
  if (z - a > 366 * 86400e3) return rangeOf({ from, to: new Date(a + 365 * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10) });
  return { from, to, start: new Date(a).toISOString(), end: new Date(z).toISOString() };
}
async function scopeProfiles(admin, caller, q) {
  let profiles = checked(await admin.from('profiles').select('id,role,full_name,acc').in('role', ['manager', 'lead', 'staff']).order('acc')).sort(byTeamOrder);
  if (/^team:\d$/.test(String(q.who || ''))) { const n = Number(String(q.who).slice(5)); profiles = profiles.filter(p => teamOf(p) === n); }   // 1 bầy
  else if (q.who) profiles = profiles.filter(p => p.id === String(q.who));
  return profiles;
}
async function pageAll(build) {
  const out = [];
  for (let i = 0; i < 50; i++) { const rows = checked(await build().range(i * 1000, i * 1000 + 999)); out.push(...rows); if (rows.length < 1000) break; }
  return out;
}
// ---------------- Địa bàn khai thác (góc nhìn quản trị) ----------------
// Nguồn: lệnh /quet + xác nhận + sự kiện "Quét xong N địa điểm" (mọi phiên bản máy) · zm_scans (máy ≥3.2.0: toạ độ, phường)
// · chiến dịch Maps chạy ngay sau phiên quét (gửi, phản hồi, đồng ý). Không có tên/SĐT khách.
const LOC_PREFIX = /^(duong|pho|phuong|xa|quan|huyen|thi xa|thanh pho|tp\.?|tinh)\s+/;
export const areaKey = s => toKey(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(LOC_PREFIX, '').trim();
const PROVINCE_FIX = { 'da dang': 'da nang', 'danang': 'da nang', 'dn': 'da nang', 'hcm': 'ho chi minh', 'tphcm': 'ho chi minh', 'sai gon': 'ho chi minh' };
const PROVINCE_LABEL = { 'da nang': 'Đà Nẵng', 'ho chi minh': 'TP. Hồ Chí Minh', 'ha noi': 'Hà Nội', 'quang nam': 'Quảng Nam', 'hue': 'Huế', 'thua thien hue': 'Huế' };
const titleCase = s => String(s || '').trim().replace(/\s+/g, ' ').replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
export function parseScanText(text) {
  const parts = String(text || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
  const keywords = parts[0] || '', rest = parts.slice(1);
  const province = rest.length > 1 ? rest[rest.length - 1] : '';
  const place = (rest.length > 1 ? rest.slice(0, -1) : rest).join(', ');
  return { keywords, place, province };
}
const provKey = s => { const k = areaKey(s); return PROVINCE_FIX[k] || k; };
const WIN = ['agreed', 'assigned', 'won'];

// Ghép lệnh /quet → /xacnhan → kết quả thành phiên quét
export function sessionsFromCommands(cmds, events) {
  const out = [], by = new Map();
  for (const c of cmds) { if (!by.has(c.profile_id)) by.set(c.profile_id, []); by.get(c.profile_id).push(c); }
  for (const [pid, list] of by) {
    list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const evs = events.filter(e => e.profile_id === pid).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    let plan = null;
    const starts = [];
    for (const c of list) {
      if (c.type === 'plan') plan = c;
      else if (c.type === 'confirm' && plan && Date.parse(c.created_at) - Date.parse(plan.created_at) < 30 * 60e3) { starts.push({ plan, at: c.created_at }); plan = null; }
    }
    starts.forEach((s, i) => {
      const t0 = Date.parse(s.at), t1 = i + 1 < starts.length ? Date.parse(starts[i + 1].at) : t0 + 8 * 3600e3;
      const end = evs.find(e => ['done', 'stopped'].includes(e.kind) && Date.parse(e.created_at) >= t0 && Date.parse(e.created_at) < t1);
      const isLast = i === starts.length - 1;
      if (!end && !isLast) return;                       // bị thay bằng lần chạy lại ngay sau → bỏ cho gọn
      const m = end && String(end.text || '').match(/([\d.,]+)\s*địa điểm/);
      const { keywords, place, province } = parseScanText(s.plan.args?.text);
      out.push({ profile_id: pid, keywords, place, province, started_at: s.at, finished_at: end?.created_at || null,
        status: end ? end.kind : (Date.now() - t0 < 8 * 3600e3 ? 'running' : 'unknown'),
        places: m ? Number(m[1].replace(/[.,]/g, '')) : null, phones: null, points: [], wards: [] });
    });
  }
  return out;
}

// Đếm data trùng từ mã địa điểm/SĐT: tổng lượt quét, số trùng (giữa người khác nhau / tự quét lại), số data mới
export function dupStats(sessions) {
  const withKeys = sessions.filter(s => (s.points || []).some(p => p[2]));
  const seen = new Map(), phones = new Map();
  let total = 0;
  for (const s of withKeys) for (const p of s.points) {
    if (!p[2]) continue;
    total++;
    if (!seen.has(p[2])) seen.set(p[2], []); seen.get(p[2]).push(s.profile_id);
    if (p[3]) { if (!phones.has(p[3])) phones.set(p[3], new Set()); phones.get(p[3]).add(s.profile_id); }
  }
  let cross = 0, self = 0;
  for (const owners of seen.values()) {
    if (owners.length < 2) continue;
    const extra = owners.length - 1, people = new Set(owners).size;
    if (people > 1) cross += extra; else self += extra;
  }
  const crossPhones = [...phones.values()].filter(x => x.size > 1).length;
  return { measured: withKeys.length, sessions: sessions.length, total, unique: seen.size, dup: total - seen.size, cross, self, crossPhones };
}
// Mỗi phiên: bao nhiêu địa điểm của phiên đã có người KHÁC quét trong kỳ
export function markSessionDup(sessions) {
  const by = new Map();
  for (const s of sessions) for (const p of s.points || []) if (p[2]) { if (!by.has(p[2])) by.set(p[2], new Set()); by.get(p[2]).add(s.profile_id); }
  for (const s of sessions) {
    const keys = (s.points || []).filter(p => p[2]);
    s.measured = keys.length > 0;
    s.dupOthers = keys.filter(p => by.get(p[2]).size > 1).length;
  }
}
export function territoryOf(sessions, camps, contacts, accOf, teamOfId) {
  // chiến dịch Maps chạy trong 4 giờ sau khi phiên quét xong → kết quả của phiên đó
  const used = new Set();
  for (const s of [...sessions].sort((a, b) => Date.parse(a.finished_at || a.started_at) - Date.parse(b.finished_at || b.started_at))) {
    const t = Date.parse(s.finished_at || s.started_at);
    s.campaigns = camps.filter(c => !used.has(c.id) && c.owner_id === s.profile_id && c.source === 'maps' && Date.parse(c.started_at) >= t - 5 * 60e3 && Date.parse(c.started_at) < t + 4 * 3600e3);
    s.campaigns.forEach(c => used.add(c.id));
    const ids = new Set(s.campaigns.map(c => c.id)), mine = contacts.filter(x => ids.has(x.campaign_id));
    s.sent = s.campaigns.reduce((n, c) => n + (c.sent_success || 0), 0);
    s.loaded = s.campaigns.reduce((n, c) => n + (c.phones_count || 0), 0);
    s.replies = mine.filter(x => x.status !== 'sent').length;
    s.agreed = mine.filter(x => WIN.includes(x.status)).length;
    const wards = {}; for (const x of mine) if (x.ward) wards[x.ward] = (wards[x.ward] || 0) + 1;
    s.wards = [...new Set([...(s.wards || []), ...Object.keys(wards)])].slice(0, 8);
    s.acc = accOf(s.profile_id);
    s.team = teamOfId ? teamOfId(s.profile_id) : null;
    s.campaigns = s.campaigns.map(c => c.id);
  }
  const areas = new Map();
  for (const s of sessions) {
    const key = areaKey(s.place) + '|' + provKey(s.province);
    const a = areas.get(key) || { key, place: titleCase(s.place), province: PROVINCE_LABEL[provKey(s.province)] || titleCase(s.province), staff: {}, keywords: {}, sessions: 0, places: 0, sent: 0, replies: 0, agreed: 0, last: null, points: 0 };
    (a._s = a._s || []).push(s);
    a.sessions++; a.places += s.places || 0; a.sent += s.sent || 0; a.replies += s.replies || 0; a.agreed += s.agreed || 0; a.points += (s.points || []).length;
    a.staff[s.profile_id] = s.acc;
    const kw = titleCase(s.keywords); a.keywords[kw] = a.keywords[kw] || new Set(); a.keywords[kw].add(s.profile_id);
    const t = s.finished_at || s.started_at; if (!a.last || Date.parse(t) > Date.parse(a.last)) a.last = t;
    areas.set(key, a);
  }
  const list = [...areas.values()].map(a => {
    const sameKw = Object.entries(a.keywords).filter(([, set]) => set.size > 1).map(([k]) => k);
    const { _s, ...rest } = a;
    return { ...rest, dup: dupStats(_s), staff: Object.entries(a.staff).map(([id, acc]) => ({ id, acc, team: _s.find(s => s.profile_id === id)?.team || null })).sort((x, y) => (x.team || 9) - (y.team || 9)), keywords: Object.keys(a.keywords),
      overlap: Object.keys(a.staff).length > 1, sameKeyword: sameKw };
  }).sort((x, y) => (y.overlap - x.overlap) || Date.parse(y.last) - Date.parse(x.last));
  return list;
}

export async function mapData(admin, caller, q) {
  const r = rangeOf(q), profiles = await scopeProfiles(admin, caller, q), ids = profiles.map(p => p.id);
  const people = (await scopeProfiles(admin, caller, {})).map(p => ({ id: p.id, acc: p.acc || p.full_name, name: p.full_name, team: teamOf(p) }));
  if (!ids.length) return { range: r, people, sessions: [], areas: [] };
  const acc = Object.fromEntries(profiles.map(p => [p.id, p.acc || p.full_name]));
  const late = new Date(Date.parse(r.end) + 8 * 3600e3).toISOString();
  const [scans, cmds, events, camps] = await Promise.all([
    admin.from('zm_scans').select('id,profile_id,job_id,keywords,area,street,provinces,wards,places,phones,points,started_at,finished_at')
      .in('profile_id', ids).gte('finished_at', r.start).lt('finished_at', r.end).order('finished_at', { ascending: false }).limit(500).then(checked),
    admin.from('zm_commands').select('profile_id,type,args,created_at').in('profile_id', ids).in('type', ['plan', 'confirm'])
      .gte('created_at', r.start).lt('created_at', r.end).order('created_at').limit(2000).then(checked),
    admin.from('zm_events').select('profile_id,kind,text,created_at').in('profile_id', ids).in('kind', ['done', 'stopped'])
      .gte('created_at', r.start).lt('created_at', late).order('created_at').limit(2000).then(checked),
    admin.from('outreach_campaigns').select('id,owner_id,source,phones_count,sent_success,started_at').in('owner_id', ids).eq('is_test', false).eq('source', 'maps')
      .gte('started_at', r.start).lt('started_at', late).limit(1000).then(checked),
  ]);
  const sessions = sessionsFromCommands(cmds, events);
  // máy ≥3.2.0 gửi kèm toạ độ: gắn vào phiên trùng giờ, phiên quét trực tiếp trên máy (không qua Telegram) thêm mới
  for (const sc of scans) {
    const t = Date.parse(sc.finished_at);
    const hit = sessions.find(s => s.profile_id === sc.profile_id && s.finished_at && Math.abs(Date.parse(s.finished_at) - t) < 15 * 60e3);
    const extra = { points: sc.points || [], wards: sc.wards || [], phones: sc.phones, places: sc.places };
    if (hit) Object.assign(hit, extra);
    else sessions.push({ profile_id: sc.profile_id, keywords: sc.keywords, place: sc.street || (sc.wards || []).slice(0, 3).join(', ') || sc.area, province: (sc.provinces || [])[0] || '',
      started_at: sc.started_at, finished_at: sc.finished_at, status: 'done', ...extra });
  }
  const campIds = camps.map(c => c.id);
  const contacts = campIds.length ? checked(await admin.from('outreach_contacts').select('campaign_id,status,ward').in('campaign_id', campIds).limit(20000)) : [];
  markSessionDup(sessions);
  const teamById = Object.fromEntries(profiles.map(p => [p.id, teamOf(p)]));
  const areas = territoryOf(sessions, camps, contacts, id => acc[id] || '', id => teamById[id] || null);
  const dup = dupStats(sessions);
  // trả về toạ độ cho bản đồ nhiệt, không trả mã nhận dạng
  for (const s of sessions) s.points = (s.points || []).filter(p => p[0] != null).map(p => [p[0], p[1]]);
  sessions.sort((a, b) => Date.parse(b.finished_at || b.started_at) - Date.parse(a.finished_at || a.started_at));
  const who = String(q.who || ''), scopeLabel = /^team:\d$/.test(who) ? 'Bầy ' + who.slice(5) : who ? (people.find(p => p.id === who)?.acc || 'Nhân sự') : 'Cả phòng';
  return { range: r, isManager: caller.role === 'manager', people, sessions, areas, dup, scopeLabel };
}

export async function statsData(admin, caller, q) {
  const r = rangeOf(q), profiles = await scopeProfiles(admin, caller, q), ids = profiles.map(p => p.id);
  if (!ids.length) return { range: r, rows: [] };
  const [scans, camps, events] = await Promise.all([
    admin.from('zm_scans').select('profile_id,places,phones').in('profile_id', ids).gte('finished_at', r.start).lt('finished_at', r.end).limit(5000).then(checked),
    admin.from('outreach_campaigns').select('id,owner_id,source,tool,is_test,phones_count,sent_success,sent_failed').in('owner_id', ids).gte('started_at', r.start).lt('started_at', r.end).limit(5000).then(checked),
    admin.from('zm_events').select('profile_id,kind,text').in('profile_id', ids).in('kind', ['sla']).gte('created_at', r.start).lt('created_at', r.end).limit(5000).then(checked),
  ]);
  // Phản hồi trong kỳ: tính theo ngày khách trả lời lần đầu (cả chiến dịch tạo trước kỳ)
  const allCamps = checked(await admin.from('outreach_campaigns').select('id,owner_id,is_test').in('owner_id', ids).limit(10000));
  const ownerOf = new Map(allCamps.filter(c => !c.is_test).map(c => [c.id, c.owner_id]));
  const replies = ownerOf.size ? await pageAll(() => admin.from('outreach_contacts').select('campaign_id,status,first_reply_at,handled_at,sla_level')
    .in('campaign_id', [...ownerOf.keys()]).gte('first_reply_at', r.start).lt('first_reply_at', r.end).order('id')) : [];
  const WIN = ['agreed', 'assigned', 'won'];
  const rows = profiles.map(p => {
    const sc = scans.filter(s => s.profile_id === p.id), cs = camps.filter(c => c.owner_id === p.id && !c.is_test);
    const rp = replies.filter(x => ownerOf.get(x.campaign_id) === p.id);
    const sent = cs.reduce((s, c) => s + (c.sent_success || 0), 0);
    return { id: p.id, acc: p.acc || '', name: p.full_name, role: p.role, team: teamOf(p),
      scans: sc.length, places: sc.reduce((s, x) => s + (x.places || 0), 0), placePhones: sc.reduce((s, x) => s + (x.phones || 0), 0),
      campaigns: cs.length, campMaps: cs.filter(c => c.source !== 'import').length, campImport: cs.filter(c => c.source === 'import').length,
      phones: cs.reduce((s, c) => s + (c.phones_count || 0), 0), sent, failed: cs.reduce((s, c) => s + (c.sent_failed || 0), 0),
      replies: rp.length, rate: sent ? Math.round(rp.length / sent * 1000) / 10 : 0,
      handled: rp.filter(x => x.handled_at).length, positive: rp.filter(x => WIN.includes(x.status)).length, won: rp.filter(x => x.status === 'won').length,
      late: events.filter(e => e.profile_id === p.id && /15 phút/.test(e.text || '')).length };
  });
  return { range: r, isManager: caller.role === 'manager', rows };
}
