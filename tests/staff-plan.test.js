import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlan, planPeriod, planTitle, defaultPeriod, targetsOf, ownPlan, planCounter } from '../js/staffPlanModel.js';
import { dailyNetActuals } from '../js/dailyCommitmentModel.js';

const today = '2026-12-23', week = { start: '2026-12-21', end: '2026-12-27' };
test('kỳ kế hoạch: 2 ngày, 3 ngày, tuần này, tuần sau', () => {
  assert.deepEqual(planPeriod('2', today), { start: today, end: '2026-12-24' });
  assert.deepEqual(planPeriod('3', '2026-12-31'), { start: '2026-12-31', end: '2027-01-02' });
  assert.deepEqual(planPeriod('week', today), week); assert.deepEqual(planPeriod('week', '2026-12-27'), week);
  assert.deepEqual(planPeriod('next', today), { start: '2026-12-28', end: '2027-01-03' });
  assert.equal(planTitle(week), 'Kế hoạch tuần 21/12 – 27/12'); assert.equal(planTitle(planPeriod('3', today)), 'Kế hoạch 3 ngày 23/12 – 25/12');
  assert.equal(defaultPeriod(today), 'week'); assert.equal(defaultPeriod('2026-12-26'), 'next');
});
test('kiểm tra kế hoạch: kỳ, chỉ tiêu, số riêng từng người', () => {
  const ok = t => validatePlan({ ...week, targets: t }, '', today, ['a', 'b']);
  assert.deepEqual(ok([{ kind: 'sold', channel: '', n: 5, by: { a: 7, b: 5 } }, { kind: 'online', channel: '', n: 0 }, { kind: 'sold', channel: 'Đại Lý', n: 2 }]).targets,
    [{ kind: 'sold', channel: '', n: 5, by: { a: 7 } }, { kind: 'sold', channel: 'Đại Lý', n: 2 }]);
  assert.deepEqual(validatePlan(week, 'Dán tờ rơi', today).targets, []);
  assert.throws(() => ok([]), /ít nhất một/); assert.throws(() => ok([{ kind: 'sold', n: -1 }]), /số nguyên/); assert.throws(() => ok([{ kind: 'sold', n: 1.5 }]), /số nguyên/);
  assert.throws(() => ok([{ kind: 'x', n: 1 }]), /không hợp lệ/); assert.throws(() => ok([{ kind: 'sold', channel: 'Lạ', n: 1 }]), /không hợp lệ/);
  assert.throws(() => ok([{ kind: 'sold', channel: 'Web', n: 1 }, { kind: 'sold', channel: 'Web', n: 2 }]), /trùng/);
  assert.throws(() => ok([{ kind: 'sold', n: 1, by: { c: 3 } }]), /không nhận/);
  assert.throws(() => validatePlan({ start: '2026-12-10', end: '2026-12-16' }, 'x', today), /đã qua/);
  assert.throws(() => validatePlan({ start: '2026-12-25', end: '2026-12-24' }, 'x', today), /kết thúc/);
  assert.throws(() => validatePlan({ start: today, end: '2027-03-01' }, 'x', today), /tối đa 31/);
});
test('nhân sự chỉ nhận chỉ tiêu của mình, không thấy số riêng của người khác', () => {
  const plan = { ...week, targets: [{ kind: 'sold', channel: '', n: 5, by: { a: 7, b: 0 } }] };
  assert.equal(targetsOf(plan, 'a')[0].n, 7); assert.deepEqual(targetsOf(plan, 'b'), []); assert.equal(targetsOf(plan, 'c')[0].n, 5);
  assert.equal(JSON.stringify(ownPlan(plan, 'a')).includes('"by"'), false); assert.equal(ownPlan(null, 'a'), null);
});
test('tiến độ khớp công thức Cam kết ngày, lọc đúng kênh và kỳ', () => {
  const row = (id, created, date, status = 'Bình thường', source = 'Đại lý', staff = 'DNG.Vypv') => ({ id, type: 'Internet', staff, created, date, status, sourceExcel: source });
  const rows = [row('A1', '2026-12-21', '2026-12-22'), row('A1', '2026-12-21', '2026-12-22'), row('A2', '2026-12-22', ''), row('A3', '2026-12-20', '2026-12-23', 'Bình thường', 'Web'), row('A4', '2026-12-23', '', 'Đã chấm dứt hợp đồng'), row('A5', '2026-12-28', ''), row('A6', '2026-12-23', '', 'Bình thường', 'Web', 'dng.vypv'), row('B1', '2026-12-23', '2026-12-23', 'Bình thường', 'Web', 'DNG.Trinp')];
  const n = planCounter({ rows, notes: { A6: { source: 'Top ZaLo' } }, canView: r => r.staff !== 'DNG.Trinp' }), g = (kind, channel = '') => n('DNG.Vypv', week, { kind, channel });
  assert.equal(g('sold'), 3); assert.equal(g('online'), 2); assert.equal(g('sold', 'Đại Lý'), 2); assert.equal(g('sold', 'Top Zalo'), 1); assert.equal(g('online', 'Web'), 1);
  assert.equal(n('DNG.Trinp', week, { kind: 'sold' }), null); assert.equal(planCounter({})('DNG.Vypv', week, { kind: 'sold' }), null);
  let sold = 0, online = 0; for (let d = 21; d <= 27; d++) { const x = dailyNetActuals(rows, '2026-12-' + d, [{ acc: 'DNG.Vypv' }])['DNG.Vypv']; sold += x.sold; online += x.online; }
  assert.deepEqual([g('sold'), g('online')], [sold, online]);
});
