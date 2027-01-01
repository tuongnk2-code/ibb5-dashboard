// KÊNH TĂNG TRƯỞNG – máy chủ (anh Tường duyệt 18/12/2026)
// GET  ?mode=growth&view=radar|business|neighbor|learn|partners   (đăng nhập; CTV như nhân viên)
// POST ?mode=growth {op}                                           (giao việc, cập nhật trạng thái, tạo link, gửi mẫu thắng)
// GET/POST ?mode=gt                                                (công khai: trang khách để lại số qua link/QR)
import { createHash, randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from './_supabaseAdmin.js';
import { teamOf } from '../js/dailyReportModel.js';
import { notifyProfile, byTeamOrder } from './_zaloMaps.js';
import { redoSlot, wrongProvince, recordScan, MAX_REDO } from './_zaloMapsGateScan.js';
import { flowLog, assignCheck, radarCheck, leadCheck } from './_zaloMapsGateFlow.js';
import { NEWS_QUERIES, newsUrl, parseRss, newsSignal, newsPlace, parseBusinessList, parseIndustry, businessPriority, learnStats, cleanPhone, leadLink,
  PARTNER_KIND, ITEM_STATUS, carePatch, isMobile, RADAR_PARTNER_KEYWORDS, coreName, mapsMatch, houseAddr, MATCH_LABEL, CHANNELS } from '../js/growthModel.js';
import { PROVINCES, PROVINCE_BY, SLOTS_DAILY, provincesOfSlot, provinceName } from '../js/growthProvinces.js';
import { DIGITAL_ROLES } from '../js/digitalWorkerAccess.js';
import { REPLY_RULES } from '../js/zaloMapsRules.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]+/g, ' ').trim().slice(0, max);
const sha = v => createHash('sha256').update(String(v)).digest('hex');
const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://ibb5-dashboard.vercel.app';
const UA = { 'User-Agent': 'Mozilla/5.0 (IBB5-Dashboard; noi bo FPT Telecom Da Nang)' };
const REFRESH_MS = 6 * 3600e3;

// Doanh nghiệp mới (màn Trưởng phòng): chỉ DN có SĐT di động + KH đã giao / đã cập nhật tình trạng (luôn đủ).
// DN không SĐT hoặc chỉ có số bàn không vào danh sách, không thống kê. todo = xem thêm DN đang chờ tra Maps (mới nhất trước, máy chủ giới hạn ~4,5 MB/lượt).
const BIZ_COLS = 'id,ext_id,title,place,ward,province,score,info,owner_id,status,note,care_log,care_at,care_next,created_at';
export async function businessItems(admin, { from, provinces = [], todo = false, max = 2000, maxBytes = 4e6 }) {
  const base = (cols, opt) => { let q = admin.from('growth_items').select(cols, opt).eq('kind', 'business').gte('published_at', from); if (provinces.length) q = q.in('province', provinces); return q; };
  const waiting = q => q.is('info->maps', null).eq('info->>branch', 'false');
  const read = async (only, cap = 20000) => { const rows = [];
    for (let at = 0; at < cap; at += 1000) { const part = checked(await only(base(BIZ_COLS)).order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).range(at, Math.min(at + 1000, cap) - 1)); rows.push(...part); if (part.length < 1000) break; }
    return rows; };
  const [owned, done, phones, queue, count] = await Promise.all([read(q => q.not('owner_id', 'is', null)), read(q => q.not('status', 'in', '(new,assigned)')),
    read(q => q.not('info->maps->>phone', 'is', null)), todo ? read(waiting, max) : [], todo ? waiting(base('id', { count: 'exact', head: true })) : { count: 0 }]);
  if (count.error) throw count.error;
  const seen = new Set(), items = []; let bytes = 0;
  for (const [must, list] of [[true, owned], [true, done], [true, phones.filter(i => isMobile(i.info.maps.phone))], [false, queue]]) for (const i of list) {
    if (seen.has(i.id)) continue;
    bytes += Buffer.byteLength(JSON.stringify(i)) + 1; if (!must && bytes > maxBytes) break;
    seen.add(i.id); items.push(i);
  }
  return { items, waiting: count.count || 0 };
}

async function staleSince(admin, key) {
  const r = checked(await admin.from('growth_settings').select('value').eq('key', key).maybeSingle());
  return Date.now() - Date.parse(r?.value?.at || 0);
}
const markRefreshed = (admin, key, extra = {}) => admin.from('growth_settings').upsert({ key, value: { at: new Date().toISOString(), ...extra }, updated_at: new Date().toISOString() }, { onConflict: 'key' });

// ---- Làm mới nguồn (tự chạy khi có người mở tab, tối đa 6 giờ/lần) ----
export async function refreshNews(admin, fetcher = fetch) {
  const found = new Map(); let left = [...NEWS_QUERIES];
  for (let i = 0; i < 2 && left.length; i++) { const bad = []; await Promise.all(left.map(async q => {      // FTQ AI: nguồn nào lỗi thì đọc lại ngay một lần
    try {
      const r = await fetcher(newsUrl(q), { headers: UA, signal: AbortSignal.timeout(12000) });
      if (r.status >= 400) throw new Error('nguồn trả lỗi ' + r.status);
      const xml = await r.text();
      for (const it of parseRss(xml)) { const s = newsSignal(it); if (s && !found.has(it.url)) found.set(it.url, { it, s }); }
    } catch { bad.push(q); }
  })); left = bad; }
  const rows = [...found.values()].map(({ it, s }) => ({ kind: 'news', ext_id: sha(it.url).slice(0, 32), title: str(it.title, 300), url: str(it.url, 1000), place: str(s.place, 120) || null,
    score: s.score, info: { tags: s.tags, qty: s.qty, source: it.source }, published_at: Number.isNaN(Date.parse(it.published)) ? null : new Date(it.published).toISOString() }));
  if (rows.length) checked(await admin.from('growth_items').upsert(rows, { onConflict: 'kind,ext_id', ignoreDuplicates: true }));
  const fails = Number((await getSetting(admin, 'growth_refresh_news'))?.fails) || 0;
  const gate = await radarCheck(admin, { total: NEWS_QUERIES.length, failed: left.length, found: rows.length, fails }, (id, text) => notifyProfile(admin, id, text)).catch(e => { console.error('gate radar:', e.message); return {}; });
  await markRefreshed(admin, 'growth_refresh_news', { n: rows.length, ...(gate.again ? { fails: fails + 1, at: new Date(Date.now() - REFRESH_MS + 30 * 60e3).toISOString() } : {}) });   // còn nguồn lỗi: 30 phút nữa đọc lại
  return rows.length;
}
// Đọc trang nguồn có giãn nhịp; nguồn chặn (429) hoặc lỗi thì BÁO LỖI để lượt sau đọc lại, không coi là "không có DN mới"
function sourceReader(fetcher) {
  const gap = fetcher === fetch ? 600 : 0; let next = 0;
  return async url => {
    const wait = next - Date.now(); next = Math.max(Date.now(), next) + gap;
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const r = await fetcher(url, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return '';
    if (r.status >= 400) throw new Error('nguồn trả lỗi ' + r.status);
    return r.text();
  };
}
const dayAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
// Danh sách DN mới của 1 tỉnh: lưu ngay từng trang. Dừng khi gặp trang đã có đủ – nhưng chỉ khi lần trước đã đọc trọn (growth_cover);
// lần trước dở dang thì đọc tiếp qua các trang đã có, tới khi hết DN thành lập trong 7 ngày.
export async function refreshBusinesses(admin, fetcher = fetch, { maxPages = 40, province = 'Da-Nang', deep = false, deadline = Infinity } = {}) {
  if (!PROVINCE_BY[province]) throw new Error('Tỉnh không hợp lệ');
  const cutoff = dayAgo(60), recent = dayAgo(deep ? 30 : 7), get = sourceReader(fetcher);   // nguồn trộn cả DN cũ: chỉ lấy DN thành lập trong 60 ngày
  const key = 'growth_cover_' + province, full = !deep && !!(await getSetting(admin, key))?.full;
  let added = 0;
  for (let p = 1; p <= maxPages; p++) {
    if (Date.now() > deadline) throw new Error('hết giờ, lượt sau đọc tiếp');
    const list = parseBusinessList(await get('https://infodoanhnghiep.com/' + province + '/' + (p > 1 ? 'trang-' + p + '/' : '')));
    if (!list.length) { if (p === 1) throw new Error('trang nguồn trống'); break; }
    const mst = list.map(b => b.mst), have = new Set([...checked(await admin.from('growth_items').select('ext_id').eq('kind', 'business').in('ext_id', mst)), ...checked(await admin.from('growth_skip').select('ext_id').in('ext_id', mst))].map(r => r.ext_id));
    const add = [...new Map(list.filter(b => !have.has(b.mst) && (!b.founded || b.founded >= cutoff)).map(b => [b.mst, b])).values()];
    if (add.length) {
      if (full && !added) await setSetting(admin, key, { full: false, at: new Date().toISOString() });   // dở dang cho tới khi đọc xong
      // chi nhánh không tra được SĐT: chỉ nhớ MST để lần sau bỏ qua, không lưu hồ sơ
      const branches = add.filter(b => b.branch), keep = add.filter(b => !b.branch);
      if (branches.length) checked(await admin.from('growth_skip').upsert(branches.map(b => ({ ext_id: b.mst, reason: 'branch' })), { onConflict: 'ext_id', ignoreDuplicates: true }));
      // nguồn không ghi ngày thành lập (DN vừa lên): lấy ngày hệ thống ghi nhận để vẫn hiện trong danh sách và được tra Maps
      if (keep.length) checked(await admin.from('growth_items').upsert(keep.map(b => ({ kind: 'business', ext_id: b.mst, title: str(b.name, 200), url: b.url, place: str(b.address, 300), ward: str(b.ward, 80) || null,
        province, score: businessPriority(b), info: { industry: null, founded: b.founded, branch: b.branch }, published_at: b.founded ? new Date(b.founded + 'T00:00:00+07:00').toISOString() : new Date().toISOString() })), { onConflict: 'kind,ext_id', ignoreDuplicates: true }));
      added += add.length;
    }
    if (full ? !add.length : !list.some(b => b.founded >= recent)) break;
  }
  await setSetting(admin, key, { full: true, at: new Date().toISOString() });
  await markRefreshed(admin, 'growth_refresh_business', { n: added, province });
  return added;
}
// Ngành chính: đọc trang chi tiết của DN chưa có ngành. Trả về true khi đã đọc hết.
export async function fillIndustry(admin, slugs, fetcher = fetch, deadline = Infinity) {
  const get = sourceReader(fetcher);
  for (;;) {
    const rows = checked(await admin.from('growth_items').select('id,title,url,info').eq('kind', 'business').in('province', slugs).is('info->>industry', null).is('info->>detail', null).order('published_at', { ascending: false }).limit(60));
    if (!rows.length) return true;
    for (let i = 0; i < rows.length; i += 4) {
      if (Date.now() > deadline) return false;
      await Promise.all(rows.slice(i, i + 4).map(async r => {
        const industry = parseIndustry(await get(r.url));
        checked(await admin.from('growth_items').update({ info: { ...(r.info || {}), industry, detail: true }, score: businessPriority({ name: r.title, industry }) }).eq('id', r.id));
      }));
    }
  }
}

export async function getSetting(admin, key) { return checked(await admin.from('growth_settings').select('value').eq('key', key).maybeSingle())?.value ?? null; }
export const setSetting = async (admin, key, value) => checked(await admin.from('growth_settings').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' }));
export async function channelsOff(admin) { return (await getSetting(admin, 'growth_channels'))?.off || []; }
const lookupArg = i => { const p = PROVINCE_BY[i.province] || PROVINCE_BY['Da-Nang']; // tìm bằng tên + địa chỉ đầy đủ: biển hiệu khác tên đăng ký vẫn ra đúng địa điểm
  return { id: i.id, q: [i.title, i.place || [i.ward, p.name].filter(Boolean).join(', ')].join(' '), core: coreName(i.title), addr: houseAddr(i.place), center: p.center }; };
const vnShift = t => new Date(t + 7 * 3600e3);
const verNum = v => String(v || '0').split('.').map(Number).reduce((s, x, i) => s + (x || 0) * [1e6, 1e3, 1][i], 0);

// ---- LỊCH TỰ ĐỘNG (anh Tường quy ước 18/12/2026) ----
// 08:00 quét Miền Trung + Tây Nguyên, 14:00 các tỉnh còn lại: đọc trang nguồn từng tỉnh (máy chủ) → gửi danh sách sang GM Scanner trên máy
// Trưởng phòng tra Google Maps (tên, địa chỉ, SĐT, ngành) → nạp dashboard → TP phân việc (ưu tiên DN có SĐT).
// Máy TP tắt đúng giờ: phần tra Maps đợi, máy mở lại là chạy ngay, BẤT KỂ GIỜ NÀO (pg_cron gọi 3 phút/lần cả ngày đêm; quy ước 31/12/2026).
// Thứ tự: ca trong ngày chỉ tra DN ghi nhận hôm nay; tra bù đi từ NGÀY GẦN NHẤT lùi dần đến NGÀY XA NHẤT, hết ngày này mới sang ngày trước.
export async function managerDevice(admin) {
  const mgr = checked(await admin.from('profiles').select('id').eq('role', 'manager'));
  if (!mgr.length) return null;
  const devs = checked(await admin.from('zm_devices').select('id,profile_id,last_seen,version,status').in('profile_id', mgr.map(m => m.id)).is('revoked_at', null).not('name', 'like', 'Theo dõi Top Zalo%'));
  return devs.filter(d => Date.now() - Date.parse(d.last_seen || 0) < 3 * 60e3 && verNum(d.version) >= verNum('3.5.0')).sort((a, b) => Date.parse(b.last_seen) - Date.parse(a.last_seen))[0] || null;
}
const vnDayStart = t => new Date(Math.floor((t + 7 * 3600e3) / 864e5) * 864e5 - 7 * 3600e3).toISOString();
// slugs = tỉnh của ca: chỉ DN ghi nhận hôm nay. slugs = null: tra bù mọi tỉnh, ngày gần nhất trước; cùng một ngày thì Miền Trung + Tây Nguyên trước
async function autoLookup(admin, slugs, now = Date.now()) {
  const dev = await managerDevice(admin);
  if (!dev) return { wait: 'device' };
  if (!slugs && ['running', 'captcha'].includes(dev.status?.status)) return { wait: 'busy' };   // tra bù nhường phiên quét đang chạy trên máy
  const busy = checked(await admin.from('zm_commands').select('id').eq('profile_id', dev.profile_id).eq('type', 'lookup').in('status', ['queued', 'claimed']).gte('created_at', new Date(Date.now() - 20 * 60e3).toISOString()));
  if (busy.length) return { wait: 'busy' };
  const last = checked(await admin.from('zm_commands').select('result,done_at').eq('profile_id', dev.profile_id).eq('type', 'lookup').eq('status', 'done').gte('done_at', new Date(Date.now() - 60 * 60e3).toISOString()).order('done_at', { ascending: false }).limit(1))[0];
  if (last && last.result?.ok === false) return { wait: 'captcha' };   // Google hỏi captcha: nghỉ 1 giờ, không tra dồn
  const SIZE = 40, pick = async (n, narrow = q => q) => checked(await narrow(admin.from('growth_items').select('id,title,place,ward,province,info,published_at').eq('kind', 'business').is('info->maps', null).eq('info->>branch', 'false'))
    .order('published_at', { ascending: false, nullsFirst: false }).limit(n));
  let todo = [];
  if (slugs) todo = await pick(SIZE, q => q.in('province', slugs).gte('published_at', vnDayStart(now)));
  else {
    const newest = (await pick(1))[0];
    if (newest?.published_at) {
      const day = vnDayStart(Date.parse(newest.published_at));
      for (const s of SLOTS_DAILY) if (todo.length < SIZE) todo.push(...await pick(SIZE - todo.length, q => q.in('province', provincesOfSlot(s.key).map(p => p.slug)).gte('published_at', day)));
      if (todo.length < SIZE) todo.push(...await pick(SIZE - todo.length, q => q.lt('published_at', day)));   // ngày này sắp hết: lấy tiếp ngày trước cho đủ lượt
    }
    if (!todo.length) todo = await pick(SIZE);      // DN thiếu ngày hoặc thiếu tỉnh
  }
  if (!todo.length) return { done: true };
  checked(await admin.from('zm_commands').insert({ profile_id: dev.profile_id, type: 'lookup', args: { items: todo.map(lookupArg), auto: true } }));
  return { queued: todo.length };
}
// FTQ AI: lượt tra Maps do nhân sự bấm mà máy nhận rồi im quá 20 phút → gửi lại phần chưa tra, tối đa 2 lần (lượt của ca tự động thì autoLookup tự gửi lại)
export async function recoverLookups(admin, now = Date.now()) {
  const stuck = checked(await admin.from('zm_commands').select('id,profile_id,chat_id,args,created_at').eq('type', 'lookup').eq('status', 'claimed').gte('created_at', new Date(now - 12 * 3600e3).toISOString()))
    .filter(c => now - Date.parse(c.created_at) > 20 * 60e3);
  for (const c of stuck) {
    checked(await admin.from('zm_commands').update({ status: 'expired' }).eq('id', c.id));
    if (c.args?.auto) { await flowLog(admin, { profile_id: c.profile_id, stage: 'lookup', job_id: 'lookup-' + c.id, result: 'redo', over: 1, total: (c.args.items || []).length, blocked: (c.args.items || []).length, reason: 'máy im quá 20 phút, gửi lại phần chưa tra' }); continue; }
    const ids = (c.args?.items || []).map(i => i.id), n = c.args?.redo || 0;
    const left = ids.length ? checked(await admin.from('growth_items').select('id,info').in('id', ids)).filter(i => !i.info?.maps).map(i => i.id) : [];
    if (!left.length) continue;
    await flowLog(admin, { profile_id: c.profile_id, stage: 'lookup', job_id: 'lookup-' + c.id, result: n < MAX_REDO ? 'redo' : 'return', over: Math.min(n + 1, MAX_REDO), total: ids.length, blocked: left.length, passed: ids.length - left.length, reason: `máy im quá 20 phút, còn ${left.length} DN chưa tra` });
    if (n < MAX_REDO) checked(await admin.from('zm_commands').insert({ profile_id: c.profile_id, chat_id: c.chat_id || null, type: 'lookup', args: { items: c.args.items.filter(i => left.includes(i.id)), redo: n + 1 } }));
    else await notifyProfile(admin, c.profile_id, `🛡 FTQ AI: còn ${left.length} doanh nghiệp chưa tra được Google Maps sau ${n} lần gửi lại. Kiểm tra máy đang mở GM Scanner rồi bấm tra lại trên dashboard.`).catch(() => false);
  }
  return stuck.length;
}
// Tra bù, mỗi lượt 40 DN: sau 08:00 chạy khi các ca tới giờ đã tra xong; trước 08:00 chạy ngay
async function backlogLookup(admin) {
  const { count, error } = await admin.from('growth_items').select('id', { count: 'exact', head: true }).eq('kind', 'business').is('info->maps', null).eq('info->>branch', 'false');
  if (error) throw error;
  return { left: count || 0, ...(count ? await autoLookup(admin, null) : { done: true }), at: new Date().toISOString() };
}
// DN đã tra Maps mà không có SĐT di động: xóa hồ sơ, chỉ nhớ MST. Đợi 30 phút sau khi tra để FTQ AI soát và cho tra lại nếu máy lỗi.
export const purgeNoMobile = async (admin, now = Date.now()) => checked(await admin.rpc('growth_purge', { p_before: new Date(now - 30 * 60e3).toISOString() }));
export async function growthTick(admin, { now = Date.now(), fetcher = fetch, budget = 50000, force = '' } = {}) {
  if ((await channelsOff(admin)).includes('business')) return { skip: 'off' };
  const today = vnShift(now).toISOString().slice(0, 10), hour = vnShift(now).getUTCHours();
  const prev = await getSetting(admin, 'growth_daily');
  const st = prev?.date === today ? prev : { date: today, slots: {} };
  if (st.lock && now - Date.parse(st.lock) < 150e3) return { skip: 'busy' };
  st.lock = new Date(now).toISOString(); await setSetting(admin, 'growth_daily', st);
  const t0 = Date.now(), out = [];
  const bot = async r => { const m = checked(await admin.from('profiles').select('id').eq('role', 'manager'))[0]; if (m) await recordScan(admin, { profile_id: m.id, stage: 'scan', tool: 'chot_care', source: 'maps', block_total: 0, ...r }); };
  try {
    await recoverLookups(admin, now).catch(e => console.error('gate lookup:', e.message));
    await purgeNoMobile(admin, now).catch(e => console.error('growth purge:', e.message));
    for (const s of SLOTS_DAILY) {
      if (hour < s.hour && force !== s.key) continue;
      const slugs = provincesOfSlot(s.key).map(p => p.slug);
      const x = st.slots[s.key] ||= { queue: [...slugs], found: {}, started: new Date(now).toISOString() };
      while (x.queue.length && Date.now() - t0 < budget) {
        const slug = x.queue[0];
        try { x.found[slug] = await refreshBusinesses(admin, fetcher, { province: slug, deadline: t0 + budget }); x.queue.shift(); }
        catch (e) {                                          // nguồn chặn/lỗi: giữ tỉnh trong hàng đợi, lượt sau (3 phút) đọc lại; quá 8 lần thì bỏ qua và ghi lỗi
          console.error('growth tick', slug, e.message);
          const n = (x.tries ||= {})[slug] = (x.tries[slug] || 0) + 1;
          if (n >= 8) { x.found[slug] = -1; x.queue.shift(); }
          await setSetting(admin, 'growth_daily', st); break;
        }
        await setSetting(admin, 'growth_daily', st);
      }
      if (x.queue.length) { out.push(s.key + ': đang quét nguồn'); break; }
      if (!x.crawled) {                                        // FTQ AI: đủ tỉnh chưa? tỉnh nào lỗi thì tự đọc lại
        const bad = slugs.filter(g => x.found[g] === -1), base = { job_id: `auto-${s.key}-${today}`, total: slugs.length, blocked: bad.length, passed: slugs.length - bad.length, others: 0 };
        const names = bad.map(provinceName).join(', ');
        if (redoSlot(x)) {
          await setSetting(admin, 'growth_daily', st);
          await bot({ ...base, result: 'redo', over: x.redo, reason: `thiếu ${bad.length}/${slugs.length} tỉnh: ${names}`.slice(0, 300) });
          out.push(s.key + ': FTQ AI cho quét lại ' + bad.length + ' tỉnh'); break;
        }
        // đúng địa bàn: địa chỉ ghi tỉnh khác thì chuyển về đúng tỉnh
        const fresh = checked(await admin.from('growth_items').select('id,place,province').eq('kind', 'business').in('province', slugs).gte('created_at', x.started));
        let moved = 0;
        for (const it of fresh) { const to = wrongProvince(it); if (to) { checked(await admin.from('growth_items').update({ province: to }).eq('id', it.id)); moved++; } }
        x.moved = moved; x.missing = bad;
        await bot({ ...base, others: moved, result: bad.length ? 'return' : 'pass', over: x.redo || 0, reason: bad.length ? `thiếu ${bad.length}/${slugs.length} tỉnh sau ${x.redo || 0} lần quét lại: ${names}`.slice(0, 300) : '' });
      }
      x.crawled ||= new Date().toISOString();
      if (!x.detail) {
        const ok = await fillIndustry(admin, slugs, fetcher, t0 + budget).catch(e => { console.error('growth detail:', e.message); return false; });
        x.detailTries = (x.detailTries || 0) + 1;
        if (!ok && x.detailTries < 20) { out.push(s.key + ': đang đọc ngành chính'); break; }
        x.detail = new Date().toISOString();
        if (!ok) await bot({ job_id: `auto-${s.key}-${today}`, result: 'alert', total: slugs.length, blocked: 0, others: 0, passed: slugs.length, over: 0, reason: 'chưa đọc hết ngành chính của DN mới sau 20 lượt' });
      }
      if (x.looked) continue;
      const r = await autoLookup(admin, slugs, now);
      x.lookup = { ...r, at: new Date().toISOString() };
      if (r.done) {
        x.looked = new Date().toISOString();
        const items = checked(await admin.from('growth_items').select('info').eq('kind', 'business').in('province', slugs).gte('created_at', x.started));
        x.total = items.length; x.phones = items.filter(i => isMobile(i.info?.maps?.phone)).length;
        const mgr = checked(await admin.from('profiles').select('id').eq('role', 'manager'));
        for (const m of mgr) await notifyProfile(admin, m.id, `🏢 CA ${s.label}: xong\nDN có SĐT di động: ${x.phones} (đã bỏ DN không SĐT, số bàn)\nPhân việc: dashboard → Kênh khai thác → Doanh nghiệp mới (thẻ "Có SĐT, chưa giao").\n🛡 FTQ AI: ${x.missing?.length ? `CHƯA ĐỦ – nguồn lỗi ở ${x.missing.map(provinceName).join(', ')} (đã quét lại ${x.redo || 0} lần)` : `ĐẠT – đủ ${slugs.length} tỉnh, đúng địa bàn${x.redo ? ` (sau ${x.redo} lần quét lại)` : ''}`}.`).catch(() => false);
      }
      out.push(s.key + ': ' + (r.done ? 'xong' : r.wait === 'device' ? 'đợi máy TP mở GM Scanner' : r.wait === 'captcha' ? 'Google hỏi captcha, nghỉ 1 giờ' : r.wait ? 'máy đang tra' : 'đã gửi ' + r.queued + ' DN sang GM Scanner'));
    }
    const dueSlots = SLOTS_DAILY.filter(s => hour >= s.hour);
    if ((dueSlots.length || !force) && dueSlots.every(s => st.slots[s.key]?.looked)) {      // chưa ca nào tới giờ (trước 08:00) cũng tra bù
      const b = await backlogLookup(admin).catch(e => { console.error('growth backlog:', e.message); return null; });
      if (b) { st.backlog = b; if (b.queued) out.push('tra bù: đã gửi ' + b.queued + '/' + b.left + ' DN'); }
    }
  } finally { st.lock = null; await setSetting(admin, 'growth_daily', st); }
  return { ok: true, date: today, steps: out };
}
// Radar nhà mới: tự lấy tin theo lịch (6 giờ/lần trong khung 8h–23h), không phụ thuộc kênh Doanh nghiệp mới
export async function radarTick(admin, fetcher = fetch) {
  if ((await channelsOff(admin)).includes('radar')) return { skip: 'off' };
  if (await staleSince(admin, 'growth_refresh_news') <= REFRESH_MS) return { skip: 'fresh' };
  return { found: await refreshNews(admin, fetcher) };
}
export async function growthCron(req, res, run) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const admin = getSupabaseAdmin();
    const row = checked(await admin.from('growth_cron').select('secret').eq('singleton', true).maybeSingle());
    const got = String(req.headers['x-growth-secret'] || '');
    if (!row?.secret || got.length !== row.secret.length || sha(got) !== sha(row.secret)) return res.status(401).json({ error: 'unauthorized' });
    if (run) return res.status(200).json(await run(admin));
    const radar = vnShift(Date.now()).getUTCHours() < SLOTS_DAILY[0].hour ? { skip: 'night' } : radarTick(admin).catch(e => { console.error('radar cron:', e.message); return { error: true }; });   // chạy song song, lỗi radar không chặn ca quét DN
    return res.status(200).json({ ...(await growthTick(admin)), radar: await radar });
  } catch (e) { console.error('growth cron:', e.message); return res.status(500).json({ error: 'tick failed' }); }
}

async function people(admin, caller) {
  let ps = checked(await admin.from('profiles').select('id,role,full_name,acc').in('role', DIGITAL_ROLES)).sort(byTeamOrder);
  return ps.map(p => ({ id: p.id, acc: p.acc || p.full_name + (p.role === 'ctv' ? ' (CTV)' : ''), name: p.full_name, team: teamOf(p), role: p.role }));
}
const canAssign = caller => caller.role === 'manager' || caller.role === 'lead';

async function partnersOf(admin, caller, kind) {
  let q = admin.from('growth_partners').select('id,code,owner_id,kind,name,phone,note,item_id,ref,active,created_at').order('created_at', { ascending: false }).limit(500);
  if (kind) q = q.eq('kind', kind);
  if (!canAssign(caller)) q = q.eq('owner_id', caller.id);      // nhân viên, CTV: chỉ link của mình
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
  if (req.method === 'GET') {
    const view = String(req.query?.view || 'radar'), ppl = await people(admin, caller);
    if (view === 'radar' || view === 'business') {
      const kind = view === 'radar' ? 'news' : 'business', key = 'growth_refresh_' + (view === 'radar' ? 'news' : 'business');
      const boss = caller.role === 'manager';
      if (view === 'business' && !boss) {       // nhân sự / trưởng bầy: chỉ KH Trưởng phòng đã giao cho mình, mọi ngày và mọi tỉnh
        const mine = [];
        for (let at = 0; at < 6000; at += 1000) { const part = checked(await admin.from('growth_items').select('*').eq('kind', 'business').eq('owner_id', caller.id).order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).range(at, at + 999)); mine.push(...part); if (part.length < 1000) break; }
        return res.status(200).json({ items: mine, people: ppl.filter(p => p.id === caller.id), canAssign: false, me: caller.id, isManager: false, counts: [], daily: null, off: [] });
      }
      const off = await channelsOff(admin), prov = String(req.query?.province || '');
      if (view === 'radar' && !off.includes('radar') && (await staleSince(admin, key) > REFRESH_MS || req.query?.refresh)) await refreshNews(admin).catch(e => console.error('growth refresh:', e.message));
      if (view === 'business' && req.query?.refresh && caller.role === 'manager' && PROVINCE_BY[prov]) await refreshBusinesses(admin, fetch, { province: prov, deep: req.query.refresh === 'backfill', deadline: Date.now() + 40000 }).catch(e => console.error('growth refresh:', e.message));
      const q = admin.from('growth_items').select('*').in('kind', ['news', 'satellite']).order('published_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false });
      if (view === 'business') {
        const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query?.from || '') ? req.query.from : new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
        const { items, waiting } = await businessItems(admin, { todo: !!req.query?.todo, from: new Date(from + 'T00:00:00+07:00').toISOString(), provinces: prov.split(',').filter(s => PROVINCE_BY[s]) });
        const counts = checked(await admin.rpc('growth_province_counts', { p_since: new Date(Date.now() - 30 * 864e5).toISOString() }).then(r => r, () => ({ data: [] }))) || [];
        const daily = (await getSetting(admin, 'growth_daily')) || null;
        return res.status(200).json({ items, people: ppl, canAssign: boss, me: caller.id, isManager: boss, counts, daily, off, waiting });
      }
      const items = checked(await q.range(0, 199));
      for (const i of items) if (i.kind === 'news') i.place = newsPlace(i.title) || null;   // tính lại từ tiêu đề: tin cũ lưu sai tên khu cũng hiện đúng
      const partners = await partnersOf(admin, caller, 'partner');
      return res.status(200).json({ items, people: ppl, partners, canAssign: canAssign(caller), keywords: RADAR_PARTNER_KEYWORDS, me: caller.id });
    }
    if (view === 'pipeline') {                 // trạng thái các kênh tự động cho VP 3D
      const since = new Date(Date.parse(vnShift(Date.now()).toISOString().slice(0, 10) + 'T00:00:00+07:00')).toISOString();
      const cnt = async q => { const r = await q; if (r.error) throw r.error; return r.count || 0; };
      const touched = checked(await admin.from('growth_items').select('kind,owner_id,status,info,created_at').in('kind', ['business', 'news', 'satellite']).gte('updated_at', since).limit(5000));
      const biz = touched.filter(i => i.kind === 'business'), assignedTo = new Map();
      for (const i of touched) if (i.owner_id && i.status !== 'new') assignedTo.set(i.owner_id, (assignedTo.get(i.owner_id) || 0) + 1);
      const looked = biz.filter(i => (i.info?.maps?.at || '') >= since);
      const [crawled, news, links, leads, dev, skipSeen, skipLooked] = await Promise.all([
        cnt(admin.from('growth_items').select('id', { count: 'exact', head: true }).eq('kind', 'business').gte('created_at', since)),
        cnt(admin.from('growth_items').select('id', { count: 'exact', head: true }).eq('kind', 'news').gte('created_at', since)),
        cnt(admin.from('growth_partners').select('id', { count: 'exact', head: true }).eq('active', true)),
        cnt(admin.from('growth_leads').select('id', { count: 'exact', head: true }).gte('created_at', since)),
        managerDevice(admin),
        cnt(admin.from('growth_skip').select('ext_id', { count: 'exact', head: true }).gte('first_seen', since)),      // DN đã bỏ vẫn tính vào số đã quét / đã tra trong ngày
        cnt(admin.from('growth_skip').select('ext_id', { count: 'exact', head: true }).eq('reason', 'phone').gte('at', since))]);
      return res.status(200).json({ off: await channelsOff(admin), isManager: caller.role === 'manager', daily: await getSetting(admin, 'growth_daily'), tpOnline: !!dev,
        biz: { crawled: crawled + skipSeen, looked: looked.length + skipLooked, phones: looked.filter(i => isMobile(i.info?.maps?.phone)).length, assigned: [...assignedTo.values()].reduce((s, v) => s + v, 0) },
        assignedTo: [...assignedTo].map(([id, n]) => ({ id, n })), radar: { today: news, at: (await getSetting(admin, 'growth_refresh_news'))?.at || null }, partners: { active: links, leads } });
    }
    if (view === 'partners') return res.status(200).json({ partners: await partnersOf(admin, caller), people: ppl, canAssign: canAssign(caller), me: caller.id });
    if (view === 'neighbor') {
      const snap = checked(await admin.from('dashboard_shared_state').select('data').eq('key', 'snapshot').maybeSingle());
      const since = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10), me = ppl.find(p => p.id === caller.id);
      let rows = (snap?.data?.data || []).filter(r => r.type === 'Internet' && r.date && r.date >= since && r.status === 'Bình thường');
      if (!canAssign(caller)) rows = rows.filter(r => caller.acc && r.staff === caller.acc);   // CTV không có Acc → không thấy HĐ nào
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
  if (b.op === 'care') {                     // cập nhật tình trạng KH doanh nghiệp: người được giao hoặc Trưởng phòng
    const item = checked(await admin.from('growth_items').select('*').eq('kind', 'business').eq('id', Number(b.id)).maybeSingle());
    if (!item || (caller.role !== 'manager' && item.owner_id !== caller.id)) return fail(404, 'Khách này không còn được giao cho bạn.');
    if (!item.owner_id) return fail(400, 'Giao khách cho nhân sự trước khi cập nhật tình trạng.');
    const r = carePatch(item, b, caller.id); if (r.error) return fail(400, r.error);
    const row = checked(await admin.from('growth_items').update(r.patch).eq('id', item.id).eq('owner_id', item.owner_id).select().maybeSingle());
    return row ? res.status(200).json({ item: row }) : fail(409, 'Khách vừa được giao cho người khác. Tải lại trang.');
  }
  if (b.op === 'item') {                     // giao / nhận / đổi trạng thái một điểm radar hoặc doanh nghiệp
    let item;
    if (b.id) item = checked(await admin.from('growth_items').select('*').eq('id', Number(b.id)).maybeSingle());
    else if (b.cell) {                        // ô vệ tinh: tạo dòng khi có người thao tác
      const c = b.cell;
      item = checked(await admin.from('growth_items').upsert({ kind: 'satellite', ext_id: str(c.id, 40), title: `Khu đang mọc nhà (${Math.round(c.change * 100)}% diện tích mới)`, lat: Number(c.lat), lng: Number(c.lng), score: Number(c.change), info: { recent: c.recent, base: c.base } }, { onConflict: 'kind,ext_id' }).select().single());
    }
    if (!item) return fail(404, 'Không tìm thấy mục.');
    const patch = { updated_at: new Date().toISOString() };
    if (item.kind === 'business') {           // Doanh nghiệp mới: chỉ Trưởng phòng giao / đổi người; tình trạng cập nhật qua op 'care'
      if (caller.role !== 'manager') return fail(403, 'Chỉ Trưởng phòng được giao doanh nghiệp mới cho nhân sự.');
      if (b.owner === undefined || b.status || b.note !== undefined) return fail(400, 'Thao tác không hợp lệ.');
      if (!b.owner && item.status === 'assigned') patch.status = 'new';
    }
    if (b.owner !== undefined) {
      const self = b.owner === caller.id && (!item.owner_id || item.owner_id === caller.id);
      if (!canAssign(caller) && !self) return fail(403, 'Chỉ Trưởng phòng/Trưởng bầy được giao việc; nhân sự chỉ nhận mục chưa ai nhận.');
      patch.owner_id = b.owner || null; if (b.owner && item.status === 'new') patch.status = 'assigned';
    }
    if (b.status) { if (!Object.hasOwn(ITEM_STATUS, b.status)) return fail(400, 'Trạng thái không hợp lệ.'); if (!canAssign(caller) && item.owner_id !== caller.id) return fail(403, 'Mục này không phải của bạn.'); patch.status = b.status; }
    if (b.note !== undefined) patch.note = str(b.note, 500);
    if (b.owner && b.owner !== item.owner_id) {      // FTQ AI soát trước khi giao
      const g = await assignCheck(admin, String(b.owner), [item]);
      if (g.error) return fail(503, g.error);
      if (g.held) return fail(409, '🛡 FTQ AI: số của doanh nghiệp này nằm trong danh sách chặn, không giao.');
    }
    const row = checked(await admin.from('growth_items').update(patch).eq('id', item.id).select().single());
    if (b.owner && b.owner !== caller.id) {
      const where = row.kind === 'business' ? `🏢 DOANH NGHIỆP MỚI THÀNH LẬP\n${row.title}\n📍 ${row.place || ''}${row.info?.industry ? '\nNgành: ' + row.info.industry.name : ''}\n${row.info?.maps?.phone ? '\n📞 ' + row.info.maps.phone + ' (Maps ghi tên: ' + row.info.maps.name + ')' : ''}\nLiên hệ xong, cập nhật tình trạng ở dashboard → Doanh nghiệp mới.\nTìm trên Maps: https://www.google.com/maps/search/${encodeURIComponent(row.title + ' ' + (row.place || provinceName(row.province)))}`
        : `📡 RADAR NHÀ MỚI – khu bạn phụ trách\n${row.title}${newsPlace(row.title) ? '\n📍 ' + newsPlace(row.title) : ''}${row.lat ? `\nBản đồ: https://www.google.com/maps?q=${row.lat},${row.lng}` : ''}${row.url ? '\nNguồn: ' + row.url : ''}\n\nQuét đối tác quanh khu này (gõ từng lệnh):\n` + RADAR_PARTNER_KEYWORDS.map(k => `/quet ${k}, ${row.place || 'gần ' + row.lat + ',' + row.lng}`).join('\n')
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
    let iq = admin.from('growth_items').select('id,title,place,ward,province').eq('kind', 'business').in('id', ids);
    if (caller.role !== 'manager') iq = iq.eq('owner_id', caller.id);   // nhân sự chỉ tra KH của mình
    const items = checked(await iq);
    if (!items.length) return fail(400, 'Không có doanh nghiệp nào cần tra.');
    checked(await admin.from('zm_commands').insert({ profile_id: caller.id, type: 'lookup', args: { items: items.map(lookupArg) } }));
    return res.status(200).json({ queued: items.length });
  }
  if (b.op === 'assign-many') {             // chỉ TP giao hàng loạt DN cho 1 nhân sự (1 tin Telegram gộp)
    if (caller.role !== 'manager') return fail(403, 'Chỉ Trưởng phòng được giao doanh nghiệp mới cho nhân sự.');
    const ids = [...new Set((b.ids || []).map(Number).filter(Boolean))].slice(0, 200), owner = String(b.owner || '');
    if (!ids.length || !owner) return fail(400, 'Chọn doanh nghiệp và người nhận.');
    const all = checked(await admin.from('growth_items').select('id,title,place,province,status,info').eq('kind', 'business').in('id', ids));
    const gate = await assignCheck(admin, owner, all);     // FTQ AI soát trước khi giao
    if (gate.error) return fail(503, gate.error);
    if (gate.held && !gate.ok.length) return fail(409, '🛡 FTQ AI: các doanh nghiệp này đều có số nằm trong danh sách chặn, không giao.');
    const rows = gate.ok;
    for (const r of rows) checked(await admin.from('growth_items').update({ owner_id: owner, status: r.status === 'new' ? 'assigned' : r.status, updated_at: new Date().toISOString() }).eq('id', r.id));
    if (owner !== caller.id) {
      const lines = rows.slice(0, 15).map((r, i) => `${i + 1}. ${r.title}${r.info?.maps?.phone ? ' · 📞 ' + r.info.maps.phone + ' (Maps: ' + r.info.maps.name + ')' : ''}\n   📍 ${r.place || provinceName(r.province)}`);
      await notifyProfile(admin, owner, `🏢 DOANH NGHIỆP MỚI ĐƯỢC GIAO: ${rows.length}\n${lines.join('\n')}${rows.length > 15 ? '\n…' : ''}\n\nXem đủ và cập nhật tình trạng sau khi gọi: dashboard → Doanh nghiệp mới.`).catch(() => false);
    }
    return res.status(200).json({ assigned: rows.length, held: gate.held });
  }
  if (b.op === 'channel') {                  // TP bật/tắt một kênh tự động
    if (caller.role !== 'manager') return fail(403, 'Chỉ Trưởng phòng bật/tắt kênh.');
    const ch = CHANNELS.find(c => c.key === b.key); if (!ch) return fail(400, 'Kênh không hợp lệ.');
    const off = new Set(await channelsOff(admin)); b.on ? off.delete(ch.key) : off.add(ch.key);
    await setSetting(admin, 'growth_channels', { off: [...off], by: caller.id });
    return res.status(200).json({ off: [...off] });
  }
  if (b.op === 'run-now') {                  // TP chạy ngay ca quét (không cần đợi lịch)
    if (caller.role !== 'manager') return fail(403, 'Chỉ Trưởng phòng.');
    return res.status(200).json(await growthTick(admin, { force: String(b.slot || '') }));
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
    if ((await channelsOff(admin)).includes('partners')) return fail(404, 'Link đang tạm ngưng, vui lòng liên hệ nhân viên FPT.');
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
    const warn = await leadCheck(admin, p.owner_id, phone).catch(e => { console.error('gate lead:', e.message); return ''; });
    await notifyProfile(admin, p.owner_id, `🎯 KHÁCH MỚI TỪ ${PARTNER_KIND[p.kind].toUpperCase()}\n${name || 'Khách'} · ${phone}${address ? '\n📍 ' + address : ''}\n💬 ${need || 'Cần tư vấn'}\nNguồn: ${p.name}${p.ref ? ' (HĐ ' + p.ref + ')' : ''}\n\nGọi/nhắn khách trong ${REPLY_RULES.remind1} phút. Xử lý xong gõ: /xong ${phone}${warn}`).catch(() => false);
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
  const items = checked(await admin.from('growth_items').select('id,title,place,ward,province,info').eq('kind', 'business').in('id', list.map(r => Number(r.id)).filter(Boolean)));
  let found = 0;
  for (const it of items) {
    const r = list.find(x => Number(x.id) === it.id) || {};
    const p = r.place ? { name: str(r.place.name, 200), address: str(r.place.address, 300), phone: str(r.place.phone, 30), category: str(r.place.category, 120), status: str(r.place.status, 60), url: str(r.place.url, 600) } : null;
    const m = mapsMatch(it, p);
    const maps = m.level === 'none' ? { found: false, at: new Date().toISOString(), seen: p?.name || str(r.seen, 200) || null, by: pid }
      : { found: true, level: m.level, score: m.score, ...p, at: new Date().toISOString(), by: pid };
    if (maps.found) found++;
    checked(await admin.from('growth_items').update({ info: { ...(it.info || {}), maps }, updated_at: new Date().toISOString() }).eq('id', it.id));
  }
  return { ok: true, saved: items.length, found };
}
export { MATCH_LABEL };
