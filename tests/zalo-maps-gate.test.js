import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { blockPhones, loadBlocklist, resetGateCache, gateCheck, gateManual } from '../api/_zaloMapsGate.js';
import { deviceApi, gatePassed } from '../api/_zaloMaps.js';
import { guiPairs } from '../api/_zaloMapsScripts.js';
import { tzBotCommand } from '../api/_zaloMapsTzBot.js';
import { gateView, gateLinks, linksOf, manualRuns } from '../js/zaloMapsOffice3d.js';

const CSV = ',,,\nStt,Đơn Vị Cập Nhật,SDT,Ghi Chú\n1,IBB5,905000111,"chửi, không quan tâm"\n2,IBB5,0905 000 222,\n3,IBB5,84905000333 - 0905000444,\n4,IBB5,9112345678,gõ sai\n5,,,\n';
const sheet = (text = CSV, type = 'text/csv', ok = true) => async () => ({ ok, status: ok ? 200 : 500, headers: { get: () => type }, text: async () => text });
function admin(extra = {}) {
  const log = [], t = { growth_settings: [{ key: 'zm_blocklist', value: { sheet_id: 'x'.repeat(30), gid: '0' } }], ...extra };
  const from = table => { const f = []; const rows = () => (t[table] || []).filter(r => f.every(([c, v]) => r[c] === v));
    const q = new Proxy({}, { get: (_, k) => k === 'then' ? ok => ok({ data: rows(), error: null }) : k === 'maybeSingle' ? async () => ({ data: rows()[0] || null, error: null })
      : k === 'insert' || k === 'upsert' ? async v => { log.push([table, v]); return { data: null, error: null }; } : (c, v) => { if (k === 'eq') f.push([c, v]); return q; } }); return q; };
  return { from, log, rpc: async (_n, a) => { log.push(['rpc', a.p_phones]); return { data: a.p_phones.map(p => ({ phone: p, allowed: p !== '0905000999', owner_id: 'p2' })), error: null }; } };
}
const reserve = a => async list => (await a.rpc('zm_reserve', { p_phones: list })).data;

test('Đọc trang tính số chặn: mất số 0 đầu, có khoảng trắng, nhiều số một ô, ô ghi sai', () => {
  const r = blockPhones([['', ''], ['Stt', 'SDT'], ['1', '905000111'], ['2', '0905 000 222'], ['3', '84905000333 - 0905000444'], ['4', '9112345678'], ['5', '']]);
  assert.deepEqual([...r.phones].sort(), ['0905000111', '0905000222', '0905000333', '0905000444']);
  assert.equal(r.odd, 1);
});

test('Bot loại số chặn và số người khác giữ; số chặn không bao giờ tới bước giữ chỗ', async () => {
  resetGateCache(); const a = admin();
  const g = await gateCheck(a, { pid: 'p1', phones: ['0905000111', '0905000444', '0905000999', '0905111222'], tool: 'top_zalo', stage: 'send', reserve: reserve(a) }, {}, { fetcher: sheet() });
  assert.deepEqual(g.allowed, ['0905111222']); assert.equal(g.blockedCount, 2);
  assert.deepEqual(a.log.find(x => x[0] === 'rpc')[1], ['0905000999', '0905111222']);
  const row = a.log.find(x => x[0] === 'zm_gate_checks')[1];
  assert.equal(row.result, 'pass'); assert.equal(row.blocked, 2); assert.equal(row.others, 1); assert.equal(row.block_total, 4);
  assert.ok(!JSON.stringify(row).includes('0905'));     // nhật ký không chứa SĐT
  assert.match(g.line, /ĐẠT – đối chiếu 4 số chặn, loại 2 số/);
});

test('Không đọc được trang tính: thử 3 lần rồi trả về, không giữ chỗ, không cho số nào', async () => {
  for (const fetcher of [sheet('', 'text/html'), sheet('a,b\n1,2'), async () => { throw Error('mạng'); }]) {
    resetGateCache(); const a = admin(); let n = 0; const told = [];
    const g = await gateCheck(a, { pid: 'p1', phones: ['0905111222'], tool: 'chot_care', stage: 'send', reserve: reserve(a) }, { notifyManagers: async (_a, _x, t) => told.push(t) }, { fetcher: (...x) => { n++; return fetcher(...x); }, wait: 0 });
    assert.equal(g.ok, false); assert.deepEqual(g.allowed, []); assert.equal(n, 3);
    assert.ok(!a.log.some(x => x[0] === 'rpc')); assert.equal(told.length, 1);
  }
  resetGateCache();
  await assert.rejects(loadBlocklist(admin({ growth_settings: [] }), { fetcher: sheet() }), /Chưa cài/);
});

test('Quá 4.000 số thì tách bớt', async () => {
  resetGateCache(); const a = admin();
  const phones = Array.from({ length: 4100 }, (_, i) => '09' + String(30000000 + i));
  const g = await gateCheck(a, { pid: 'p1', phones, tool: 'chot_care', stage: 'plan', reserve: reserve(a) }, {}, { fetcher: sheet() });
  assert.equal(g.allowed.length, 4000);
});

test('Máy GM Scanner xin số: đi qua bot; chiến dịch tự chạy có số chặn thì báo', async () => {
  const key = 'zm_' + 'k'.repeat(40), hash = createHash('sha256').update(key).digest('hex'), old = globalThis.fetch; globalThis.fetch = sheet();
  try {
    resetGateCache(); const a = admin({ zm_devices: [{ id: 'd1', profile_id: 'p1', tool: 'chot_care', key_hash: hash }] });
    const call = async body => { const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await deviceApi({ method: 'POST', headers: { 'x-device-key': key }, body }, r, { admin: a }); return r; };
    const r = await call({ op: 'reserve', phones: ['0905000111', '0905111222'], commit: true });
    assert.deepEqual(r.body.allowed, ['0905111222']); assert.equal(r.body.blocked, 0);
    await call({ op: 'reserve', phones: ['0905000111', '0905111222'], commit: true, campaignId: 'cc-55' });
    const rows = a.log.filter(x => x[0] === 'zm_gate_checks').map(x => x[1]);
    assert.deepEqual(rows.map(x => [x.stage, x.result]), [['send', 'pass'], ['manual', 'alert']]);
  } finally { globalThis.fetch = old; }
});

test('/chaytz không chạy khi danh sách đã điền có số vừa bị chặn', async () => {
  const inserted = [], checked = r => r.data;
  const a = { from: t => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? ok => ok({ data: t === 'zm_devices' ? [{ bot_seen: new Date().toISOString() }] : [{ args: { phones: ['0905000111'] } }] }) : k === 'insert' ? async v => { inserted.push(v); return {}; } : () => q }); return q; } };
  const gate = set => async () => ({ phones: new Set(set) });
  assert.match(await tzBotCommand(a, 'p', 1, '/chaytz', { checked, gate: gate(['0905000111']) }), /CHƯA ĐẠT/); assert.equal(inserted.length, 0);
  assert.match(await tzBotCommand(a, 'p', 1, '/chaytz', { checked, gate: async () => ({ error: 'lỗi' }) }), /CHƯA ĐẠT/); assert.equal(inserted.length, 0);
  assert.match(await tzBotCommand(a, 'p', 1, '/chaytz', { checked, gate: gate([]) }), /Chạy gửi/); assert.equal(inserted.length, 1);
});

test('Nhóm khách trong lệnh /gui', () => {
  assert.deepEqual(guiPairs('1 đối tác 5 khtn 3'), [['partner', 5], ['customer', 3]]);
  assert.deepEqual(guiPairs('tt khcu 7'), [['customer', 7]]);
});

test('3D: đường đi qua bot theo kết quả thật', () => {
  const now = Date.now(), at = new Date(now - 60e3).toISOString(), row = { source: 'import', tool: 'top_zalo', stage: 'send', result: 'pass', total: 10, blocked: 2, others: 1, passed: 7, block_total: 165, created_at: at };
  assert.deepEqual(gateLinks({ recent: [row] }, now).map(l => l.from + '>' + l.to), ['import>gate', 'gate>topzalo']);
  assert.deepEqual(gateLinks({ recent: [{ ...row, result: 'return' }] }, now).map(l => [l.to, l.late]), [['gate', false], ['import', true]]);
  assert.deepEqual(gateLinks({ recent: [row] }, now + 3600e3), []);
  const tay = { ...row, stage: 'manual', profile_id: 'p', blocked: 0, created_at: new Date(now - 20 * 60e3).toISOString() };   // chạy tay: soát sau khi gửi, giữ 30 phút
  assert.deepEqual(gateLinks({ recent: [tay] }, now).map(l => l.from + '>' + l.to), ['topzalo>gate', 'gate>reply']);
  assert.deepEqual(gateLinks({ recent: [{ ...tay, result: 'alert' }] }, now).map(l => [l.to, l.late]), [['gate', false], ['topzalo', true]]);
  assert.deepEqual(manualRuns({ recent: [tay, tay, row] }, now), [{ id: 'p', hub: 'topzalo' }]);
  assert.deepEqual([gateLinks({ recent: [tay] }, now + 15 * 60e3), manualRuns({ recent: [tay] }, now + 15 * 60e3)], [[], []]);
  assert.match(gateView({ recent: [tay] }, now).extra, /soát sau gửi/); assert.doesNotMatch(gateView({ recent: [tay] }, now).extra, /đi tiếp/);
  assert.match(gateView({ recent: [row] }, now).extra, /Đạt · loại 2 số chặn · 7 số/);
  assert.match(gateView({ count: 165 }, now).extra, /165 số chặn/);
  assert.equal(linksOf({ role: 'staff', today: {}, flow: { source: 'maps', tool: 'top_zalo', phones: 5, sent: 1, gated: true } })[0].via, 'gate');
  assert.equal(gatePassed([{ ...row, profile_id: 'p' }], { owner_id: 'p', tool: 'top_zalo', started_at: at }), true);
  assert.equal(gatePassed([{ ...row, stage: 'manual', profile_id: 'p' }], { owner_id: 'p', tool: 'top_zalo', started_at: at }), false);
});

test('gateManual không có số chặn thì im lặng', async () => {
  resetGateCache(); const a = admin(), told = [];
  await gateManual(a, { pid: 'p1', phones: ['0905111222'], tool: 'chot_care' }, { notifyManagers: async () => told.push(1) }, { fetcher: sheet() });
  assert.equal(told.length, 0);
});
