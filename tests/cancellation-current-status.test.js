import test from 'node:test';
import assert from 'node:assert/strict';
import { cancellationReportRows, isTerminatedNetContract } from '../js/cancellationArchive.js';

const row = (id, extra = {}) => ({ type: 'Internet', id, created: '2026-12-04', status: 'Đã chấm dứt hợp đồng', staff: 'DNG.ManLM3', ...extra });
test('DAAAR8702 restored to normal NET is excluded from cancellation while history remains intact', () => {
  const archive = [row('DAAAR8702', { netCancelledAt: '2026-12-05T10:14:34' })];
  const current = [row('DAAAR8702', { status: 'Bình thường', date: '2026-12-05' })];
  const report = cancellationReportRows(current, archive);
  assert.equal(report.length, 1);
  assert.equal(report[0].status, 'Bình thường');
  assert.equal(report[0].date, '2026-12-05');
  assert.equal(report.filter(isTerminatedNetContract).length, 0);
  assert.equal(archive[0].status, 'Đã chấm dứt hợp đồng');
});
test('actual current terminations count even after Online; omitted history and fallback cancellation date remain available', () => {
  const archive = [row('OMITTED'), row('CURRENT', { netCancelledAt: '2026-12-08' }), row('PAUSED'), row('UNKNOWN')];
  const current = [row('CURRENT', { date: '2026-12-05' }), row('PAUSED', { status: 'Tạm ngưng' }), row('UNKNOWN', { status: '' }), row('DUP'), row(' dup ', { status: 'Bình thường' })];
  const report = cancellationReportRows(current, archive);
  assert.deepEqual(report.filter(isTerminatedNetContract).map(row => row.id).sort(), ['CURRENT', 'OMITTED']);
  assert.equal(report.find(row => row.id === 'CURRENT').netCancelledAt, '2026-12-08');
  assert.equal(report.find(row => row.id === 'CURRENT').date, '2026-12-05');
  assert.equal(report.find(row => row.id === 'DUP').status, 'Bình thường');
});
