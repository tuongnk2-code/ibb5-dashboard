// Tiếp cận Zalo (Digital Worker): nhận dữ liệu chiến dịch / phản hồi từ tổng đài Telegram trên máy Trưởng phòng
// và phục vụ màn hình thống kê. Bảng chỉ cho service role; khóa nạp dữ liệu chỉ lưu dạng SHA-256.
import { createHash } from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';
import { suggestReply, packagesDaNang, INTENT_TEXT } from './_outreachAI.js';

const AI_PER_CALL = 3;
async function commissionOf(admin) {
  const row = checked(await admin.from('outreach_settings').select('value').eq('key', 'commission').maybeSingle());
  return Array.isArray(row?.value) ? row.value : [];
}
export function cleanCommission(rows) {
  if (!Array.isArray(rows) || rows.length > 20) throw Error('Chính sách hoa hồng tối đa 20 dòng.');
  return rows.map((r, i) => {
    const service = str(r?.service, 120), unit = str(r?.unit, 40), amount = Number(r?.amount);
    if (!service || !Number.isInteger(amount) || amount < 0 || amount > 1e9) throw Error('Dòng hoa hồng ' + (i + 1) + ' chưa hợp lệ.');
    return { service, amount, unit: unit || 'Dịch vụ' };
  });
}
// Soạn gợi ý cho các liên hệ có tin trả lời mới chưa được AI xử lý. Lỗi AI không làm hỏng việc lưu dữ liệu.
async function suggestFor(admin, rows, segOf, limit = AI_PER_CALL, deps) {
  const ai = deps?.ai || suggestReply, loadPackages = deps?.packages || packagesDaNang;
  const todo = rows.filter(r => r.reply_text && r.ai_for !== r.reply_text && !['won', 'lost'].includes(r.status)).slice(0, limit);
  if (!todo.length) return { suggestions: [], aiError: '' };
  let commission, packages;
  try { [commission, packages] = await Promise.all([commissionOf(admin), loadPackages()]); }
  catch (e) { return { suggestions: [], aiError: e.message || 'Chưa đọc được bảng giá.' }; }
  const out = []; let aiError = '';
  await Promise.all(todo.map(async r => {
    try {
      const s = await ai(r, segOf(r.campaign_id), commission, packages);
      const row = { ...s, ai_for: r.reply_text, ai_at: new Date().toISOString() };
      checked(await admin.from('outreach_contacts').update(row).eq('id', r.id));
      out.push({ id: r.id, phone: r.phone, name: r.name, campaignId: r.campaign_id, intent: INTENT_TEXT[s.ai_intent], reply: s.ai_reply, package: s.ai_package, next: s.ai_next });
    } catch (e) { aiError = e.message || 'AI chưa trả lời.'; }
  }));
  return { suggestions: out, aiError };
}

export const OUTREACH_STATUS = { sent: 'Đã gửi', replied: 'Đã phản hồi', agreed: 'Đồng ý tư vấn', assigned: 'Đã giao NV', won: 'Đã ký HĐ', lost: 'Không quan tâm' };
const AUTO_STATUS = new Set(['sent', 'replied']);
const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max);
const iso = v => { const n = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(n) && n > 1.5e12 && n < 4.2e12 ? new Date(n).toISOString() : null; };
const int = v => (Number.isInteger(v) && v >= 0 && v < 1e9 ? v : null);
const phoneOf = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return /^0[35789]\d{8}$/.test(d) ? d : ''; };
const ccIdOf = v => (Number.isSafeInteger(Number(v)) && Number(v) > 0 && Number(v) < 1e15 ? Number(v) : null);

const toolOf = c => (c?.tool === 'top_zalo' ? 'top_zalo' : 'chot_care');
// Chốt Care: "cc-<mã kịch bản Chốt Care>"; Top Zalo: "tz-<mốc thời gian tạo>"
export const campaignIdOf = c => (toolOf(c) === 'top_zalo' ? 'tz-' : 'cc-') + ccIdOf(c?.ccId);
export function cleanCampaign(c) {
  const ccId = ccIdOf(c?.ccId), tool = toolOf(c);
  if (!ccId) throw Error('Mã chiến dịch không hợp lệ.');
  if (!['partner', 'customer'].includes(c.segment)) throw Error('Nhóm chiến dịch không hợp lệ.');
  const started = iso(c.startedAt);
  if (!started) throw Error('Thời điểm chạy không hợp lệ.');
  return { id: campaignIdOf(c), cc_id: tool === 'chot_care' ? ccId : null, tool, source: c.source === 'import' ? 'import' : 'maps', name: str(c.name, 200) || 'Chiến dịch #' + ccId, segment: c.segment, is_test: c.test === true,
    template_id: ccIdOf(c.template), template_name: str(c.templateName, 200), script_code: Number.isInteger(c.scriptCode) && c.scriptCode > 0 && c.scriptCode < 1e6 ? c.scriptCode : null, keywords: str(c.keywords, 300), area: str(c.area, 300),
    created_by: str(c.createdBy, 100), started_at: started, phones_count: int(c.phonesCount) ?? 0,
    sent_success: int(c.sentSuccess), sent_failed: int(c.sentFailed), cc_status: Number.isInteger(c.ccStatus) ? c.ccStatus : null };
}

// Khách chỉ thả cảm xúc (Chốt Care ghi "[chat.reaction]") không phải là phản hồi (anh Tường chốt 19/12/2026).
// GM Scanner nối các tin mới bằng " | ": bỏ phần thả cảm xúc, giữ lại tin nhắn thật.
const REACTION = '[chat.reaction]';
export function stripReactions(text) {
  const parts = String(text || '').split(' | '), real = parts.filter(p => p.trim() !== REACTION);
  return { text: real.join(' | '), reacted: real.length < parts.length };
}
// Ghép dữ liệu mới với dòng đang lưu. Lượt thả cảm xúc không tạo phản hồi, không tính giờ nhắc lại và không đè tin nhắn thật trước đó.
export function mergeContact({ reacted, ...r }, o, now) {
  const keep = o && !AUTO_STATUS.has(o.status);   // trạng thái Trưởng phòng đã cập nhật (đồng ý / đã giao / ký HĐ / không quan tâm) không bị ghi đè
  const hadReply = o?.last_reply_at && !(o.reply_text === REACTION && (o.reply_count || 0) <= 1);
  if (reacted && !r.reply_text) {
    const prev = hadReply ? { reply_text: o.reply_text || '', first_reply_at: o.first_reply_at, last_reply_at: o.last_reply_at, reply_count: o.reply_count || 0, zalo_account: o.zalo_account || '' }
      : { reply_text: '', first_reply_at: null, last_reply_at: null, reply_count: 0, zalo_account: '' };
    return { ...r, ...prev, status: keep ? o.status : hadReply ? 'replied' : 'sent', updated_at: now };
  }
  return { ...r, status: keep ? o.status : r.last_reply_at ? 'replied' : 'sent', first_reply_at: o?.first_reply_at || r.first_reply_at,
    last_reply_at: reacted && hadReply && o.reply_text === r.reply_text ? o.last_reply_at : r.last_reply_at,
    reply_count: Math.max(o?.reply_count || 0, r.reply_count), updated_at: now };
}

export function cleanContact(c) {
  const ccId = ccIdOf(c?.ccId), phone = phoneOf(c?.phone);
  if (!ccId || !phone) throw Error('Liên hệ thiếu mã chiến dịch hoặc SĐT di động.');
  const first = iso(c.firstReplyAt), last = iso(c.lastReplyAt) || first, { text, reacted } = stripReactions(c.replyText);
  return { campaign_id: campaignIdOf(c), phone, place_id: str(c.placeId, 200) || null, name: str(c.name, 200), category: str(c.category, 150),
    model: str(c.model, 100), offer: str(c.offer, 200), address: str(c.address, 300), ward: str(c.ward, 150), province: str(c.province, 150),
    maps_url: /^https:\/\/(www\.)?google\.[a-z.]+\/maps/i.test(c.mapsUrl || '') ? str(c.mapsUrl, 600) : '',
    first_reply_at: first, last_reply_at: last, reply_count: int(c.replyCount) ?? (last ? 1 : 0), reply_text: str(text, 1000), zalo_account: str(c.zaloAccount, 100), reacted };
}

async function keyCaller(req, admin) {
  const key = String(req.headers['x-outreach-key'] || '');
  if (key.length < 32 || key.length > 200) return null;
  const hash = createHash('sha256').update(key).digest('hex');
  const row = checked(await admin.from('outreach_ingest_keys').select('id,actor_id,revoked_at').eq('key_hash', hash).maybeSingle());
  if (!row || row.revoked_at) return null;
  await admin.from('outreach_ingest_keys').update({ last_used_at: new Date().toISOString() }).eq('id', row.id);
  return row;
}

// POST ?mode=outreach-ingest  (header x-outreach-key – tổng đài cũ trên máy TP) body {campaigns:[], contacts:[]}
export async function outreachIngest(req, res, adminOverride, aiOverride) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Phương thức không hỗ trợ.' });
  const admin = adminOverride || getSupabaseAdmin();
  let key;
  try { key = await keyCaller(req, admin); } catch (e) { return res.status(500).json({ error: 'Chưa lưu được dữ liệu tiếp cận.' }); }
  if (!key) return res.status(401).json({ error: 'Khóa nạp dữ liệu không hợp lệ.' });
  return ingestCore(req, res, admin, key.actor_id, aiOverride);
}
// Máy GM Scanner (khóa thiết bị) – chiến dịch ghi tên đúng nhân viên sở hữu máy
export const deviceIngest = (req, res, admin, ownerId) => ingestCore(req, res, admin, ownerId);

async function ingestCore(req, res, admin, ownerId, aiOverride) {
  const fail = (s, error) => res.status(s).json({ error });
  try {
    const body = req.body || {};
    if (JSON.stringify(body).length > 4_000_000) return fail(400, 'Yêu cầu quá lớn.');
    const campaigns = Array.isArray(body.campaigns) ? body.campaigns : [], contacts = Array.isArray(body.contacts) ? body.contacts : [];
    if (campaigns.length > 200 || contacts.length > 5000) return fail(400, 'Mỗi lượt tối đa 200 chiến dịch và 5.000 liên hệ.');
    const now = new Date().toISOString();
    const camps = campaigns.map(cleanCampaign).map(c => ({ ...c, owner_id: ownerId, updated_at: now }));
    const rows = []; const seen = new Set();
    for (const c of contacts) { const r = cleanContact(c); const k = r.campaign_id + '|' + r.phone; if (!seen.has(k)) { seen.add(k); rows.push(r); } }
    // Chỉ được ghi vào chiến dịch của chính mình
    const touch = [...new Set([...camps.map(c => c.id), ...rows.map(r => r.campaign_id)])];
    if (touch.length) {
      const owned = checked(await admin.from('outreach_campaigns').select('id,owner_id').in('id', touch));
      if (owned.some(o => o.owner_id && o.owner_id !== ownerId)) return fail(403, 'Chiến dịch thuộc nhân viên khác.');
      const known = new Set([...owned.map(o => o.id), ...camps.map(c => c.id)]);
      if (rows.some(r => !known.has(r.campaign_id))) return fail(400, 'Liên hệ thuộc chiến dịch chưa được gửi lên.');
    }
    if (camps.length) checked(await admin.from('outreach_campaigns').upsert(camps, { onConflict: 'id' }));
    let saved = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      const ids = [...new Set(part.map(r => r.campaign_id))];
      const old = checked(await admin.from('outreach_contacts').select('campaign_id,phone,status,reply_text,first_reply_at,last_reply_at,reply_count,zalo_account').in('campaign_id', ids).in('phone', part.map(r => r.phone)));
      const byKey = new Map(old.map(o => [o.campaign_id + '|' + o.phone, o]));
      const up = part.map(r => mergeContact(r, byKey.get(r.campaign_id + '|' + r.phone), now));
      checked(await admin.from('outreach_contacts').upsert(up, { onConflict: 'campaign_id,phone' }));
      saved += up.length;
    }
    // AI gợi ý trả lời cho tin mới (tối đa AI_PER_CALL/lượt; phần còn lại được soạn ở lượt đồng bộ sau)
    let ai = { suggestions: [], aiError: '' };
    // Tạm dừng theo yêu cầu anh Tường (16/12/2026): sale tự xử lý từ Telegram. Bật lại bằng biến môi trường OUTREACH_AI=on.
    if ((process.env.OUTREACH_AI === 'on' || aiOverride) && rows.some(r => r.reply_text)) {
      const ids = [...new Set(rows.filter(r => r.reply_text).map(r => r.campaign_id))];
      const cur = checked(await admin.from('outreach_contacts').select('id,campaign_id,phone,name,category,model,offer,address,reply_text,status,ai_for').in('campaign_id', ids).in('phone', rows.filter(r => r.reply_text).map(r => r.phone)).neq('reply_text', ''));
      const segs = new Map(checked(await admin.from('outreach_campaigns').select('id,segment').in('id', ids)).map(c => [c.id, c.segment]));
      ai = await suggestFor(admin, cur, id => segs.get(id) || 'customer', AI_PER_CALL, aiOverride);
    }
    return res.status(200).json({ campaigns: camps.length, contacts: saved, ...ai });
  } catch (error) {
    if (['42P01', 'PGRST205'].includes(error.code)) return fail(503, 'Bảng tiếp cận Zalo chưa được chuẩn bị.');
    if (error.code === '23503') return fail(400, 'Liên hệ thuộc chiến dịch chưa được gửi lên.');
    if (!error.code && error instanceof Error && error.name === 'Error') return fail(400, error.message);
    console.error('outreach-ingest:', error.code || error.name);
    return fail(500, 'Chưa lưu được dữ liệu tiếp cận.');
  }
}

// GET ?mode=outreach → chiến dịch + phản hồi + thống kê; POST ?mode=outreach {id, status, note} (Trưởng phòng)
// Phân quyền (anh Tường chốt 17/12/2026): nhân viên chỉ xem / sửa của mình, Trưởng phòng xem toàn phòng.
async function ownContact(admin, caller, id) {
  const row = checked(await admin.from('outreach_contacts').select('id,campaign_id').eq('id', id).maybeSingle());
  if (!row) return null;
  if (caller.role === 'manager') return row;
  const c = checked(await admin.from('outreach_campaigns').select('owner_id').eq('id', row.campaign_id).maybeSingle());
  return c && c.owner_id === caller.id ? row : null;
}
export async function outreachManager(req, res, admin, caller) {
  const fail = (s, error) => res.status(s).json({ error });
  const isManager = caller?.role === 'manager';
  if (req.method === 'POST' && req.body?.action === 'commission') {
    if (!isManager) return fail(403, 'Chỉ Trưởng phòng sửa chính sách hoa hồng.');
    const value = cleanCommission(req.body.rows);
    checked(await admin.from('outreach_settings').upsert({ key: 'commission', value, updated_at: new Date().toISOString(), updated_by: caller?.id || null }, { onConflict: 'key' }));
    return res.status(200).json({ commission: value });
  }
  if (req.method === 'POST' && req.body?.action === 'suggest') {
    const id = req.body.id;
    if (!Number.isSafeInteger(id)) return fail(400, 'Mã liên hệ không hợp lệ.');
    if (!(await ownContact(admin, caller, id))) return fail(404, 'Không tìm thấy liên hệ.');
    const row = checked(await admin.from('outreach_contacts').select('id,campaign_id,phone,name,category,model,offer,address,reply_text,status').eq('id', id).maybeSingle());
    if (!row || !row.reply_text) return fail(404, 'Liên hệ chưa có tin trả lời.');
    const camp = checked(await admin.from('outreach_campaigns').select('segment').eq('id', row.campaign_id).maybeSingle());
    const r = await suggestFor(admin, [{ ...row, ai_for: null, status: 'replied' }], () => camp?.segment || 'customer', 1);
    if (!r.suggestions.length) return fail(502, r.aiError || 'AI chưa soạn được gợi ý.');
    return res.status(200).json({ suggestion: r.suggestions[0] });
  }
  if (req.method === 'POST') {
    const { id, status, note } = req.body || {};
    if (!Number.isSafeInteger(id) || !Object.hasOwn(OUTREACH_STATUS, status)) return fail(400, 'Dữ liệu cập nhật không hợp lệ.');
    if (!(await ownContact(admin, caller, id))) return fail(404, 'Không tìm thấy liên hệ.');
    const row = checked(await admin.from('outreach_contacts').update({ status, note: str(note, 1000), handled_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id).select('id,status,note').maybeSingle());
    if (!row) return fail(404, 'Không tìm thấy liên hệ.');
    return res.status(200).json({ contact: row });
  }
  if (req.method !== 'GET') return fail(405, 'Phương thức không hỗ trợ.');
  let cq = admin.from('outreach_campaigns').select('*').order('started_at', { ascending: false }).limit(isManager ? 1000 : 300);
  if (!isManager) cq = cq.eq('owner_id', caller.id);
  const campaigns = checked(await cq);
  const ids = campaigns.map(c => c.id);
  if (!ids.length) return res.status(200).json({ campaigns: [], contacts: [], replies: [], owners: {}, isManager, statuses: OUTREACH_STATUS, intents: INTENT_TEXT, commission: await commissionOf(admin) });
  const owners = Object.fromEntries(checked(await admin.from('profiles').select('id,full_name,acc').in('id', [...new Set(campaigns.map(c => c.owner_id).filter(Boolean))])).map(p => [p.id, p.acc || p.full_name]));
  const light = [];
  for (let p = 0; p < 20; p++) {
    const part = checked(await admin.from('outreach_contacts').select('campaign_id,status,model,province').in('campaign_id', ids).order('id').range(p * 1000, p * 1000 + 999));
    light.push(...part);
    if (part.length < 1000) break;
  }
  const replies = checked(await admin.from('outreach_contacts').select('*').in('campaign_id', ids).neq('status', 'sent').order('last_reply_at', { ascending: false, nullsFirst: false }).limit(500));
  return res.status(200).json({ campaigns, contacts: light, replies, owners, isManager, statuses: OUTREACH_STATUS, intents: INTENT_TEXT, commission: await commissionOf(admin) });
}
