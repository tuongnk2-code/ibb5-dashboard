import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPeople360 } from '../api/_people360.js';

// Admin giả: mỗi bảng trả sẵn dữ liệu, mọi hàm lọc chỉ nối chuỗi.
const fakeAdmin = tables => ({ from(table) { const q = { select: () => q, in: () => q, gte: () => q, lte: () => q, order: () => q, eq: () => q, limit: () => q,
  then: (ok, bad) => (table in tables ? Promise.resolve({ data: tables[table], error: null }) : Promise.resolve({ data: null, error: new Error('no table') })).then(ok, bad) }; return q; } });

test('360 profile reads every dashboard source for people in view and never includes customer details', async () => {
  const net = (id, extra) => ({ id, type: 'Internet', status: 'Bình thường', room: 'IBB5', staff: 'DNG.A', created: '2026-12-01', date: '', customer: 'KHÁCH BÍ MẬT', phone: '0911111111', ...extra });
  const data = [net('ON1', { date: '2026-12-02' }), net('P1'), net('P2'), net('X1', { status: 'Đã chấm dứt hợp đồng' }), net('OTHER', { staff: 'DNG.B', date: '2026-12-02' })];
  const admin = fakeAdmin({
    profiles: [{ id: 'a', acc: 'DNG.A', role: 'staff' }, { id: 'b', acc: 'DNG.B', role: 'staff' }],
    daily_reports: [{ user_id: 'a', report_date: '2026-12-01', status: 'submitted', submitted_at: '2026-12-01T10:00:00Z', data: { actual: 2, commitment: 3, sources: [{ name: 'Zalo', leads: 5, closed: 1 }], difficulty: 'Khách vắng nhà', support: '', focus: 'Đẩy HĐ tồn', tomorrowPttb: 2, tomorrowOnline: 1 } }],
    dashboard_shared_state: [],
    daily_commitments: [{ target_date: '2026-12-02', acc: 'DNG.A', sold: 1, online: 2 }],
    market_reports: [{ user_id: 'a', status: 'submitted', data: { sessions: 2, demos: 3, pttb: 1 } }],
    staff_task_assignees: [{ assignee_id: 'a', seen_at: null, done_at: null, staff_tasks: { due_date: '2026-12-01', cancelled_at: null } }, { assignee_id: 'a', seen_at: 'x', done_at: '2026-12-02T01:00:00Z', staff_tasks: { due_date: null, cancelled_at: null } }],
    care_campaigns: [{ id: 'c1', owner_id: 'a', status: 'active', contract_ids: ['ON1', 'P1'] }],
    care_results: [{ campaign_id: 'c1', status: 'replied' }, { campaign_id: 'c1', status: 'sent' }],
    prospects: [{ assignee_id: 'a', stage: 'contacted', next_followup_at: '2026-12-01T03:00:00Z' }, { assignee_id: 'a', stage: 'won', next_followup_at: null }],
    inventory_records: [{ owner_id: 'a', data: { issuedQuantity: 3, receipts: [{ status: 'approved', quantity: 1 }] } }],
  });
  const result = await buildPeople360(admin, { data, notes: { P1: { result: 'Dự Kiến Hủy' } }, people: [{ acc: 'DNG.A', team: 3 }], start: '2026-12-01', asOf: '2026-12-02', now: new Date('2026-12-03T05:00:00Z') });
  assert.deepEqual(result.sources.missing, []);
  assert.equal(result.people.length, 1);
  const a = result.people[0];
  assert.equal(a.contracts.onlineMonth, 1); assert.equal(a.contracts.pending, 2); assert.equal(a.contracts.expectedCancel, 1);
  assert.equal(a.contracts.createdMonth, 4); assert.equal(a.contracts.cancelledMonth, 1); assert.equal(a.contracts.cancelRate, 25);
  assert.equal(a.dailyReports.pttbActual, 2); assert.equal(a.dailyReports.pttbRate, 67); assert.equal(a.dailyReports.closeRate, 20);
  assert.match(a.dailyReports.recentDifficulties[0], /Khách vắng nhà/);
  assert.equal(a.lateReports.notSent, 1); assert.equal(a.lateReports.remaining, 20000);
  assert.deepEqual(a.dailyCommitments, { days: 1, onlineCommitted: 2, onlineActualOnThoseDays: 1, daysMet: 0, soldCommitted: 1 });
  assert.deepEqual(a.market, { reports: 1, sessions: 2, demos: 3, pttb: 1 });
  assert.deepEqual(a.tasks, { open: 1, done: 1, unseen: 1, overdueOpen: 1 });
  assert.deepEqual(a.care, { activeCampaigns: 1, contacts: 2, results: { replied: 1, sent: 1 } });
  assert.deepEqual(a.prospects, { total: 2, stages: { contacted: 1, won: 1 }, followupOverdue: 1 });
  assert.deepEqual(a.materials, { issued: 3, settled: 1, outstanding: 2 });
  assert.doesNotMatch(JSON.stringify(result), /KHÁCH BÍ MẬT|0911111111|DNG\.B/);
});

test('360 profile marks unreadable sources as missing instead of guessing', async () => {
  const result = await buildPeople360(fakeAdmin({ profiles: [{ id: 'a', acc: 'DNG.A', role: 'staff' }] }), { data: [], people: [{ acc: 'DNG.A', team: 3 }], start: '2026-12-01', asOf: '2026-12-02' });
  assert.ok(result.sources.missing.length >= 6);
  assert.equal(result.people[0].market, undefined);
});
