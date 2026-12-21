// Kho kịch bản IBB5 – một kho chung cho cả phòng, dùng cho cả Chốt Care và Top Zalo (anh Tường chốt 21/12/2026).
// • Trưởng phòng thêm / sửa / tắt kịch bản trên dashboard (menu chính → 📚 Kho Kịch Bản).
// • Nhân viên gọi ra trên Telegram: /kichban (danh sách), /kichban <mã> (nội dung), /gui … khtn <mã> (chạy).
// • Chốt Care: GM Scanner chép nội dung kịch bản vào tài khoản Chốt Care của nhân viên rồi chạy.
//   Top Zalo: bot gửi file danh sách + nội dung kịch bản.
// • Mỗi chiến dịch ghi lại mã kịch bản → thống kê hiệu quả theo từng kịch bản.
const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const body = (v, max = 2000) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);

export const AUDIENCE = { customer: 'KHTN', partner: 'Đối tác giới thiệu', old: 'KH cũ' };
export const CHANNEL = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
export const MAX_CONTENT = 2000;
const COLS = 'code,name,audience,channels,contents,active,note,updated_at';

// Kiểm tra dữ liệu Trưởng phòng gửi lên (thuần, để kiểm thử)
export function cleanScript(b) {
  const name = str(b?.name, 120);
  if (!name) throw Error('Nhập tên kịch bản.');
  const audience = Object.hasOwn(AUDIENCE, b?.audience) ? b.audience : 'customer';
  const channels = [...new Set((Array.isArray(b?.channels) ? b.channels : []).filter(c => Object.hasOwn(CHANNEL, c)))];
  if (!channels.length) throw Error('Chọn ít nhất một kênh gửi (Chốt Care / Top Zalo).');
  const raw = Array.isArray(b?.contents) ? b.contents : [];
  if (raw.some(c => String(c ?? '').trim().length > MAX_CONTENT)) throw Error(`Mỗi nội dung tối đa ${MAX_CONTENT} ký tự.`);
  const contents = raw.map(c => body(c, MAX_CONTENT)).filter(Boolean).slice(0, 3);
  if (!contents.length) throw Error('Nhập ít nhất một nội dung tin nhắn.');
  return { name, audience, channels, contents, active: b?.active !== false, note: str(b?.note, 500) };
}

export async function listScripts(admin, { activeOnly = false, tool = null } = {}) {
  let q = admin.from('zm_scripts').select(COLS).order('code');
  if (activeOnly) q = q.eq('active', true);
  if (tool) q = q.contains('channels', [tool]);
  return checked(await q);
}

export async function saveScript(admin, caller, b) {
  const row = cleanScript(b), now = new Date().toISOString();
  const code = Number(b?.code);
  if (Number.isInteger(code) && code > 0) {
    const r = checked(await admin.from('zm_scripts').update({ ...row, updated_by: caller.id, updated_at: now }).eq('code', code).select(COLS).maybeSingle());
    if (!r) throw Error('Không tìm thấy kịch bản #' + code + '.');
    return r;
  }
  return checked(await admin.from('zm_scripts').insert({ ...row, created_by: caller.id, updated_by: caller.id }).select(COLS).single());
}

// Hiệu quả theo kịch bản (không tính gửi thử): số chiến dịch, số khách, phản hồi, đồng ý, ký HĐ
export function tallyScripts(camps, contacts) {
  const byCamp = new Map(camps.map(c => [c.id, c.script_code])), out = {};
  for (const c of camps) (out[c.script_code] ||= { camps: 0, contacts: 0, replied: 0, agreed: 0, won: 0 }).camps++;
  for (const c of contacts) {
    const code = byCamp.get(c.campaign_id); if (code == null) continue;
    const o = out[code]; o.contacts++;
    if (c.status !== 'sent') o.replied++;
    if (['agreed', 'assigned', 'won'].includes(c.status)) o.agreed++;
    if (c.status === 'won') o.won++;
  }
  return out;
}
export async function scriptStats(admin) {
  const camps = checked(await admin.from('outreach_campaigns').select('id,script_code').not('script_code', 'is', null).eq('is_test', false).limit(5000));
  const contacts = [];
  const ids = camps.map(c => c.id);
  for (let i = 0; i < ids.length; i += 200) {
    for (let from = 0; ; from += 1000) {
      const rows = checked(await admin.from('outreach_contacts').select('campaign_id,status').in('campaign_id', ids.slice(i, i + 200)).range(from, from + 999));
      contacts.push(...rows);
      if (rows.length < 1000) break;
    }
  }
  return tallyScripts(camps, contacts);
}

// ---------- Telegram ----------
// /kichban → danh sách theo công cụ của nhân viên; /kichban <mã> → nguyên nội dung để xem / chép
export function scriptsText(list, tool) {
  const mine = list.filter(s => s.active && s.channels.includes(tool));
  if (!mine.length) return `📚 Kho kịch bản IBB5 chưa có kịch bản nào cho ${CHANNEL[tool]}.\nTrưởng phòng thêm trên dashboard: menu 📚 Kho Kịch Bản.`;
  const lines = [`📚 KHO KỊCH BẢN IBB5 – ${CHANNEL[tool]}`];
  for (const [aud, label] of Object.entries(AUDIENCE)) {
    const g = mine.filter(s => s.audience === aud);
    if (!g.length) continue;
    lines.push('', `${aud === 'partner' ? '🤝' : aud === 'old' ? '🔁' : '🙋'} ${label}`);
    for (const s of g) lines.push(`  ${s.code} · ${s.name}${s.contents.length > 1 ? ` (${s.contents.length} bản thay phiên)` : ''}`);
  }
  lines.push('', 'Xem nội dung: /kichban <mã>   vd: /kichban ' + mine[0].code,
    'Chạy với phiên quét số 1: /gui 1 khtn <mã>   (đối tác: /gui 1 doitac <mã>)',
    'Gửi thử 1 số: /gui thu <mã> 0905xxxxxx');
  return lines.join('\n');
}
export function scriptDetail(s, tool) {
  if (!s) return 'Không có kịch bản mã này trong Kho kịch bản IBB5. Gõ /kichban để xem danh sách.';
  const lines = [`📄 Kịch bản ${s.code} · ${s.name}`, `Đối tượng: ${AUDIENCE[s.audience]} · Kênh: ${s.channels.map(c => CHANNEL[c]).join(', ')}${s.active ? '' : ' · ⛔ ĐANG TẮT'}`];
  if (tool && !s.channels.includes(tool)) lines.push(`⚠️ Kịch bản này không dùng cho ${CHANNEL[tool]}.`);
  s.contents.forEach((c, i) => lines.push('', s.contents.length > 1 ? `— Nội dung ${i + 1} —` : '— Nội dung —', c));
  if (s.note) lines.push('', '📝 ' + s.note);
  return lines.join('\n');
}
// Bản gọn gửi kèm lệnh /gui cho GM Scanner (chỉ kịch bản đang bật, dùng được cho công cụ đó)
export const scriptsForDevice = (list, tool) => list.filter(s => s.active && s.channels.includes(tool)).map(s => ({ code: s.code, name: s.name, audience: s.audience, contents: s.contents }));

// /api/lead-warehouse?mode=scripts – trang "Kho Kịch Bản" trên menu chính (nằm ngoài Nhân Sự Số).
// Nhân viên, trưởng bầy: chỉ xem kịch bản đang bật; Trưởng phòng: xem tất cả + thêm/sửa/bật-tắt. CTV bị chặn ở requireProfile.
export async function scriptsApi(req, res, admin, caller) {
  const fail = (s, error) => res.status(s).json({ error });
  const isManager = caller.role === 'manager';
  if (req.method === 'GET') {
    const [scripts, stats] = await Promise.all([listScripts(admin, { activeOnly: !isManager }), scriptStats(admin)]);
    return res.status(200).json({ isManager, scripts, stats });
  }
  if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
  if (!isManager) return fail(403, 'Chỉ Trưởng phòng được sửa Kho kịch bản.');
  try { return res.status(200).json({ script: await saveScript(admin, caller, req.body?.script || {}) }); }
  catch (e) { if (e instanceof Error && !e.code) return fail(400, e.message); throw e; }
}
