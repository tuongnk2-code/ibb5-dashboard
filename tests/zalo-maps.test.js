import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, telegramWebhook, deviceApi, HELP, markHandled } from '../api/_zaloMaps.js';
import { cleanCampaign, cleanContact } from '../api/_outreach.js';
import { createHash } from 'node:crypto';

const resMock = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; return r; };

test('parseCommand handles accents and split words', () => {
  assert.deepEqual(parseCommand('/xác nhận'), { cmd: '/xacnhan', args: '', known: true });
  assert.equal(parseCommand('/quét cà phê, Hải Châu').cmd, '/quet');
  assert.equal(parseCommand('/quét cà phê, Hải Châu').args, 'cà phê, Hải Châu');
  assert.equal(parseCommand('/phanhoi@Ibb5_bot 0905123456 ok').cmd, '/phanhoi');
  assert.equal(parseCommand('xin chào').known, false);
  assert.match(HELP, /Top Zalo/);
});

test('Top Zalo campaigns get tz- ids and no Chốt Care id', () => {
  const c = cleanCampaign({ ccId: 1765900000000, tool: 'top_zalo', segment: 'customer', startedAt: Date.now() });
  assert.equal(c.id, 'tz-1765900000000'); assert.equal(c.cc_id, null); assert.equal(c.tool, 'top_zalo');
  assert.equal(cleanContact({ ccId: 1765900000000, tool: 'top_zalo', phone: '0905000111' }).campaign_id, 'tz-1765900000000');
  assert.equal(cleanCampaign({ ccId: 70214, segment: 'partner', startedAt: Date.now() }).id, 'cc-70214');
});

function admin(tables) {
  const calls = [];
  const from = (table) => {
    const st = { table, f: [] };
    const api = {
      select() { return api; }, lt() { return api; }, not() { return api; }, eq(c, v) { st.f.push([c, v]); return api; }, is() { return api; }, in() { return api; }, gt() { return api; }, or() { return api; },
      order() { return api; }, limit() { return api; },
      insert(v) { calls.push(['insert', table, v]); return Promise.resolve({ data: null, error: null }); },
      update(v) { calls.push(['update', table, v]); return api; }, delete() { return api; },
      maybeSingle() { const rows = (tables[table] || []).filter(r => st.f.every(([c, v]) => r[c] === v)); return Promise.resolve({ data: rows[0] || null, error: null }); },
      then(ok) { const rows = (tables[table] || []).filter(r => st.f.every(([c, v]) => r[c] === v)); return ok({ data: rows, error: null }); },
    };
    return api;
  };
  return { from, calls, rpc: async (n, a) => ({ data: tables.__rpc?.(a) || [], error: null }) };
}

test('webhook rejects a wrong secret token', async () => {
  const a = admin({ zm_secrets: [{ key: 'telegram_webhook_secret', value: 'S'.repeat(40) }, { key: 'telegram_bot_token', value: '1:x' }] });
  const res = resMock();
  await telegramWebhook({ headers: { 'x-telegram-bot-api-secret-token': 'nope' }, body: {} }, res, a);
  assert.equal(res.code, 401);
});

test('device API refuses unknown keys and reports shared-registry blocks', async () => {
  const key = 'zm_' + 'k'.repeat(40), hash = createHash('sha256').update(key).digest('hex');
  const tables = { zm_devices: [{ id: 'd1', profile_id: 'p1', tool: 'chot_care', key_hash: hash }], profiles: [{ id: 'p2', full_name: 'Nguyễn B' }],
    __rpc: a => a.p_phones.map(ph => ({ phone: ph, allowed: ph !== '0905000111', owner_id: ph === '0905000111' ? 'p2' : 'p1' })) };
  tables.growth_settings = [{ key: 'zm_blocklist', value: { sheet_id: 'x'.repeat(30), gid: '0' } }];
  globalThis.fetch = async () => new Response('Stt,SDT\n1,905999999\n', { headers: { 'content-type': 'text/csv' } });
  let res = resMock();
  await deviceApi({ method: 'POST', headers: { 'x-device-key': 'zm_' + 'x'.repeat(40) }, body: { op: 'hello' } }, res, { admin: admin(tables) });
  assert.equal(res.code, 401);
  res = resMock();
  await deviceApi({ method: 'POST', headers: { 'x-device-key': key }, body: { op: 'reserve', phones: ['0905000111', '+84905000112', '0236123'], commit: false } }, res, { admin: admin(tables) });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.allowed, ['0905000112']);
  assert.equal(res.body.blocked, 1);
  assert.deepEqual(res.body.byOwner, { 'Nguyễn B': 1 });
});

test('/xong marks the staff member\'s reply as handled', async () => {
  const tables = { outreach_campaigns: [{ id: 'cc-1', owner_id: 'p1' }], outreach_contacts: [{ id: 7, name: 'Quán A', phone: '0905000111', campaign_id: 'cc-1' }] };
  const a = admin(tables);
  const text = await markHandled(a, 'p1', '0905 000 111');
  assert.match(text, /Đã ghi nhận xử lý Quán A/);
  const upd = a.calls.find(c => c[0] === 'update' && c[1] === 'outreach_contacts');
  assert.ok(upd && upd[2].handled_at);
  assert.match(HELP, /\/xong/);
  assert.match(parseCommand('/xong 0905000111').cmd, /\/xong/);
  assert.equal(parseCommand('/xong 0905000111').known, true);
});
