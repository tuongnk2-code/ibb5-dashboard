import test from 'node:test';
import assert from 'node:assert/strict';
import { afterTick, judgeCampaign, levelDue, tzFail } from '../api/_zaloMapsGateAfter.js';
import { topZaloSync } from '../api/_zaloMapsTopZalo.js';
import { gateView, gateLinks } from '../js/zaloMapsOffice3d.js';

const NOW = Date.parse('2026-12-23T04:00:00Z'), at = m => new Date(NOW - m * 60e3).toISOString();
function db(t, rpc = {}) {
  const calls = [];
  const from = n => { const T = (t[n] ||= []), f = []; let lim = 1e4, one = false, ord = null, patch = null;
    const add = g => (f.push(g), q);
    const q = { select: () => q, eq: (k, v) => add(r => r[k] === v), is: (k, v) => add(r => (r[k] ?? null) === v), in: (k, v) => add(r => v.includes(r[k])), lt: (k, v) => add(r => r[k] < v), gte: (k, v) => add(r => r[k] >= v), lte: (k, v) => add(r => r[k] <= v),
      order: (k, o) => (ord = [k, o?.ascending === false ? -1 : 1], q), limit: x => (lim = x, q), maybeSingle: () => (one = true, q), update: p => (patch = p, q),
      insert: v => { const rows = (Array.isArray(v) ? v : [v]).map(x => ({ id: T.length + 1, created_at: new Date(clock.now).toISOString(), ...x })); T.push(...rows); const r = { data: rows, error: null }; return { select: () => Promise.resolve(r), then: ok => ok(r) }; },
      then: ok => { let r = T.filter(x => f.every(g => g(x))); if (patch) r.forEach(x => Object.assign(x, patch)); if (ord) r = [...r].sort((a, b) => (a[ord[0]] > b[ord[0]] ? 1 : a[ord[0]] < b[ord[0]] ? -1 : 0) * ord[1]); return ok({ data: one ? r[0] || null : r.slice(0, lim), error: null }); } }; return q; };
  return { t, calls, from, rpc: async (n, a) => { calls.push([n, a]); return { data: rpc[n] ? await rpc[n](a) : null, error: null }; } };
}
const clock = { now: NOW };
const deps = () => { const boss = [], me = []; return { boss, me, logEvent: async () => {}, notifyManagers: async (_a, _x, m) => { boss.push(m); }, notifyProfile: async (_a, _p, m) => { me.push(m); return true; } }; };
const camp = o => ({ id: 'cc-1', owner_id: 'p', tool: 'chot_care', source: 'maps', name: 'A', auto: false, phones_count: 100, sent_success: 20, sent_failed: 1, cc_status: 1, started_at: at(60), updated_at: at(5), contacts: 100, missing: 0, hits: 0, ...o });
const setup = (c, o = {}) => db({ zm_gate_checks: [], zm_commands: [], zm_devices: [{ profile_id: 'p', name: 'GM', version: o.v || '3.9.5', last_seen: at(o.off ? 60 : 0), revoked_at: null }], profiles: [{ id: 'p', acc: 'DNG.X' }], outreach_contacts: [], outreach_campaigns: [], ...o.t }, { zm_gate_facts: () => c, ...o.rpc });
const run = async (a, d, m = 0) => { clock.now = NOW + m * 60e3; a.t.zm_devices.forEach(x => { if (x.last_seen >= at(1)) x.last_seen = new Date(clock.now).toISOString(); }); return afterTick(a, d, { now: clock.now, blocklist: async () => ({ phones: new Set(['0900000001']) }) }); };
const results = a => a.t.zm_gate_checks.filter(r => r.stage === 'after').map(r => r.result);

test('Xét lệch từng chiến dịch', () => {
  assert.equal(judgeCampaign(camp(), NOW), null);
  assert.equal(judgeCampaign(camp({ updated_at: at(50) }), NOW).kind, 'sync');
  assert.equal(judgeCampaign(camp({ contacts: 90 }), NOW).n, 10);
  assert.match(judgeCampaign(camp({ sent_success: 130 }), NOW).reason, /130.*100/);
  assert.equal(judgeCampaign(camp({ sent_success: 95, sent_failed: 10 }), NOW), null);   // gửi lỗi rồi gửi lại: không phải lệch
  assert.equal(judgeCampaign(camp({ started_at: at(5), contacts: 0 }), NOW), null);          // vừa tạo: chờ
  assert.equal(judgeCampaign(camp({ auto: true, contacts: 20 }), NOW).fix, true);
  assert.deepEqual([6, 7, 11, 12, 16, 17].map(levelDue), [0, 1, 1, 2, 2, 3]);
});

test('Đạt: im lặng, chỉ ghi một lần', async () => {
  const a = setup([camp({ cc_status: 2 })]), d = deps();
  await run(a, d); await run(a, d, 5);
  assert.deepEqual(results(a), ['pass', 'pass']); assert.deepEqual(a.t.zm_gate_checks.map(r => r.job_id), ['cc-1', 'cc-1:xong']);
  assert.equal(d.boss.length + d.me.length + a.t.zm_commands.length, 0);
});

test('Lệch: tự đồng bộ lại đúng 2 lần rồi báo một tin; không bao giờ gửi lại tin', async () => {
  const c = [camp({ contacts: 90 })], a = setup(c), d = deps();
  for (const m of [0, 5, 10, 15, 20, 25, 30, 60]) await run(a, d, m);
  assert.deepEqual(results(a), ['redo', 'redo', 'return']);
  assert.ok(a.t.zm_commands.length === 2 && a.t.zm_commands.every(x => x.type === 'resync' && x.args.campaignId === 'cc-1'));
  assert.equal(d.boss.length, 1); assert.equal(d.me.length, 1); assert.match(d.boss[0], /DNG\.X[\s\S]*thiếu 10 khách/);
  c[0] = camp(); c[0].updated_at = new Date(NOW + 60 * 60e3).toISOString(); await run(a, d, 65); assert.equal(results(a).at(-1), 'pass'); assert.equal(d.boss.length, 1);
});

test('Máy tắt: không báo trùng; máy bản cũ: chỉ nhắc nhân sự một lần', async () => {
  let a = setup([camp({ contacts: 90 })], { off: true }), d = deps(); await run(a, d); assert.deepEqual([results(a).length, d.boss.length, d.me.length], [0, 0, 0]);
  a = setup([camp({ contacts: 90 })], { v: '3.9.4' }); d = deps(); await run(a, d); await run(a, d, 5);
  assert.deepEqual(results(a), ['alert']); assert.equal(d.me.length, 1); assert.equal(d.boss.length, 0); assert.equal(a.t.zm_commands.length, 0);
});

test('Chiến dịch Top Zalo tự đồng bộ: máy chủ tự bổ sung, không cần máy', async () => {
  const c = [camp({ id: 'tz-1', tool: 'top_zalo', auto: true, contacts: 20, missing: 5 })], a = setup(c, { off: true, rpc: { zm_gate_fix: () => { c[0] = { ...c[0], contacts: 25, phones_count: 25, missing: 0 }; return 5; } } }), d = deps();
  await run(a, d); await run(a, d, 5);
  assert.deepEqual(results(a), ['redo', 'pass']); assert.equal(d.boss.length, 0);
});

test('Đã cho gửi mà chiến dịch chưa về; có chiến dịch thì thôi', async () => {
  const send = { id: 7, profile_id: 'p', tool: 'chot_care', source: 'maps', stage: 'send', result: 'pass', passed: 80, created_at: at(30) };
  let a = setup([], { t: { zm_gate_checks: [{ ...send }] } }); await run(a, deps()); assert.deepEqual(a.t.zm_commands.map(c => c.type), ['resync']);
  a = setup([camp({ started_at: at(29) })], { t: { zm_gate_checks: [{ ...send }] } }); await run(a, deps()); assert.equal(a.t.zm_commands.length, 0);
});

test('Số vừa vào danh sách chặn khi đang chạy: báo ngay một lần, đã báo lúc nhận chiến dịch thì không báo lại', async () => {
  let a = setup([camp({ hits: 2 })]), d = deps(); await run(a, d); await run(a, d, 5); assert.equal(d.boss.length, 1); assert.match(d.boss[0], /2 số nằm trong danh sách chặn/);
  a = setup([camp({ hits: 2 })], { t: { zm_gate_checks: [{ id: 1, stage: 'manual', result: 'alert', job_id: 'cc-1', blocked: 2, created_at: at(50) }] } }); d = deps(); await run(a, d); assert.equal(d.boss.length, 0);
});

test('Nhắc 5/10/15 bị sót: nhắc bù; vẫn kẹt thì báo một tin', async () => {
  const mk = tick => { const t = { outreach_contacts: [{ id: 1, campaign_id: 'c', sla_level: 0, sla_start: at(8) }], outreach_campaigns: [{ id: 'c', owner_id: 'p' }] }; return setup([], { t, rpc: { zm_sla_tick: () => tick && (t.outreach_contacts[0].sla_level = 1) } }); };
  let a = mk(true), d = deps(); await run(a, d); assert.match(a.t.zm_gate_checks[0].reason, /nhắc bù 1/); assert.equal(d.boss.length, 0);
  a = mk(false); d = deps(); for (const m of [0, 10, 20, 30]) await run(a, d, m); assert.deepEqual(results(a), ['redo', 'redo', 'return']); assert.equal(d.boss.length, 1);
});

test('Dashboard không ghi được dữ liệu Top Zalo quá 10 phút: báo Trưởng phòng một tin', async () => {
  const a = setup([]), d = deps();
  for (let m = 0; m <= 40; m++) { clock.now = NOW + m * 60e3; await tzFail(a, 'p', d, clock.now); }
  assert.deepEqual(results(a).slice(0, 3), ['redo', 'redo', 'return']); assert.equal(d.boss.length, 1);
  await run(a, d, 60); assert.equal(results(a).at(-1), 'pass');
});

test('Khách Top Zalo không có tên vẫn đồng bộ được (lỗi 22–23/12: cột name không nhận null)', async () => {
  const a = db({ zm_devices: [{ id: 1 }], outreach_campaigns: [], outreach_contacts: [], zm_events: [] }, { zm_reserve: x => x.p_phones.map(phone => ({ phone, allowed: true })) });
  const r = await topZaloSync(a, { id: 1, profile_id: 'p', name: 'Theo dõi Top Zalo' }, { rows: [['0982597656', '3 phút', 'cho hỏi giá']] }, { ...deps(), checked: x => { if (x.error) throw x.error; return x.data; }, REGISTRY_DAYS: 60 });
  assert.equal(r.synced, 1); assert.equal(r.replies, 1); assert.equal(a.t.outreach_contacts[0].name, '');
});

test('3D: công cụ gửi → bot → Dashboard; lệch thì đường đỏ quay lại', () => {
  const r = { stage: 'after', source: 'maps', tool: 'top_zalo', result: 'redo', total: 40, blocked: 3, passed: 37, over: 1, others: 2, reason: '', created_at: new Date().toISOString() };
  assert.deepEqual(gateLinks({ recent: [r] }).map(l => [l.from, l.to, l.late]), [['topzalo', 'gate', false], ['gate', 'topzalo', true]]);
  assert.match(gateView({ recent: [r] }).extra, /Lệch danh sách · đang tự xử lý lần 1\/2/); assert.equal(gateView({ recent: [r] }).steps[1].s, 'bad');
  assert.deepEqual(gateLinks({ recent: [{ ...r, result: 'pass' }] }).map(l => l.to), ['gate', 'reply']);
});
