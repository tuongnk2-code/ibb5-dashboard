// KÊNH TĂNG TRƯỞNG – máy chủ (anh Tường duyệt 18/12/2026)
// GET  ?mode=growth&view=radar|business|neighbor|learn|partners   (đăng nhập, trừ CTV)
// POST ?mode=growth {op}                                           (giao việc, cập nhật trạng thái, tạo link, gửi mẫu thắng)
// GET/POST ?mode=gt                                                (công khai: trang khách để lại số qua link/QR)
import { createHash, randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';
import { teamOf } from '../js/dailyReportModel.js';
import { notifyProfile, byTeamOrder } from './_zaloMaps.js';
import { NEWS_QUERIES, newsUrl, parseRss, newsSignal, parseBusinessList, parseIndustry, businessPriority, learnStats, cleanPhone, leadLink,
  PARTNER_KIND, ITEM_STATUS, RADAR_PARTNER_KEYWORDS, coreName, mapsMatch, MATCH_LABEL } from '../js/growthModel.js';
import { REPLY_RULES } from '../js/zaloMapsRules.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const sha = v => createHash('sha256').update(String(v)).digest('hex');
const ORIGIN = 'https://ibb5-dashboard.vercel.app';
const UA = { 'User-Agent': 'Mozilla/5.0 (IBB5-Dashboard; noi bo FPT Telecom Da Nang)' };
const REFRESH_MS = 6 * 3600e3;

async function staleSince(admin, key) {
  const r = checked(await admin.from('outreach_settings').select('value').eq('key', key).maybeSingle());
  return Date.now() - Date.parse(r?.value?.at || 0);
}
const markRefreshed = (admin, key, extra = {}) => admin.from('outreach_settings').upsert({ key, value: { at: new Date().toISOString(), ...extra }, updated_at: new Date().toISOString() }, { onConflict: 'key' });

// ---- Làm mới nguồn (tự chạy khi có người mở tab, tối đa 6 giờ/lần) ----
export async function refreshNews(admin, fetcher = fetch) {
  const found = new Map();
  await Promise.all(NEWS_QUERIES.map(async q => {
    try {
      const xml = await (await fetcher(newsUrl(q), { headers: UA, signal: AbortSignal.timeout(12000) })).text();
      for (const it of parseRss(xml)) { const s = newsSignal(it); if (s && !found.has(it.url)) found.set(it.url, { it, s }); }
    } catch { /* bỏ qua truy vấn lỗi */ }
  }));
  const rows = [...found.values()].map(({ it, s }) => ({ kind: 'news', ext_id: sha(it.url).slice(0, 32), title: str(it.title, 300), url: str(it.url, 1000), place: str(s.place, 120) || null,
    score: s.score, info: { tags: s.tags, qty: s.qty, source: it.source }, published_at: Number.isNaN(Date.parse(it.published)) ? null : new Date(it.published).toISOString() }));
  if (rows.length) checked(await admin.from('growth_items').upsert(rows, { onConflict: 'kind,ext_id', ignoreDuplicates: true }));
  await markRefreshed(admin, 'growth_refresh_news', { n: rows.length });
  return rows.length;
}
export async function refreshBusinesses(admin, fetcher = fetch, maxPages = 6, maxDetail = 60) {
  const cutoff = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);   // nguồn trộn cả DN cũ: chỉ lấy DN thành lập trong 60 ngày
  const get = async url => (await fetcher(url, { headers: UA, signal: AbortSignal.timeout(15000) })).text();
  const fresh = [];
  for (let p = 1; p <= maxPages; p++) {                    // đọc lần lượt các trang mới nhất, dừng khi cả trang đã có
    let list; try { list = parseBusinessList(await get('https://infodoanhnghiep.com/Da-Nang/' + (p > 1 ? 'trang-' + p + '/' : ''))); } catch { break; }
    if (!list.length) break;
    const have = new Set(checked(await admin.from('growth_items').select('ext_id').eq('kind', 'business').in('ext_id', list.map(b => b.mst))).map(r => r.ext_id));
    const add = list.filter(b => !have.has(b.mst) && !fresh.some(f => f.mst === b.mst));
    fresh.push(...add.filter(b => b.founded ? b.founded >= cutoff : maxPages <= 6));
    if (!add.length && maxPages <= 6) break;
    if (maxPages > 6) await new Promise(r => setTimeout(r, 500));
  }
  const todo = fresh.slice(0, maxDetail);
  for (let i = 0; i < todo.length; i += 4)                 // ngành chính: 4 trang/lượt, lịch sự với trang nguồn
    await Promise.all(todo.slice(i, i + 4).map(async b => { try { b.industry = parseIndustry(await get(b.url)); } catch { b.industry = null; } }));
  if (todo.length) checked(await admin.from('growth_items').upsert(todo.map(b => ({ kind: 'business', ext_id: b.mst, title: str(b.name, 200), url: b.url, place: str(b.address, 300), ward: str(b.ward, 80) || null,
    score: businessPriority(b), info: { industry: b.industry, founded: b.founded, branch: b.branch }, published_at: b.founded ? new Date(b.founded + 'T00:00:00+07:00').toISOString() : null })), { onConflict: 'kind,ext_id', ignoreDuplicates: true }));
  await markRefreshed(admin, 'growth_refresh_business', { n: todo.length });
  return todo.length;
}

async function people(admin, caller) {
  let ps = checked(await admin.from('profiles').select('id,role,full_name,acc').in('role', ['manager', 'lead', 'staff'])).sort(byTeamOrder);
  return ps.map(p => ({ id: p.id, acc: p.acc || p.full_name, name: p.full_name, team: teamOf(p), role: p.role }));
}
const canAssign = caller => caller.role === 'manager' || caller.role === 'lead';

async function partnersOf(admin, caller, kind) {
  let q = admin.from('growth_partners').select('id,code,owner_id,kind,name,phone,note,item_id,ref,active,created_at').order('created_at', { ascending: false }).limit(500);
  if (kind) q = q.eq('kind', kind);
  if (caller.role === 'staff') q = q.eq('owner_id', caller.id);
  const list = checked(await q);
  const leads = list.length ? checked(await admin.from('growth_leads').select('partner_id,contact_id,created_at').in('partner_id', list.map(p => p.id)).limit(5000)) : [];
  const contacts = leads.filter(l => l.contact_id).length ? checked(await admin.from('outreach_contacts').select('id,status').in('id', leads.filter(l => l.contact_id).map(l => l.contact_id))) : [];
  const st = new Map(contacts.map(c => [c.id, c.status]));
  return list.map(p => {
    const mine = leads.filter(l => l.partner_id === p.id);
    return { ...p, link: leadLink(ORIGIN, p.code), leads: mine.length, won: mine.filter(l => st.get(l.contact_id) === 'won').length, last: mine.map(l => l.created_at).sort().pop() || null };
  });
}

export async function growthUser(req, res, admin, caller) {
  const fail = (s, error) => res.status(s).json({ error });
  if (caller.role === 'ctv') return fail(403, 'CTV không dùng mục này.');
  if (req.method === 'GET') {
    const view = String(req.query?.view || 'radar'), ppl = await people(admin, caller);
    if (view === 'radar' || view === 'business') {
      const kind = view === 'radar' ? 'news' : 'business', key = 'growth_refresh_' + (view === 'radar' ? 'news' : 'business');
      if (await staleSince(admin, key) > REFRESH_MS || req.query?.refresh) await (view === 'radar' ? refreshNews(admin) : req.query?.refresh === 'backfill' && caller.role === 'manager' ? refreshBusinesses(admin, fetch, 40, 260) : refreshBusinesses(admin)).catch(e => console.error('growth refresh:', e.message));
      const kinds = view === 'radar' ? ['news', 'satellite'] : ['business'];
      const items = checked(await admin.from('growth_items').select('*').in('kind', kinds).order('published_at', { ascending: false, nullsFirst: false }).limit(view === 'radar' ? 200 : 3000));
      const partners = view === 'radar' ? await partnersOf(admin, caller, 'partner') : [];
      return res.status(200).json({ items, people: ppl, partners, canAssign: canAssign(caller), keywords: RADAR_PARTNER_KEYWORDS, me: caller.id });
    }
    if (view === 'partners') return res.status(200).json({ partners: await partnersOf(admin, caller), people: ppl, canAssign: canAssign(caller), me: caller.id });
    if (view === 'neighbor') {
      const snap = checked(await admin.from('dashboard_shared_state').select('data').eq('key', 'snapshot').maybeSingle());
      const since = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10), me = ppl.find(p => p.id === caller.id);
      let rows = (snap?.data?.data || []).filter(r => r.type === 'Internet' && r.date && r.date >= since && r.status === 'Bình thường');
      if (caller.role === 'staff') rows = rows.filter(r => r.staff === me?.acc);
      else if (caller.role === 'lead') rows = rows.filter(r => teamOf({ acc: r.staff }) === me?.team);
      const flyers = await partnersOf(admin, caller, 'neighbor');
      return res.status(200).json({ contracts: rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 300).map(r => ({ id: r.id, date: r.date, staff: r.staff, customer: r.customer, team: teamOf({ acc: r.staff }) })),
        flyers, people: ppl, me: caller.id });
    }
    if (view === 'learn') {
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const camps = checked(await admin.from('outreach_campaigns').select('id,owner_id,tool,template_name,started_at,sent_success').eq('is_test', false).gte('started_at', since).limit(3000));
      const reps = camps.length ? checked(await admin.from('outreach_contacts').select('campaign_id,status,first_reply_at').in('campaign_id', camps.map(c => c.id)).not('first_reply_at', 'is', null).limit(20000)) : [];
      const m = new Map();
      for (const r of reps) { const x = m.get(r.campaign_id) || { replies: 0, positive: 0, won: 0 }; x.replies++; if (['agreed', 'assigned', 'won'].includes(r.status)) x.positive++; if (r.status === 'won') x.won++; m.set(r.campaign_id, x); }
      return res.status(200).json({ ...learnStats(camps, m), campaigns: camps.length, isManager: caller.role === 'manager' });
    }
    return fail(400, 'Mục không hợp lệ.');
  }
  if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
  const b = req.body || {};
  if (b.op === 'item') {                     // giao / nhận / đổi trạng thái một điểm radar hoặc doanh nghiệp
    let item;
    if (b.id) item = checked(await admin.from('growth_items').select('*').eq('id', Number(b.id)).maybeSingle());
    else if (b.cell) {                        // ô vệ tinh: tạo dòng khi có người thao tác
      const c = b.cell;
      item = checked(await admin.from('growth_items').upsert({ kind: 'satellite', ext_id: str(c.id, 40), title: `Khu đang mọc nhà (${Math.round(c.change * 100)}% diện tích mới)`, lat: Number(c.lat), lng: Number(c.lng), score: Number(c.change), info: { recent: c.recent, base: c.base } }, { onConflict: 'kind,ext_id' }).select().single());
    }
    if (!item) return fail(404, 'Không tìm thấy mục.');
    const patch = { updated_at: new Date().toISOString() };
    if (b.owner !== undefined) {
      const self = b.owner === caller.id && (!item.owner_id || item.owner_id === caller.id);
      if (!canAssign(caller) && !self) return fail(403, 'Chỉ Trưởng phòng/Trưởng bầy được giao việc; nhân sự chỉ nhận mục chưa ai nhận.');
      patch.owner_id = b.owner || null; if (b.owner && item.status === 'new') patch.status = 'assigned';
    }
    if (b.status) { if (!Object.hasOwn(ITEM_STATUS, b.status)) return fail(400, 'Trạng thái không hợp lệ.'); if (!canAssign(caller) && item.owner_id !== caller.id) return fail(403, 'Mục này không phải của bạn.'); patch.status = b.status; }
    if (b.note !== undefined) patch.note = str(b.note, 500);
    const row = checked(await admin.from('growth_items').update(patch).eq('id', item.id).select().single());
    if (b.owner && b.owner !== caller.id) {
      const where = row.kind === 'business' ? `🏢 DOANH NGHIỆP MỚI THÀNH LẬP\n${row.title}\n📍 ${row.place || ''}${row.info?.industry ? '\nNgành: ' + row.info.industry.name : ''}\nTìm SĐT: https://www.google.com/maps/search/${encodeURIComponent(row.title + ' ' + (row.place || 'Đà Nẵng'))}`
        : `📡 RADAR NHÀ MỚI – khu bạn phụ trách\n${row.title}${row.place ? '\n📍 ' + row.place : ''}${row.lat ? `\nBản đồ: https://www.google.com/maps?q=${row.lat},${row.lng}` : ''}${row.url ? '\nNguồn: ' + row.url : ''}\n\nQuét đối tác quanh khu này (gõ từng lệnh):\n` + RADAR_PARTNER_KEYWORDS.map(k => `/quet ${k}, ${row.place || 'gần ' + row.lat + ',' + row.lng}`).join('\n')
          + '\nMời họ làm đối tác: tạo link giới thiệu ở dashboard → Kênh khai thác → Đối tác & link.';
      await notifyProfile(admin, b.owner, where).catch(() => false);
    }
    return res.status(200).json({ item: row });
  }
  if (b.op === 'lookup') {                   // gửi danh sách DN sang GM Scanner trên máy của chính người bấm để tra Google Maps
    const devs = checked(await admin.from('zm_devices').select('id,name,last_seen,version').eq('profile_id', caller.id).is('revoked_at', null).not('name', 'like', 'Theo dõi Top Zalo%'));
    const live = devs.filter(d => Date.now() - Date.parse(d.last_seen || 0) < 3 * 60e3);
    if (!live.length) return fail(409, devs.length ? 'GM Scanner trên máy bạn đang tắt hoặc mất kết nối. Mở Chrome có GM Scanner (bật 📱 kết nối dashboard) rồi bấm lại.' : 'Bạn chưa kết nối GM Scanner. Vào Nhân sự số → AI Zalo Maps để lấy mã kết nối cho máy.');
    const ver = v => String(v || '0').split('.').map(Number).reduce((s, x, i) => s + (x || 0) * [1e6, 1e3, 1][i], 0);
    if (!live.some(d => ver(d.version) >= ver('3.5.0'))) return fail(409, 'GM Scanner trên máy cần cập nhật lên bản 3.5.0 (bấm Cập nhật trong GM Scanner) rồi bấm lại.');
    const busy = checked(await admin.from('zm_commands').select('id').eq('profile_id', caller.id).eq('type', 'lookup').in('status', ['queued', 'claimed']).gte('created_at', new Date(Date.now() - 20 * 60e3).toISOString()));
    if (busy.length) return fail(409, 'Máy đang tra một lượt trước, đợi xong rồi bấm tiếp.');
    const ids = [...new Set((b.ids || []).map(Number).filter(Boolean))].slice(0, 40);
    if (!ids.length) return fail(400, 'Không có doanh nghiệp nào cần tra.');
    const items = checked(await admin.from('growth_items').select('id,title,place,ward').eq('kind', 'business').in('id', ids));
    checked(await admin.from('zm_commands').insert({ profile_id: caller.id, type: 'lookup', args: { items: items.map(i => ({ id: i.id, q: [coreName(i.title), i.ward || '', 'Đà Nẵng'].filter(Boolean).join(', '), core: coreName(i.title) })) } }));
    return res.status(200).json({ queued: items.length });
  }
  if (b.op === 'partner') {                  // tạo link/QR giới thiệu
    const kind = Object.hasOwn(PARTNER_KIND, b.kind) ? b.kind : 'partner';
    const owner = canAssign(caller) && b.owner ? String(b.owner) : caller.id;
    const name = str(b.name, 120); if (!name) return fail(400, 'Nhập tên đối tác / khu.');
    const code = randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 8);
    const row = checked(await admin.from('growth_partners').insert({ code, owner_id: owner, kind, name, phone: cleanPhone(b.phone) || null, note: str(b.note, 300) || null,
      item_id: b.item_id ? Number(b.item_id) : null, ref: str(b.ref, 40) || null }).select().single());
    return res.status(200).json({ partner: { ...row, link: leadLink(ORIGIN, row.code), leads: 0, won: 0 } });
  }
  if (b.op === 'partner-off') {
    const p = checked(await admin.from('growth_partners').select('id,owner_id').eq('id', String(b.id || '')).maybeSingle());
    if (!p || (p.owner_id !== caller.id && !canAssign(caller))) return fail(404, 'Không tìm thấy link.');
    checked(await admin.from('growth_partners').update({ active: !!b.active }).eq('id', p.id));
    return res.status(200).json({ ok: true });
  }
  if (b.op === 'broadcast-winner') {         // TP gửi mẫu tin đang thắng cho cả phòng
    if (caller.role !== 'manager') return fail(403, 'Chỉ Trưởng phòng gửi cho cả phòng.');
    const text = str(b.text, 1500); if (!text) return fail(400, 'Chưa có nội dung.');
    const ps = checked(await admin.from('profiles').select('id').in('role', ['lead', 'staff']));
    let sent = 0; for (const p of ps) if (await notifyProfile(admin, p.id, text).catch(() => false)) sent++;
    return res.status(200).json({ sent });
  }
  return fail(400, 'Thao tác không hợp lệ.');
}

// ---- Công khai: khách để lại số qua link/QR ----
const leadCampaignId = (pid, t = Date.now()) => 'gt-' + new Date(t + 7 * 3600e3).toISOString().slice(0, 7).replace('-', '') + String(parseInt(String(pid).replace(/[^0-9a-f]/gi, '').slice(0, 8) || '0', 16) % 1e6).padStart(6, '0');
export { leadCampaignId };
export async function growthPublic(req, res, adminOverride) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (s, error) => res.status(s).json({ ok: false, error });
  try {
    const admin = adminOverride || getSupabaseAdmin();
    const code = String(req.query?.c || req.body?.c || '').toLowerCase();
    if (!/^[a-z0-9]{6,16}$/.test(code)) return fail(404, 'Link không hợp lệ.');
    const p = checked(await admin.from('growth_partners').select('id,owner_id,kind,name,active,ref').eq('code', code).maybeSingle());
    if (!p || !p.active) return fail(404, 'Link đã hết hiệu lực.');
    const owner = checked(await admin.from('profiles').select('id,full_name,acc').eq('id', p.owner_id).maybeSingle());
    if (req.method === 'GET') return res.status(200).json({ ok: true, kind: p.kind, name: p.kind === 'neighbor' ? '' : p.name, staff: owner?.full_name || 'FPT Telecom' });
    if (req.method !== 'POST') return fail(405, 'Phương thức không hỗ trợ.');
    const b = req.body || {};
    if (b.website) return res.status(200).json({ ok: true });                       // bẫy máy spam
    const phone = cleanPhone(b.phone); if (!phone) return fail(400, 'Số điện thoại chưa đúng.');
    const ip = sha(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() + '|ibb5').slice(0, 24);
    const recent = checked(await admin.from('growth_leads').select('id', { count: 'exact', head: false }).eq('ip_hash', ip).gte('created_at', new Date(Date.now() - 3600e3).toISOString()));
    if (recent.length >= 5) return fail(429, 'Bạn gửi nhiều quá, thử lại sau.');
    const now = new Date().toISOString(), cid = leadCampaignId(p.owner_id);
    const dev = checked(await admin.from('zm_devices').select('tool').eq('profile_id', p.owner_id).is('revoked_at', null).not('name', 'like', 'Theo dõi Top Zalo%').limit(1));
    const camp = checked(await admin.from('outreach_campaigns').select('id,phones_count').eq('id', cid).maybeSingle());
    if (!camp) checked(await admin.from('outreach_campaigns').insert({ id: cid, cc_id: null, tool: dev[0]?.tool || 'chot_care', source: 'referral', owner_id: p.owner_id, segment: 'customer', is_test: false,
      name: 'Khách giới thiệu ' + cid.slice(7, 9) + '/' + cid.slice(3, 7), started_at: now, phones_count: 1, sent_success: 0, created_by: 'Link giới thiệu', updated_at: now }));
    else checked(await admin.from('outreach_campaigns').update({ phones_count: (camp.phones_count || 0) + 1, updated_at: now }).eq('id', cid));
    const need = str(b.need, 300), name = str(b.name, 80), address = str(b.address, 200);
    const src = `${PARTNER_KIND[p.kind]}: ${p.name}${p.ref ? ' (HĐ ' + p.ref + ')' : ''}`;
    const ex = checked(await admin.from('outreach_contacts').select('id,reply_count').eq('campaign_id', cid).eq('phone', phone).maybeSingle());
    const fields = { reply_text: `[${src}] ${need || 'Khách để lại số, cần tư vấn'}`, last_reply_at: now, status: 'replied', name: name || null, address: address || null, note: src, updated_at: now };
    const contact = ex ? checked(await admin.from('outreach_contacts').update({ ...fields, reply_count: (ex.reply_count || 0) + 1 }).eq('id', ex.id).select('id').single())
      : checked(await admin.from('outreach_contacts').insert({ campaign_id: cid, phone, first_reply_at: now, reply_count: 1, ...fields }).select('id').single());
    await admin.rpc('zm_reserve', { p_owner: p.owner_id, p_campaign: cid, p_tool: dev[0]?.tool || 'chot_care', p_phones: [phone], p_days: 60, p_commit: true }).then(() => null, () => null);
    checked(await admin.from('growth_leads').insert({ partner_id: p.id, owner_id: p.owner_id, name: name || null, phone, need: need || null, address: address || null, contact_id: contact.id, ip_hash: ip }));
    await admin.from('zm_events').insert({ profile_id: p.owner_id, kind: 'reply', text: `Khách mới từ ${src}` });
    await notifyProfile(admin, p.owner_id, `🎯 KHÁCH MỚI TỪ ${PARTNER_KIND[p.kind].toUpperCase()}\n${name || 'Khách'} · ${phone}${address ? '\n📍 ' + address : ''}\n💬 ${need || 'Cần tư vấn'}\nNguồn: ${p.name}${p.ref ? ' (HĐ ' + p.ref + ')' : ''}\n\nGọi/nhắn khách trong ${REPLY_RULES.remind1} phút. Xử lý xong gõ: /xong ${phone}`).catch(() => false);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('growth public:', e.code || e.message);
    return fail(500, 'Chưa gửi được, vui lòng thử lại.');
  }
}

// Kết quả tra Maps do GM Scanner gửi về (op 'lookup' của máy). Chỉ nhận khi tên khớp đủ; lưu cả lượt "không thấy" để không tra lại vô ích.
export async function growthLookupResult(admin, pid, body) {
  const list = Array.isArray(body.results) ? body.results.slice(0, 50) : [];
  if (!list.length) return { ok: true, saved: 0 };
  const items = checked(await admin.from('growth_items').select('id,title,place,ward,info').eq('kind', 'business').in('id', list.map(r => Number(r.id)).filter(Boolean)));
  let found = 0;
  for (const it of items) {
    const r = list.find(x => Number(x.id) === it.id) || {};
    const p = r.place ? { name: str(r.place.name, 200), address: str(r.place.address, 300), phone: str(r.place.phone, 30), category: str(r.place.category, 120), status: str(r.place.status, 60), url: str(r.place.url, 600) } : null;
    const m = mapsMatch(it, p);
    const maps = m.level === 'none' ? { found: false, at: new Date().toISOString(), seen: p?.name || null, by: pid }
      : { found: true, level: m.level, score: m.score, ...p, at: new Date().toISOString(), by: pid };
    if (maps.found) found++;
    checked(await admin.from('growth_items').update({ info: { ...(it.info || {}), maps }, updated_at: new Date().toISOString() }).eq('id', it.id));
  }
  return { ok: true, saved: items.length, found };
}
export { MATCH_LABEL };
