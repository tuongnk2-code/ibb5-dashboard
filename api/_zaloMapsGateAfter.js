// 🛡 BOT KIỂM DUYỆT – CHỐT 4: soát trong và sau khi gửi (anh Tường chốt 23/12/2026). Chạy 5 phút/lần (pg_cron zm-gate).
// 1) Đồng bộ: chiến dịch đã cho gửi phải về dashboard, số liệu gửi không đứng lâu.
// 2) Khớp danh sách: số khách trên dashboard khớp sổ liên hệ và số đã gửi; chiến dịch đang chạy không dính số vừa vào danh sách chặn.
// 3) Phản hồi: đồng hồ 5/10/15 phút nhắc đủ mốc, sót thì nhắc bù (chỉ gọi lại đúng hàm nhắc sẵn có, không đổi quy tắc).
// Lệch → tự xử lý tối đa 2 lần → vẫn lệch thì báo nhân sự + Trưởng phòng MỘT tin. Đạt thì im lặng. KHÔNG BAO GIỜ gửi lại tin Zalo:
// bot chỉ gửi máy lệnh 'resync' (đọc lại danh sách + đẩy số liệu), không dùng 'confirm'. Máy mất kết nối đã có zm_sync_tick báo, không báo trùng.
import { REPLY_RULES } from '../js/zaloMapsRules.js';
import { loadBlocklist } from './_zaloMapsGate.js';
import { MAX_REDO, verLt } from './_zaloMapsGateScan.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
export const RESYNC_VER = '3.9.5', KIND = { sync: 1, list: 2, reply: 3 };
const MIN = 60e3, WAIT = 9 * MIN, GRACE = 2;             // mỗi lần tự xử lý chờ 2 nhịp rồi mới xét lại
const ageMin = (t, now) => (now - Date.parse(t)) / MIN;
const TOOL = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };

// Một chiến dịch có gì lệch? null = đạt
export function judgeCampaign(c, now = Date.now()) {
  const age = ageMin(c.started_at, now), idle = ageMin(c.updated_at, now), cc = c.tool === 'chot_care';
  if (c.auto) return c.missing || c.phones_count !== c.contacts ? { kind: 'list', fix: true, n: c.missing, reason: c.missing ? `thiếu ${c.missing} khách trong danh sách trên dashboard` : `số khách ghi ${c.phones_count}, thực có ${c.contacts}` } : null;
  if (age < 10) return null;
  if (cc && c.cc_status === 1 && idle > 45) return { kind: 'sync', n: 0, reason: `số liệu gửi đứng ${Math.round(idle)} phút chưa cập nhật` };
  if (cc && c.sent_success == null && age > 45) return { kind: 'sync', n: 0, reason: 'chưa đọc được số đã gửi trên Chốt Care' };
  const short = Math.max(c.missing, c.phones_count - c.contacts);
  if (short > 0) return { kind: 'list', n: short, reason: `thiếu ${short} khách trong danh sách trên dashboard` };
  if (cc && c.sent_success > c.contacts) return { kind: 'list', n: c.sent_success - c.contacts, reason: `Chốt Care báo đã gửi ${c.sent_success} số, danh sách trên dashboard chỉ có ${c.contacts}` };
  return null;
}
export const levelDue = mins => (mins >= REPLY_RULES.escalate + GRACE ? 3 : mins >= REPLY_RULES.remind2 + GRACE ? 2 : mins >= REPLY_RULES.remind1 + GRACE ? 1 : 0);

const write = async (admin, r) => { try { checked(await admin.from('zm_gate_checks').insert({ stage: 'after', tool: 'chot_care', source: 'maps', total: 0, blocked: 0, others: 0, over: 0, passed: 0, block_total: 0, ...r, reason: String(r.reason || '').slice(0, 300) })); } catch (e) { console.error('gate after log:', e.code || e.message); } };
const whoIs = async (admin, pid) => { try { const p = checked(await admin.from('profiles').select('full_name,acc').eq('id', pid).maybeSingle()); return p?.acc || p?.full_name || ''; } catch { return ''; } };
async function tellBoth(admin, pid, text, deps) {
  await Promise.resolve(deps.notifyProfile(admin, pid, `🛡 Bot Kiểm duyệt\n${text}`)).catch(() => false);
  await deps.notifyManagers(admin, pid, `🛡 Bot Kiểm duyệt: ${await whoIs(admin, pid)}\n${text}`);
}

export async function afterTick(admin, deps, { now = Date.now(), blocklist = loadBlocklist } = {}) {
  const out = { checked: 0, redo: 0, told: 0 }, isoAgo = m => new Date(now - m * MIN).toISOString();
  let block = [];
  try { block = [...(await blocklist(admin)).phones]; } catch (e) { console.error('gate after blocklist:', e.message); }   // chốt trước khi gửi đã báo lỗi trang tính
  const [camps, hist, sends, devices] = await Promise.all([
    admin.rpc('zm_gate_facts', { p_block: block }).then(checked),
    admin.from('zm_gate_checks').select('job_id,profile_id,stage,result,blocked,created_at').in('stage', ['after', 'manual']).gte('created_at', isoAgo(4 * 1440)).order('id', { ascending: false }).limit(1000).then(checked),
    admin.from('zm_gate_checks').select('id,profile_id,tool,source,passed,created_at').eq('stage', 'send').eq('result', 'pass').gte('created_at', isoAgo(180)).lte('created_at', isoAgo(15)).order('id', { ascending: false }).limit(200).then(checked),
    admin.from('zm_devices').select('profile_id,name,version,last_seen').is('revoked_at', null).order('last_seen', { ascending: false }).limit(300).then(checked),
  ]);
  const past = new Map();
  for (const h of hist) if (h.stage === 'after') past.set(h.job_id, [...(past.get(h.job_id) || []), h]);
  const since = key => { const l = past.get(key) || [], i = l.findIndex(h => h.result === 'pass'); return i < 0 ? l : l.slice(0, i); };   // từ lần đạt gần nhất
  const gmOf = pid => devices.find(d => d.profile_id === pid && !String(d.name || '').startsWith('Theo dõi Top Zalo'));
  const pass = async (key, base) => { if ((past.get(key) || [])[0]?.result !== 'pass') await write(admin, { ...base, job_id: key, result: 'pass', over: since(key).filter(h => h.result === 'redo').length }); };

  async function handle(key, base, reason, what, redo, remote) {
    const h = since(key), n = h.filter(x => x.result === 'redo').length, row = { ...base, job_id: key, reason };
    if (h.some(x => x.result === 'return')) return;
    const lastRedo = h.find(x => x.result === 'redo');
    if (lastRedo && now - Date.parse(lastRedo.created_at) < WAIT) return;
    if (n < MAX_REDO) {
      if (remote) {
        const d = gmOf(base.profile_id);
        if (!d || !(ageMin(d.last_seen, now) < 5)) return;                       // máy tắt: zm_sync_tick báo; bật lại là bot làm tiếp
        if (verLt(d.version, RESYNC_VER)) {
          if (h.some(x => x.result === 'alert')) return;
          await write(admin, { ...row, result: 'alert' });
          await Promise.resolve(deps.notifyProfile(admin, base.profile_id, `🛡 Bot Kiểm duyệt: ${what} – ${reason}.\nCập nhật GM Scanner lên bản ${RESYNC_VER} để bot tự đồng bộ lại.`)).catch(() => false);
          return;
        }
      }
      await redo();
      await write(admin, { ...row, result: 'redo', over: n + 1 }); out.redo++;
      return;
    }
    await write(admin, { ...row, result: 'return', over: n }); out.told++;
    await deps.logEvent(admin, base.profile_id, 'gate', `Bot Kiểm duyệt: ${what} – ${reason}`);
    await tellBoth(admin, base.profile_id, `${what}: ${reason}.\nBot đã tự xử lý ${n} lần chưa được. Không có tin nào bị gửi lại.`, deps);
  }
  const resync = (pid, args) => async () => { checked(await admin.from('zm_commands').insert({ profile_id: pid, type: 'resync', args })); };

  // Lệnh gửi đã được bot cho qua mà chiến dịch chưa về dashboard
  for (const s of sends) {
    const hit = camps.some(c => c.owner_id === s.profile_id && c.tool === s.tool && Math.abs(Date.parse(c.started_at) - Date.parse(s.created_at)) < 15 * MIN);
    const key = 'send-' + s.id, base = { profile_id: s.profile_id, tool: s.tool, source: s.source, total: s.passed, others: KIND.sync };
    if (!hit) await handle(key, { ...base, blocked: s.passed }, `đã cho gửi ${s.passed} số nhưng chưa thấy chiến dịch trên dashboard`, TOOL[s.tool], resync(s.profile_id, {}), true);
    else if (since(key).length) await pass(key, { ...base, passed: s.passed });
  }
  for (const c of camps) {
    out.checked++;
    const base = { profile_id: c.owner_id, tool: c.tool, source: c.source || 'maps', total: c.contacts }, what = `Chiến dịch "${String(c.name || c.id).slice(0, 80)}" (${TOOL[c.tool]})`;
    const v = judgeCampaign(c, now);
    if (v) await handle(c.id, { ...base, others: KIND[v.kind], blocked: v.n, passed: Math.max(0, c.contacts - v.n) }, v.reason, what,
      v.fix ? async () => { checked(await admin.rpc('zm_gate_fix', { p_campaign: c.id })); } : resync(c.owner_id, { campaignId: c.id }), !v.fix);
    else if (ageMin(c.started_at, now) >= 10) {
      await pass(c.id, { ...base, passed: c.contacts });
      if (c.tool === 'chot_care' && c.cc_status === 2) await pass(c.id + ':xong', { ...base, passed: c.sent_success || 0 });   // gửi xong, số liệu khớp
    }
    // Số mới bị đưa vào danh sách chặn khi chiến dịch còn đang chạy: bot không tự dừng Chốt Care được → báo ngay, một lần cho mỗi lần tăng
    if (c.hits && c.cc_status === 1) {
      const key = c.id + ':chan', told = Math.max(0, ...hist.filter(h => h.job_id === key || (h.stage === 'manual' && h.job_id === c.id)).map(h => h.blocked));
      if (c.hits > told) {
        await write(admin, { ...base, job_id: key, result: 'return', others: KIND.list, blocked: c.hits, passed: c.contacts - c.hits, block_total: block.length, reason: `có ${c.hits} số trong danh sách chặn khi đang chạy` }); out.told++;
        await tellBoth(admin, c.owner_id, `⛔ ${what} đang chạy có ${c.hits} số nằm trong danh sách chặn.\nMở Chốt Care bỏ các số này khỏi kịch bản.`, deps);
      }
    }
  }
  await replyCheck(admin, { now, pass, handle, isoAgo });
  // Máy theo dõi Top Zalo từng lỗi đồng bộ, nay hết lỗi
  for (const [key, l] of past) if (key.startsWith('tzsync-') && l[0].result !== 'pass' && now - Date.parse(l[0].created_at) > 11 * MIN) await write(admin, { profile_id: l[0].profile_id, tool: 'top_zalo', others: KIND.sync, job_id: key, result: 'pass' });
  return out;
}

// Đồng hồ 5/10/15 phút: mốc nào quá 2 phút chưa nhắc là sót → gọi lại hàm nhắc
async function replyCheck(admin, { now, pass, handle, isoAgo }) {
  const stuck = async () => {
    const rows = checked(await admin.from('outreach_contacts').select('campaign_id,sla_level,sla_start').lt('sla_level', 3).lte('sla_start', isoAgo(REPLY_RULES.remind1 + GRACE)).limit(1000)).filter(r => r.sla_level < levelDue(ageMin(r.sla_start, now)));
    if (!rows.length) return new Map();
    const owner = new Map(checked(await admin.from('outreach_campaigns').select('id,owner_id').in('id', [...new Set(rows.map(r => r.campaign_id))])).map(c => [c.id, c.owner_id])), m = new Map();
    for (const r of rows) { const o = owner.get(r.campaign_id); if (o) m.set(o, (m.get(o) || 0) + 1); }
    return m;
  };
  const before = await stuck();
  if (!before.size) return;
  checked(await admin.rpc('zm_sla_tick'));
  const after = await stuck();
  for (const [pid, n] of before) {
    const base = { profile_id: pid, others: KIND.reply, total: n };
    if (after.get(pid)) await handle('sla-' + pid, { ...base, blocked: after.get(pid) }, `${after.get(pid)} khách trả lời chưa được nhắc đúng mốc ${REPLY_RULES.remind1}/${REPLY_RULES.remind2}/${REPLY_RULES.escalate} phút`, 'Nhắc phản hồi', async () => {}, false);
    else await write(admin, { ...base, job_id: 'sla-' + pid, result: 'pass', passed: n, over: 1, reason: `đã nhắc bù ${n} khách trễ mốc` });
  }
}

// Máy theo dõi Top Zalo gửi dữ liệu mà máy chủ ghi không được: máy tự gửi lại mỗi nhịp; quá 10 phút vẫn lỗi thì báo Trưởng phòng một tin
export async function tzFail(admin, pid, deps, now = Date.now()) {
  try {
    const key = 'tzsync-' + pid, l = checked(await admin.from('zm_gate_checks').select('result,created_at').eq('stage', 'after').eq('job_id', key).gte('created_at', new Date(now - 1440 * MIN).toISOString()).order('id', { ascending: false }).limit(300));
    if (l[0] && now - Date.parse(l[0].created_at) < 5 * MIN) return;
    const i = l.findIndex(h => h.result === 'pass'), h = i < 0 ? l : l.slice(0, i), n = h.filter(x => x.result === 'redo').length;
    const base = { profile_id: pid, tool: 'top_zalo', others: KIND.sync, job_id: key, reason: 'máy theo dõi Top Zalo gửi dữ liệu nhưng dashboard chưa ghi được' };
    if (n < MAX_REDO) return void await write(admin, { ...base, result: 'redo', over: n + 1 });
    await write(admin, { ...base, result: 'return', over: n });
    if (!h.some(x => x.result === 'return')) await deps.notifyManagers(admin, null, `🛡 Bot Kiểm duyệt: dữ liệu Top Zalo của ${await whoIs(admin, pid)} chưa ghi được lên dashboard hơn 10 phút.\nKhách trả lời có thể chưa được nhắc 5/10/15 phút. Đây là lỗi hệ thống, nhân sự không cần làm gì.`);
  } catch (e) { console.error('tz fail log:', e.code || e.message); }
}
