// Kho kịch bản IBB5 – một kho chung cho cả phòng, dùng cho cả Chốt Care và Top Zalo (anh Tường chốt 21/12/2026).
// • Trưởng phòng thêm / sửa / tắt kịch bản trên dashboard (menu chính → 📚 Kho Kịch Bản).
// • Nhân viên gọi ra trên Telegram: /kichban (danh sách), /kichban <mã> (nội dung), /gui … khtn <mã> (chạy).
// • Chốt Care: GM Scanner chép nội dung kịch bản vào tài khoản Chốt Care của nhân viên rồi chạy.
//   Top Zalo: bot gửi file danh sách + nội dung kịch bản.
// • Mỗi chiến dịch ghi lại mã kịch bản → thống kê hiệu quả theo từng kịch bản.
import { randomUUID } from 'node:crypto';
const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const body = (v, max = 2000) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);

export const AUDIENCE = { customer: 'KHTN', partner: 'Đối tác giới thiệu', old: 'KH cũ' };
export const CHANNEL = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
export const MAX_CONTENT = 2000;
const COLS = 'code,name,audience,channels,contents,images,active,note,updated_at';
// Ảnh đính kèm: tối đa 2 ảnh / kịch bản (giới hạn của Chốt Care), mỗi ảnh ≤ 5 MB, lưu ở bucket riêng tư
export const IMAGE_BUCKET = 'zm-script-images', MAX_IMAGES = 2, MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const IMAGE_PATH = /^scripts\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
export function cleanImages(list) {
  const out = [], seen = new Set();
  for (const im of Array.isArray(list) ? list : []) {
    const path = String(im?.path || '');
    if (!IMAGE_PATH.test(path) || seen.has(path)) continue;
    seen.add(path); out.push({ path, name: str(im.name, 120) || 'anh' });
  }
  if (out.length > MAX_IMAGES) throw Error(`Mỗi kịch bản tối đa ${MAX_IMAGES} ảnh (giới hạn của Chốt Care).`);
  return out;
}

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
  return { name, audience, channels, contents, images: cleanImages(b?.images), active: b?.active !== false, note: str(b?.note, 500) };
}

export async function listScripts(admin, { activeOnly = false, tool = null } = {}) {
  let q = admin.from('zm_scripts').select(COLS).order('code');
  if (activeOnly) q = q.eq('active', true);
  if (tool) q = q.contains('channels', [tool]);
  return checked(await q);
}

export async function saveScript(admin, caller, b) {
  const row = cleanScript(b), now = new Date().toISOString();
  for (const im of row.images) {        // ảnh phải đã tải lên xong
    const { error } = await admin.storage.from(IMAGE_BUCKET).info(im.path);
    if (error) throw Error('Ảnh "' + im.name + '" chưa tải lên xong. Chọn lại ảnh.');
  }
  const code = Number(b?.code);
  if (Number.isInteger(code) && code > 0) {
    const old = checked(await admin.from('zm_scripts').select('images').eq('code', code).maybeSingle());
    if (!old) throw Error('Không tìm thấy kịch bản #' + code + '.');
    const r = checked(await admin.from('zm_scripts').update({ ...row, updated_by: caller.id, updated_at: now }).eq('code', code).select(COLS).single());
    const gone = (old.images || []).map(i => i.path).filter(p => !row.images.some(i => i.path === p));
    if (gone.length) await admin.storage.from(IMAGE_BUCKET).remove(gone).catch(() => {});
    return r;
  }
  return checked(await admin.from('zm_scripts').insert({ ...row, created_by: caller.id, updated_by: caller.id }).select(COLS).single());
}

// Xóa hẳn: chỉ khi kịch bản chưa dùng cho chiến dịch nào (đã dùng thì Tắt để giữ thống kê)
export async function deleteScript(admin, code) {
  const s = checked(await admin.from('zm_scripts').select('code,images').eq('code', code).maybeSingle());
  if (!s) throw Error('Không tìm thấy kịch bản #' + code + '.');
  const used = checked(await admin.from('outreach_campaigns').select('id').eq('script_code', code).limit(1));
  if (used.length) throw Error('Kịch bản đã dùng cho chiến dịch nên không xóa được (để giữ thống kê). Hãy bấm Tắt.');
  checked(await admin.from('zm_scripts').delete().eq('code', code));
  const paths = (s.images || []).map(i => i.path);
  if (paths.length) await admin.storage.from(IMAGE_BUCKET).remove(paths).catch(() => {});
}

// Gắn URL ký tạm thời để xem / tải ảnh (dashboard, Telegram, GM Scanner)
export async function withImageUrls(admin, scripts, seconds = 3600) {
  const paths = [...new Set(scripts.flatMap(s => (s.images || []).map(i => i.path)))];
  if (!paths.length) return scripts;
  const { data } = await admin.storage.from(IMAGE_BUCKET).createSignedUrls(paths, seconds);
  const url = new Map((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
  return scripts.map(s => ({ ...s, images: (s.images || []).map(i => ({ ...i, url: url.get(i.path) || '' })) }));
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
    for (const s of g) lines.push(`  ${s.code} · ${s.name}${s.contents.length > 1 ? ` (${s.contents.length} bản thay phiên)` : ''}${(s.images || []).length ? ` · 🖼 ${s.images.length} ảnh` : ''}`);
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
  if ((s.images || []).length) lines.push('', `🖼 Kèm ${s.images.length} ảnh (gửi ngay bên dưới)`);
  if (s.note) lines.push('', '📝 ' + s.note);
  return lines.join('\n');
}
// Bản gọn gửi kèm lệnh /gui cho GM Scanner (chỉ kịch bản đang bật, dùng được cho công cụ đó)
// Ảnh kèm URL ký 1 giờ để GM Scanner tải về rồi đưa lên Chốt Care khi /xacnhan (lệnh chờ tối đa 10 phút)
export const scriptsForDevice = (list, tool) => list.filter(s => s.active && s.channels.includes(tool)).map(s => ({ code: s.code, name: s.name, audience: s.audience, contents: s.contents, images: (s.images || []).filter(i => i.url).map(i => ({ name: i.name, url: i.url })) }));

// /api/lead-warehouse?mode=scripts – trang "Kho Kịch Bản" trên menu chính (nằm ngoài Nhân Sự Số).
// Nhân viên, trưởng bầy: chỉ xem kịch bản đang bật; Trưởng phòng: xem tất cả + thêm/sửa/bật-tắt. CTV bị chặn ở requireProfile.
export async function scriptsApi(req, res, admin, caller) {
  const fail = (s, error) => res.status(s).json({ error });
  const isManager = caller.role === 'manager';
  if (req.method === 'GET') {
    const [scripts, stats] = await Promise.all([listScripts(admin, { activeOnly: !isManager }), scriptStats(admin)]);
    return res.status(200).json({ isManager, scripts: await withImageUrls(admin, scripts), stats, maxImages: MAX_IMAGES, maxImageBytes: MAX_IMAGE_BYTES });
  }
  if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
  if (!isManager) return fail(403, 'Chỉ Trưởng phòng được sửa Kho kịch bản.');
  const b = req.body || {};
  try {
    if (b.op === 'image-upload') {
      const ext = IMAGE_TYPES[b.mime];
      if (!ext) return fail(400, 'Chỉ nhận ảnh PNG, JPG hoặc WEBP.');
      if (!(Number(b.size) > 0 && Number(b.size) <= MAX_IMAGE_BYTES)) return fail(400, 'Ảnh tối đa 5 MB.');
      const path = `scripts/${randomUUID()}.${ext}`;
      const up = checked(await admin.storage.from(IMAGE_BUCKET).createSignedUploadUrl(path, { upsert: false }));
      return res.status(200).json({ path, token: up.token, bucket: IMAGE_BUCKET });
    }
    if (b.op === 'delete') { await deleteScript(admin, Number(b.code)); return res.status(200).json({ ok: true }); }
    const [script] = await withImageUrls(admin, [await saveScript(admin, caller, b.script || {})]);
    return res.status(200).json({ script });
  }
  catch (e) { if (e instanceof Error && !e.code) return fail(400, e.message); throw e; }
}
