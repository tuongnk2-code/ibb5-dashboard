import test from 'node:test';
import assert from 'node:assert/strict';
import { insightFacts, ruleActions, cleanInsight, insightKey, providerSchema, workingDaysLeft } from '../js/aiInsightModel.js';
import { reportDay } from '../js/dailyReportModel.js';

const report = {
  start: '2026-12-01', asOf: '2026-12-15', previous: [1, 2], change: 1, channels: [['Zalo', 3]],
  groups: { sold: [1, 2, 3], online: [1, 2, 3], camera: [], vvip: [], pending: [1, 2], aged: [1], overdue: [1], missing: [1], stale: [] },
  staff: [
    { acc: 'DNG.A', team: 1, sold: 2, online: 2, pending: 1, aged: 1, overdue: 1, missing: 0, stale: 0, target: 10, monthlyOnline: 4 },
    { acc: 'DNG.B', team: 1, sold: 1, online: 1, pending: 1, aged: 0, overdue: 0, missing: 1, stale: 0, target: null, monthlyOnline: 1 },
  ],
};

test('working days skip only Sundays', () => {
  // 16–31/12/2026: 16 days, Sundays 20 and 27 → 14.
  assert.equal(workingDaysLeft('2026-12-15'), 14);
  assert.equal(workingDaysLeft('2026-12-31'), 0);
});

test('facts and rule actions are concrete and role-scoped', () => {
  const staff = insightFacts(report, { role: 'staff', scope: { period: 'month' } });
  assert.equal(staff.people[0].gap, 6);
  assert.equal(staff.people[0].needPerDay, 1);
  const actions = ruleActions(staff);
  assert.ok(actions.some(a => a.owner === 'DNG.A' && /quá ngày hẹn/.test(a.action)));
  assert.ok(actions.some(a => a.owner === 'DNG.B' && /ngày hẹn/.test(a.action)));
  assert.ok(!actions.some(a => a.owner === 'Trưởng phòng'));
  const manager = ruleActions(insightFacts(report, { role: 'manager', scope: {} }));
  assert.ok(manager.some(a => a.owner === 'Trưởng phòng' && /DNG.A/.test(a.action)));
});

test('AI output is cleaned: unknown owners dropped, staff cannot get manager actions', () => {
  const facts = insightFacts(report, { role: 'staff', scope: {} });
  const out = cleanInsight({ overview: ' Ổn ', strengths: ['a'], risks: [], actions: [
    { owner: 'DNG.A', action: 'Gọi khách', metric: '1→0', due: 'Hôm nay' },
    { owner: 'DNG.Z', action: 'Bịa', metric: '', due: '' },
    { owner: 'Trưởng phòng', action: 'X', metric: '', due: '' },
  ] }, facts);
  assert.equal(out.overview, 'Ổn');
  assert.deepEqual(out.actions.map(a => a.owner), ['DNG.A']);
  assert.throws(() => cleanInsight({ overview: '' }, facts));
  assert.doesNotMatch(JSON.stringify(providerSchema), /maxLength|maxItems/);
  assert.notEqual(insightKey(facts), insightKey({ ...facts, totals: { ...facts.totals, online: 9 } }));
});

test('insight API: one AI call, grounded in authorized data, cached, quota-bounded', async () => {
  const oldFetch = globalThis.fetch, oldKey = process.env.OPENAI_API_KEY;
  process.env.SUPABASE_URL = 'https://supabase.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only'; process.env.OPENAI_API_KEY = 'test-openai-secret';
  const today = reportDay(), net = (id, staff) => ({ id, type: 'Internet', status: 'Bình thường', staff, created: today.slice(0, 7) + '-01', date: today, customer: 'PRIVATE CUSTOMER', phone: '0900000000' });
  let caller = { id: 'mgr1', role: 'manager', acc: 'DNG.ManLM3' }, calls = [], online = 1;
  const state = () => [{ key: 'snapshot', revision: 1, data: { data: [net('OWN', 'DNG.ManLM3'), net('FOREIGN', 'DNG.Vypv'), ...Array.from({ length: online - 1 }, (_, k) => net('EXTRA' + k, 'DNG.ManLM3'))] } }];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input), json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname === '/auth/v1/user') return json({ id: caller.id });
    if (url.pathname === '/rest/v1/profiles') return json(caller);
    if (url.pathname === '/rest/v1/dashboard_shared_state') return json(state());
    if (url.hostname === 'api.openai.com') {
      calls.push(JSON.parse(init.body));
      return json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ overview: 'Tốt', strengths: [], risks: [], actions: [{ owner: 'DNG.ManLM3', action: 'Gọi lại', metric: '1→0', due: 'Hôm nay' }, { owner: 'DNG.Vypv', action: 'X', metric: '', due: '' }] }) }] }] });
    }
    if (url.pathname.startsWith('/rest/v1/')) return json([]);
    throw Error('Unexpected URL ' + url);
  };
  try {
    const { default: handler, INSIGHT_DAILY_LIMIT } = await import('../api/assistant.js');
    const invoke = async body => { const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(v) { this.body = v; return this; } }; await handler({ method: 'POST', body, headers: { authorization: 'Bearer test' } }, res); return res; };
    const scope = { period: 'month', anchor: today, team: '', staff: '' };
    const first = await invoke({ mode: 'insight', scope });
    assert.equal(first.code, 200, JSON.stringify(first.body));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].text.format.name, 'insight');
    assert.equal(calls[0].store, false);
    assert.doesNotMatch(JSON.stringify(calls), /PRIVATE CUSTOMER|0900000000/);
    assert.deepEqual(first.body.insight.actions.map(a => a.owner), ['DNG.ManLM3', 'DNG.Vypv']);
    const p360 = JSON.parse(calls[0].input).people360; assert.ok(p360.people.find(p => p.acc === 'DNG.ManLM3').contracts); assert.ok(p360.sources.read.length >= 1);
    const again = await invoke({ mode: 'insight', scope });
    assert.equal(again.body.cached, true); assert.equal(calls.length, 1);
    for (let i = 1; i < INSIGHT_DAILY_LIMIT; i++) { online = i + 1; assert.equal((await invoke({ mode: 'insight', scope })).code, 200); }
    assert.equal(calls.length, INSIGHT_DAILY_LIMIT);
    online = 99; const over = await invoke({ mode: 'insight', scope });
    assert.equal(over.code, 429); assert.equal(calls.length, INSIGHT_DAILY_LIMIT);
    assert.doesNotMatch(JSON.stringify(over.body), /test-openai-secret/);
    caller = { id: 'staff9', role: 'staff', acc: 'DNG.ManLM3' };
    assert.equal((await invoke({ mode: 'insight', scope })).code, 403);
    caller = { id: 'ctv', role: 'ctv', acc: 'DNG.Ctv' };
    assert.ok([400, 403].includes((await invoke({ mode: 'insight', scope })).code));
  } finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});

test('morning brief AI: one-way for every role, grounded in the brief, bounded per day; chat stays manager-only', async () => {
  const { cleanBriefInput, cleanBriefAI } = await import('../js/aiInsightModel.js');
  assert.throws(() => cleanBriefInput({ sections: [] }));
  assert.throws(() => cleanBriefAI({ headline: 'x', focus: [] }));
  assert.equal(cleanBriefAI({ headline: 'x', focus: [1, 2, 3, 4].map(n => ({ action: 'Làm ' + n, why: '' })), message: '' }).focus.length, 3);
  const oldFetch = globalThis.fetch, oldKey = process.env.OPENAI_API_KEY;
  process.env.SUPABASE_URL = 'https://supabase.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only'; process.env.OPENAI_API_KEY = 'test-openai-secret';
  let caller = { id: 'brief-staff', role: 'staff', acc: 'DNG.ManLM3' }; const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input), json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname === '/auth/v1/user') return json({ id: caller.id });
    if (url.pathname === '/rest/v1/profiles') return json(caller);
    if (url.pathname === '/rest/v1/dashboard_shared_state') return json([]);
    if (url.hostname === 'api.openai.com') { calls.push(JSON.parse(init.body)); return json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ headline: 'Đang chậm nhịp.', focus: [{ action: 'Chốt lịch 2 HĐ quá hẹn', why: 'Quá hẹn 2' }], message: 'Cố lên!' }) }] }] }); }
    if (url.pathname.startsWith('/rest/v1/')) return json([]);
    throw Error('Unexpected URL ' + url);
  };
  try {
    const { default: handler } = await import('../api/assistant.js');
    const invoke = async body => { const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(v) { this.body = v; return this; } }; await handler({ method: 'POST', body, headers: { authorization: 'Bearer test' } }, res); return res; };
    const brief = { title: 'Bản tin sáng', sections: [{ title: 'Kết quả', lines: ['Online tháng: 3/10'] }] };
    const ok = await invoke({ mode: 'brief', brief });
    assert.equal(ok.code, 200, JSON.stringify(ok.body)); assert.equal(ok.body.ai.focus.length, 1);
    assert.equal(calls.length, 1); assert.equal(calls[0].text.format.name, 'morning_brief'); assert.match(calls[0].instructions, /Nhân viên/);
    assert.equal((await invoke({ mode: 'brief', brief: { sections: 'x' } })).code, 400);
    await invoke({ mode: 'brief', brief }); await invoke({ mode: 'brief', brief });
    assert.equal((await invoke({ mode: 'brief', brief })).code, 429);
    assert.equal((await invoke({ message: 'Tóm tắt', scope: { period: 'month', anchor: reportDay(), team: '', staff: '' } })).code, 403);
    caller = { id: 'brief-lead', role: 'lead', acc: 'DNG.ManLM3' };
    assert.equal((await invoke({ mode: 'brief', brief })).code, 200);
    assert.match(calls.at(-1).instructions, /Trưởng bầy/);
  } finally { globalThis.fetch = oldFetch; if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey; }
});
