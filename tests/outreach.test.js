import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cleanCampaign, cleanContact, outreachIngest } from '../api/_outreach.js';

const KEY = 'k'.repeat(40);
function fakeAdmin(existing = []) {
  const calls = [];
  const q = (table) => {
    const state = { table, filters: [] };
    const api = {
      select() { return api; }, eq(c, v) { state.filters.push([c, v]); return api; }, in() { return api; },
      update(v) { calls.push(['update', table, v]); return api; },
      upsert(rows, o) { calls.push(['upsert', table, rows, o]); return Promise.resolve({ data: null, error: null }); },
      maybeSingle() { return Promise.resolve({ data: table === 'outreach_ingest_keys' && state.filters[0][1] === createHash('sha256').update(KEY).digest('hex') ? { id: 'x', actor_id: 'a', revoked_at: null } : null, error: null }); },
      then(res) { return res({ data: table === 'outreach_contacts' ? existing : null, error: null }); },
    };
    return api;
  };
  return { from: q, calls };
}
const resMock = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; return r; };

test('cleanContact normalizes phone and rejects landlines', () => {
  assert.equal(cleanContact({ ccId: 70300, phone: '+84905642245' }).phone, '0905642245');
  assert.throws(() => cleanContact({ ccId: 70300, phone: '02363123456' }));
  assert.equal(cleanContact({ ccId: 1, phone: '0905642245', mapsUrl: 'javascript:alert(1)' }).maps_url, '');
});

test('cleanCampaign requires segment and time', () => {
  const c = cleanCampaign({ ccId: 70300, segment: 'customer', startedAt: Date.parse('2026-12-16T15:45:00Z'), test: true, phonesCount: 1 });
  assert.equal(c.id, 'cc-70300'); assert.equal(c.is_test, true);
  assert.throws(() => cleanCampaign({ ccId: 1, segment: 'x', startedAt: Date.now() }));
});

test('ingest rejects wrong key', async () => {
  const res = resMock();
  await outreachIngest({ method: 'POST', headers: { 'x-outreach-key': 'z'.repeat(40) }, body: {} }, res, fakeAdmin());
  assert.equal(res.code, 401);
});

test('ingest keeps manager status and marks replies', async () => {
  const admin = fakeAdmin([{ campaign_id: 'cc-1', phone: '0905642245', status: 'won', first_reply_at: '2026-12-16T15:00:00.000Z', reply_count: 3 }]);
  const res = resMock();
  await outreachIngest({ method: 'POST', headers: { 'x-outreach-key': KEY }, body: {
    campaigns: [{ ccId: 1, segment: 'customer', startedAt: Date.now(), name: 'T' }],
    contacts: [{ ccId: 1, phone: '0905642245', lastReplyAt: Date.now(), replyText: 'ok' }, { ccId: 1, phone: '0912345678', lastReplyAt: Date.now() }, { ccId: 1, phone: '0987654321' }] } }, res, admin);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const rows = admin.calls.find(c => c[0] === 'upsert' && c[1] === 'outreach_contacts')[2];
  assert.deepEqual(rows.map(r => r.status), ['won', 'replied', 'sent']);
  assert.equal(rows[0].reply_count, 3);
  assert.equal(rows[0].first_reply_at, '2026-12-16T15:00:00.000Z');
});
