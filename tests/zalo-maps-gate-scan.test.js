import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFacts, areaMiss, judgeScan, scanCheck, scanHold, rescanResult, redoSlot, wrongProvince } from '../api/_zaloMapsGateScan.js';
import { gateView, gateLinks } from '../js/zaloMapsOffice3d.js';

function db(t = {}) {
  const from = n => { const T = (t[n] ||= []), f = []; let lim = 99, one = false, desc = false;
    const q = { select: () => q, eq: (k, v) => (f.push(r => r[k] === v), q), not: (k, _o, v) => (f.push(r => !String(r[k] || '').startsWith(v.replace('%', ''))), q), gte: (k, v) => (f.push(r => String(r[k]) >= v), q),
      order: (_k, o) => (desc = o?.ascending === false, q), limit: x => (lim = x, q), maybeSingle: () => (one = true, q),
      insert: async v => { T.push({ id: T.length + 1, created_at: new Date().toISOString(), ...v }); return { data: null, error: null }; },
      then: ok => { let r = T.filter(x => f.every(g => g(x))); if (desc) r = [...r].reverse(); r = r.slice(0, lim); return ok({ data: one ? r[0] || null : r, error: null }); } }; return q; };
  return { t, from };
}
const deps = () => { const told = []; return { told, logEvent: async () => {}, notifyManagers: async (_a, _x, m) => told.push(m) }; };
const DEV = { version: '3.9.4' };
const done = (o = {}, kind = 'done') => ({ kind, scan: { jobId: '55', done: 4, total: 4, errors: 0, incomplete: 0, places: 30, outside: 0, inside: 30, area: 'Đà Nẵng: P. Hải Châu', source: 'telegram', ...o } });
const last = a => a.t.zm_gate_checks.at(-1);

test('Đọc số liệu từ tin báo của máy bản cũ', () => {
  const f = scanFacts({ text: '✅ GM Scanner quét xong\n\nĐịa bàn: Đà Nẵng: X. Hòa Vang\nTiến độ: 1.200/1.200 lượt tìm (100%)\nĐịa điểm: 2.345 · lỗi 3\nThời gian chạy: 5 phút' }, { id: 9 });
  assert.deepEqual([f.jobId, f.done, f.total, f.places, f.errors], ['9', 1200, 1200, 2345, 3]);
  assert.equal(scanFacts({ text: '⏹ Phiên quét đã dừng.' }), null);
});

test('Đúng địa bàn: chỉ bắt lỗi khi chắc chắn', () => {
  assert.deepEqual(areaMiss('quán cà phê, Thanh Khê, Đà Nẵng', 'Đà Nẵng: P. Thanh Khê'), []);
  assert.deepEqual(areaMiss('phở bò, đường Núi Thành, da nang', 'Đà Nẵng: đường Núi Thành'), []);
  assert.deepEqual(areaMiss('spa, Đà Nẵng', 'Đà Nẵng (94 xã/phường)'), []);
  assert.deepEqual(areaMiss('spa, phường An Hải, tp hồ chí minh', 'Hồ Chí Minh (168 xã/phường)'), []);
  assert.deepEqual(areaMiss('spa, Huế', 'Đà Nẵng: P. Hải Châu'), ['Huế']);
  assert.deepEqual(areaMiss('spa, phường An Hải, Đà Nẵng', 'Đà Nẵng: P. Hải Châu'), ['phường An Hải']);
  assert.match(judgeScan({ total: 1, done: 1, errors: 0, incomplete: 0, places: 5, outside: 5, inside: 0 }).reason, /ngoài khu vực/);
});

test('Đủ, đúng địa bàn thì cho qua; không báo Trưởng phòng', async () => {
  const a = db(), d = deps();
  assert.match(await scanCheck(a, 'p', DEV, done(), d), /ĐẠT – đủ 4\/4/);
  assert.equal(last(a).result, 'pass'); assert.equal(d.told.length, 0); assert.equal(await scanHold(a, 'p', DEV, '1 khtn 3'), '');
});

test('Thiếu: tự quét lại đúng 2 lần rồi giữ lại và báo một tin', async () => {
  const a = db({ profiles: [{ id: 'p', acc: 'DNG.X' }] }), d = deps(), bad = done({ errors: 1 });
  assert.match(await scanCheck(a, 'p', DEV, bad, d), /tự quét lại phần thiếu \(lần 1\/2\)/);
  assert.match(await scanHold(a, 'p', { ...DEV, status: { id: 55, status: 'running', done: 3, total: 4 } }, 'khtn 3'), /đang cho quét lại.*3\/4/);
  assert.match(await scanCheck(a, 'p', DEV, bad, d), /lần 2\/2/);
  assert.equal(d.told.length, 0);
  assert.match(await scanCheck(a, 'p', DEV, bad, d), /CHƯA ĐẠT – thiếu 1\/4 lượt tìm sau 2 lần/);
  assert.equal(a.t.zm_commands.length, 2); assert.ok(a.t.zm_commands.every(c => c.type === 'rescan' && c.args.jobId === '55'));   // không bao giờ dùng 'confirm'
  assert.equal(d.told.length, 1); assert.match(d.told[0], /DNG\.X/);
  assert.match(await scanHold(a, 'p', DEV, 'khtn 3'), /CHƯA ĐẠT/);
  assert.equal(await scanHold(a, 'p', DEV, '2 khtn 3'), ''); assert.equal(await scanHold(a, 'p', DEV, 'tt khtn 3'), '');   // phiên cũ, trang tính: không giữ
  assert.match(await scanCheck(a, 'p', DEV, done({ jobId: '56' }), d), /ĐẠT/); assert.equal(await scanHold(a, 'p', DEV, 'khtn 3'), '');
});

test('Quét lại thành công thì đạt; danh sách Google tải không hết sau 2 lần vẫn cho qua, có ghi chú', async () => {
  const a = db(), d = deps();
  await scanCheck(a, 'p', DEV, done({ incomplete: 1 }), d);
  assert.match(await scanCheck(a, 'p', DEV, done(), d), /ĐẠT.*sau 1 lần quét lại/);
  const b = db(); for (let i = 0; i < 2; i++) await scanCheck(b, 'p', DEV, done({ incomplete: 1 }), d);
  assert.match(await scanCheck(b, 'p', DEV, done({ incomplete: 1 }), d), /ĐẠT – đủ 3\/4.*không tải hết/); assert.equal(d.told.length, 0);
});

test('Sai địa bàn: giữ lại ngay, không quét lại', async () => {
  const a = db({ zm_commands: [{ id: 1, profile_id: 'p', type: 'plan', status: 'done', args: { text: 'spa, Huế' }, result: { ok: true } }] }), d = deps();
  assert.match(await scanCheck(a, 'p', DEV, done(), d), /sai địa bàn: chưa quét Huế/);
  assert.equal(a.t.zm_commands.length, 1); assert.equal(d.told.length, 1);
});

test('Máy bản cũ: chỉ nhắc cập nhật, không giữ việc', async () => {
  const a = db(), text = 'Tiến độ: 4/4 lượt tìm (100%)\nĐịa điểm: 30 · lỗi 1';
  assert.match(await scanCheck(a, 'p', { version: '3.9.3', status: { id: 7 } }, { kind: 'done', text }, deps()), /Cập nhật GM Scanner/);
  assert.ok(!a.t.zm_commands); assert.equal(await scanHold(a, 'p', DEV, 'khtn 3'), '');
});

test('Kết quả lệnh quét lại: đủ rồi / máy đã chuyển phiên / lỗi; nhân sự dừng giữa chừng', async () => {
  const go = async r => { const a = db(), d = deps(); await scanCheck(a, 'p', DEV, done({ errors: 1 }), d); return [await rescanResult(a, 'p', { args: { jobId: '55' } }, r, d), last(a).result, d.told.length]; };
  assert.deepEqual(await go({ ok: true }), ['', 'redo', 0]);
  assert.equal((await go({ ok: true, complete: true }))[1], 'pass');
  assert.deepEqual(await go({ ok: false, skip: true, text: 'Máy đã chuyển' }), ['', 'return', 0]);
  const e = await go({ ok: false, text: '⚠️ hết bản quyền' }); assert.match(e[0], /hết bản quyền/); assert.deepEqual(e.slice(1), ['return', 1]);
  const a = db(), d = deps(); await scanCheck(a, 'p', DEV, done({ done: 2 }, 'stopped'), d); assert.equal(last(a).result, 'alert'); assert.equal(await scanHold(a, 'p', DEV, 'khtn 3'), '');
});

test('Ca tự động: tỉnh lỗi được đọc lại tối đa 2 vòng; phát hiện DN lưu sai tỉnh', () => {
  const x = { queue: [], found: { Hue: -1, 'Da-Nang': 3 }, tries: { Hue: 8 } };
  assert.equal(redoSlot(x), true); assert.deepEqual(x.queue, ['Hue']); assert.equal(x.tries.Hue, undefined);
  x.found.Hue = -1; assert.equal(redoSlot(x), true); x.found.Hue = -1; assert.equal(redoSlot(x), false);
  assert.equal(wrongProvince({ place: 'Phường A, TP Huế', province: 'Da-Nang' }), 'Hue');
  assert.equal(wrongProvince({ place: 'Phường A, TP Hồ Chí Minh', province: 'TP-Ho-Chi-Minh' }), '');
  assert.equal(wrongProvince({ place: 'Xã B', province: 'Hue' }), '');
});

test('3D: data thiếu thì đường đỏ quay về trạm quét', () => {
  const r = { stage: 'scan', source: 'maps', tool: 'chot_care', result: 'redo', total: 40, blocked: 3, passed: 37, over: 1, others: 0, reason: 'thiếu 3/40 lượt tìm', created_at: new Date().toISOString() };
  assert.deepEqual(gateLinks({ recent: [r] }).map(l => [l.from, l.to, l.late]), [['maps', 'gate', false], ['gate', 'maps', true]]);
  assert.match(gateView({ recent: [r] }).extra, /Thiếu 3\/40 lượt tìm · đang quét lại lần 1\/2/);
  assert.deepEqual(gateLinks({ recent: [{ ...r, result: 'pass' }] }).map(l => l.to), ['gate']);
});
