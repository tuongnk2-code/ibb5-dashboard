import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingNetContracts } from '../js/pendingNetModel.js';
import { mergeNetSnapshot } from '../js/dashboardStateModel.js';
import { importAudit } from '../api/_dashboardState.js';

const row = (id, extra = {}) => ({ id, type: 'Internet', status: 'Bình thường', created: '2026-11-01', date: '', ...extra });
test('current backlog requires latest-file membership, normal status, no Online date and no approved cancellation', () => {
  const data = [row('KEEP'), row('KEEP'), row('OMITTED'), row('PAUSED', { status: 'Tạm ngưng' }), row('CANCEL', { status: 'Đã chấm dứt hợp đồng' }), row('BLANK', { status: '' }), row('ONLINE', { date: '2026-12-05' }), row('LATERONLINE', { date: '2026-12-06' }), row('FUTURE', { created: '2026-12-06' }), row('APPROVED'), row('CAM', { type: 'Camera' }), row('NORMAL', { status: ' BÌNH   THƯỜNG ' })];
  const meta = { files: { Internet: { ids: data.filter(r => r.id !== 'OMITTED').map(r => r.id) } } };
  assert.deepEqual(pendingNetContracts(data, { APPROVED: { cancellationApproved: true } }, '2026-12-05', meta).map(r => r.id), ['KEEP', 'NORMAL']);
  assert.equal(pendingNetContracts(data, {}, '2026-12-05', { files: { Internet: { ids: [] } } }).length, 0);
  assert.equal(pendingNetContracts([row('KEEP'), row('KEEP', { status: 'Tạm ngưng' })], {}, '2026-12-05').length, 0);
  assert.equal(pendingNetContracts(data, {}, '').length, 0);
});

test('NET import tracks raw file IDs while retaining historical rows, notes, and Camera-only updates', () => {
  const incoming = { data: [row('KEEP')], meta: { files: { Internet: { name: 'latest.xlsx', count: 1, ids: [' keep ', 'UNKNOWN', 'KEEP'] } } } };
  const merged = mergeNetSnapshot({ data: [row('KEEP'), row('OLD')] }, incoming);
  merged.meta = importAudit({}, incoming.meta, ['Internet'], { acc: 'TP' }, '2026-12-05T02:00:00Z', merged.data);
  assert.deepEqual(merged.meta.files.Internet.ids, ['KEEP']);
  assert.equal(merged.data.length, 2);
  assert.deepEqual(pendingNetContracts(merged.data, {}, '2026-12-05', merged.meta).map(r => r.id), ['KEEP']);
  const cameraMeta = importAudit(merged.meta, { files: { Camera: { name: 'cam.xlsx', count: 1 } } }, ['Camera'], { acc: 'TP' }, '2026-12-05T03:00:00Z', merged.data);
  assert.deepEqual(cameraMeta.files.Internet, merged.meta.files.Internet);
  assert.deepEqual(pendingNetContracts(merged.data, {}, '2026-12-05', cameraMeta).map(r => r.id), ['KEEP']);
});
