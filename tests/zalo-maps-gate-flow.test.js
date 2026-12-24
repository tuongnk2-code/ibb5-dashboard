import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupCheck, assignCheck, radarCheck, leadCheck, lookupOdd } from '../api/_zaloMapsGateFlow.js';
import { gateView, gateLinks, flowState } from '../js/zaloMapsOffice3d.js';

function db(t) {
  return { t, from(name) {
    const T = (t[name] ||= []), f = []; let op = 'select', p;
    const q = { select: () => q, eq: (k, v) => { f.push(r => r[k] === v); return q; }, in: (k, v) => { f.push(r => v.includes(r[k])); return q; }, insert: v => { op = 'insert'; p = v; return q; }, update: v => { op = 'update'; p = v; return q; },
      then: ok => { if (op === 'insert') { T.push(structuredClone(p)); return ok({ data: null }); } const rows = T.filter(r => f.every(x => x(r))); if (op === 'update') rows.forEach(r => Object.assign(r, structuredClone(p))); return ok({ data: structuredClone(rows) }); } };
    return q;
  } };
}
const block = (...s) => ({ blocklist: async () => ({ phones: new Set(s) }) }), dead = { blocklist: async () => { throw Error('Không đọc được trang tính số chặn'); } };
const at = new Date().toISOString(), start = new Date(Date.now() - 60e3).toISOString();
const biz = (id, maps) => ({ id, info: maps ? { founded: 'x', maps: { at, ...maps } } : {} }), cmd = (ids, x = {}) => ({ claimed_at: start, args: { items: ids.map(id => ({ id })), ...x } });
const last = a => a.t.zm_gate_checks.at(-1);

test('Tra Maps: đủ thì đạt, số chặn bị ẩn khỏi DN', async () => {
  const a = db({ growth_items: [biz(1, { found: true, phone: '+84 905 000 111' }), biz(2, { found: false, seen: 'X' })] });
  assert.match(await lookupCheck(a, 'p', 9, cmd([1, 2]), { ok: true }, {}, block('0905000111')), /ẩn 1 số/);
  assert.equal(a.t.growth_items[0].info.maps.phone, null); assert.equal(a.t.growth_items[0].info.maps.blocked, true); assert.equal(a.t.growth_items[0].info.founded, 'x');
  assert.deepEqual([last(a).stage, last(a).result, last(a).others, last(a).passed], ['lookup', 'pass', 1, 2]);
});

test('Tra Maps thiếu: lượt bấm tay tự gửi lại đúng phần thiếu tối đa 2 lần; máy dừng thì báo; ca tự động không gửi trùng', async () => {
  const run = async (x, result = { ok: true }) => { const a = db({ growth_items: [biz(1, { found: false, seen: 'X' }), biz(2)] }); const line = await lookupCheck(a, 'p', 9, cmd([1, 2], x), result, {}, block()); return { line, cmds: a.t.zm_commands || [], r: last(a).result }; };
  const one = await run({}); assert.equal(one.r, 'redo'); assert.deepEqual(one.cmds[0].args, { items: [{ id: 2 }], redo: 1 });
  const end = await run({ redo: 2 }); assert.equal(end.r, 'return'); assert.equal(end.cmds.length, 0); assert.match(end.line, /CHƯA ĐỦ/);
  const cap = await run({}, { ok: false }); assert.equal(cap.r, 'return'); assert.equal(cap.cmds.length, 0);
  const auto = await run({ auto: true }); assert.equal(auto.r, 'redo'); assert.equal(auto.cmds.length, 0);
});

test('Tra Maps: gần cả lượt trống là do mạng/Google → bỏ ghi nhận để tra lại, mỗi DN tối đa 2 lần', async () => {
  assert.equal(lookupOdd(40, 12), false); assert.equal(lookupOdd(40, 30), true); assert.equal(lookupOdd(3, 3), false);
  const ids = [...Array(10).keys()], a = db({ growth_items: ids.map(i => biz(i, { found: false, seen: null })) });
  a.t.growth_items[0].info.maps_redo = 2;
  await lookupCheck(a, 'p', 9, cmd(ids, { auto: true }), { ok: true }, {}, block());
  assert.equal(a.t.growth_items.filter(r => !('maps' in r.info)).length, 9); assert.ok(a.t.growth_items[0].info.maps); assert.equal(a.t.growth_items[1].info.maps_redo, 1);
  assert.deepEqual([last(a).result, last(a).blocked], ['redo', 9]);
});

test('Phân việc: số chặn không giao; không đọc được danh sách chặn thì chưa giao DN có SĐT', async () => {
  const rows = [biz(1, { phone: '0905000111' }), biz(2, { phone: '0905222333' }), biz(3)], a = db({});
  const g = await assignCheck(a, 'nv', rows, block('0905000111'));
  assert.deepEqual([g.ok.map(r => r.id), g.held], [[2, 3], 1]); assert.equal(last(a).others, 1);
  assert.match((await assignCheck(a, 'nv', rows, dead)).error, /chưa cho giao/); assert.equal(last(a).result, 'return');
  assert.equal((await assignCheck(a, 'nv', [biz(3)], dead)).ok.length, 1);
});

test('Radar: nguồn lỗi đọc lại tối đa 2 lần rồi báo; link đối tác: số chặn cảnh báo, không chặn khách', async () => {
  const a = db({ profiles: [{ id: 'tp', role: 'manager' }] }), told = [], tell = (id, t) => told.push(t);
  assert.equal((await radarCheck(a, { total: 8, failed: 0, found: 5 }, tell)).again, false);
  assert.equal((await radarCheck(a, { total: 8, failed: 3, found: 5, fails: 1 }, tell)).again, true); assert.equal(told.length, 0);
  assert.equal((await radarCheck(a, { total: 8, failed: 3, found: 5, fails: 2 }, tell)).again, false); assert.equal(told.length, 1);
  assert.match(await leadCheck(a, 'nv', '0905000111', block('0905000111')), /DANH SÁCH CHẶN/); assert.equal(last(a).result, 'alert');
  assert.equal(await leadCheck(a, 'nv', '0905000112', block('0905000111')), ''); assert.equal(last(a).result, 'pass');
  assert.equal(await leadCheck(a, 'nv', '0905000112', { blocklist: () => new Promise(() => {}), limit: 20 }), ''); assert.equal(last(a).result, 'alert');
});

test('3D: trạm FTQ nói đúng quy trình đang soát, chặng chưa đạt thì đỏ', () => {
  const r = { stage: 'lookup', result: 'redo', total: 40, blocked: 9, others: 0, passed: 31, over: 1, created_at: at };
  assert.match(gateView({ recent: [r] }).extra, /Tra Google Maps · thiếu 9, đang tự làm lại/);
  assert.deepEqual(gateLinks({ recent: [r] }), []);
  assert.equal(flowState({ recent: [r] }, null, 'lookup'), 'bad'); assert.equal(flowState({ recent: [{ ...r, result: 'pass' }, r] }, null, 'lookup'), 'pass');
});

test('3D: đường chỉ hiện khi FTQ đang làm việc với quy trình đó', () => {
  const now = Date.now(), day = new Date(now + 7 * 3600e3).toISOString().slice(0, 10), t = m => new Date(now - m * 60e3).toISOString();
  const S = (slot, stage, gate = { recent: [] }) => flowState(gate, { daily: { date: day, slots: { 14: slot } } }, stage, now), done = { queue: [], crawled: t(60), detail: t(50) };
  for (const s of ['auto', 'lookup', 'assign', 'radar', 'lead']) { assert.equal(S({ ...done, looked: t(1) }, s), '', s); assert.equal(flowState({ recent: [] }, null, s, now), ''); }
  assert.equal(S({ queue: ['Hue'] }, 'auto'), 'run'); assert.equal(S({ queue: ['Hue'] }, 'lookup'), '');
  assert.equal(S({ ...done, lookup: { queued: 40, at: t(3) } }, 'lookup'), 'run'); assert.equal(S({ ...done, lookup: { queued: 40, at: t(3) } }, 'auto'), '');
  assert.equal(S({ ...done, lookup: { wait: 'busy', at: t(1) } }, 'lookup'), 'run'); assert.equal(S({ ...done, lookup: { wait: 'device', at: t(1) } }, 'lookup'), '');
  const g = m => ({ recent: [{ stage: 'assign', result: 'pass', created_at: t(m) }] });
  assert.equal(S(done, 'assign', g(2)), 'pass'); assert.equal(S(done, 'assign', g(6)), '');
});
