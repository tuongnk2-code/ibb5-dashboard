import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deviceApi } from '../api/_zaloMaps.js';

const DIR = new URL('../public/gm-update/latest/', import.meta.url);
const store = {}; let reloads = 0, disk = '3.9.9', appOpen = false, cur = '3.9.8';
globalThis.chrome = {
  runtime: { getManifest: () => ({ version: cur }), getURL: p => 'chrome-extension://x/' + p, reload: () => { reloads++; } },
  storage: { local: { get: async ks => Object.fromEntries([].concat(ks).filter(k => k in store).map(k => [k, structuredClone(store[k])])), set: async o => { Object.assign(store, structuredClone(o)); }, remove: async k => { delete store[k]; } } },
  tabs: { query: async () => (appOpen ? [{ id: 1 }] : []) },
};
const { releaseTick, shouldUpgrade, WAIT_APP_MS } = await import(new URL('release.js', DIR));
const base = { role: 'staff', release: '3.9.9', current: '3.9.8', disk: '3.9.9', busy: false, appOpen: false, now: 1e12, seenAt: 1e12 };

test('Máy nhân viên chỉ tự lên khi đã duyệt, đã tải xong và đang rảnh', () => {
  assert.equal(shouldUpgrade(base), true);
  assert.equal(shouldUpgrade({ ...base, release: '' }), false);                       // chưa duyệt
  assert.equal(shouldUpgrade({ ...base, release: '3.9.8' }), false);                  // bản trong máy mới hơn bản duyệt
  assert.equal(shouldUpgrade({ ...base, release: '3.9.10', disk: '3.9.10' }), true);
  assert.equal(shouldUpgrade({ ...base, disk: '3.9.8' }), false);                     // chưa tải xong
  assert.equal(shouldUpgrade({ ...base, busy: true }), false);
  assert.equal(shouldUpgrade({ ...base, appOpen: true }), false);
  assert.equal(shouldUpgrade({ ...base, appOpen: true, seenAt: 1e12 - WAIT_APP_MS }), true);
  assert.equal(shouldUpgrade({ ...base, role: 'manager' }), false);                   // máy Trưởng phòng chỉ lên khi tự bấm
  assert.equal(shouldUpgrade({ ...base, last: { v: '3.9.9', at: 1e12 - 60e3 } }), false);   // không khởi động lại liên tục
});

test('Lượt kiểm tra: bận thì đợi, rảnh thì nâng cấp; mất mạng thì đứng yên', async () => {
  globalThis.fetch = async () => ({ json: async () => ({ version: disk }) });
  store.remoteOwner = { role: 'staff' }; reloads = 0;
  const call = async (op, b) => { assert.deepEqual([op, b], ['release', {}]); return { release: '3.9.9' }; };
  assert.equal(await releaseTick({ call, isBusy: async () => true }), 'wait'); assert.equal(reloads, 0);
  assert.equal(await releaseTick({ call, isBusy: async () => false }), 'reload'); assert.equal(reloads, 1);
  assert.equal(await releaseTick({ call, isBusy: async () => false }), 'wait'); assert.equal(reloads, 1);
  await assert.rejects(releaseTick({ call: async () => { throw Error('mất mạng'); }, isBusy: async () => false })); assert.equal(reloads, 1);
});

test('Máy Trưởng phòng chỉ phát lệnh sau khi chính nó đã chạy bản mới', async () => {
  for (const k of Object.keys(store)) delete store[k];
  store.remoteOwner = { role: 'manager' }; store.pendingRelease = '3.9.9'; reloads = 0;
  const sent = [], call = async (op, b) => { sent.push(b); return { release: b.version || '' }; };
  cur = '3.9.8'; await releaseTick({ call, isBusy: async () => false });
  assert.deepEqual(sent, [{}]); assert.equal(store.pendingRelease, '3.9.9');
  cur = '3.9.9';
  await assert.rejects(releaseTick({ call: async () => { throw Error('mất mạng'); }, isBusy: async () => false }));
  assert.equal(store.pendingRelease, '3.9.9');                                        // mất mạng: giữ để phát lại
  await releaseTick({ call, isBusy: async () => false });
  assert.deepEqual(sent.at(-1), { version: '3.9.9' }); assert.equal(store.pendingRelease, undefined); assert.equal(reloads, 0);
});

test('Dashboard: chỉ Trưởng phòng duyệt được, đúng bản đang chạy, không hạ bản', async () => {
  const sha = k => createHash('sha256').update(k).digest('hex'), K = { boss: 'zm_' + 'b'.repeat(40), nv: 'zm_' + 'n'.repeat(40) }, now = new Date().toISOString();
  const T = { growth_settings: [], zm_events: [], zm_telegram_links: [], profiles: [{ id: 'p1', role: 'manager', full_name: 'TP' }, { id: 'p2', role: 'staff', full_name: 'Nhân viên A' }],
    zm_devices: [{ id: 'd1', profile_id: 'p1', name: 'GM', key_hash: sha(K.boss), version: '3.9.9', last_seen: now }, { id: 'd2', profile_id: 'p2', name: 'GM', key_hash: sha(K.nv), version: '3.9.8', last_seen: now },
      { id: 'd3', profile_id: 'p2', name: 'Theo dõi Top Zalo', key_hash: 'x', version: '1.0.0', last_seen: now }, { id: 'd4', profile_id: 'p2', name: 'GM cũ', key_hash: 'y', version: '3.1.1', last_seen: '2026-01-01T00:00:00Z' }] };
  const from = t => { const f = []; const rows = () => (T[t] || []).filter(r => f.every(g => g(r))); const q = {
    select: () => q, order: () => q, limit: () => q, is: (c, v) => { f.push(r => (r[c] ?? null) === v); return q; }, eq: (c, v) => { f.push(r => r[c] === v); return q; }, in: (c, v) => { f.push(r => v.includes(r[c])); return q; },
    maybeSingle: async () => ({ data: rows()[0] || null, error: null }), insert: async v => { T[t].push(v); return { data: null, error: null }; },
    upsert: async v => { T[t] = T[t].filter(r => r.key !== v.key).concat(v); return { data: null, error: null }; }, then: ok => ok({ data: rows(), error: null }) }; return q; };
  const call = async (who, b) => { const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(x) { this.body = x; return this; } }; await deviceApi({ method: 'POST', headers: { 'x-device-key': K[who] }, body: { op: 'release', ...b } }, r, { admin: { from } }); return r; };
  assert.deepEqual((await call('nv', {})).body, { ok: true, release: '' });
  assert.equal((await call('nv', { version: '3.9.8' })).code, 403);
  assert.equal((await call('boss', { version: '4.0.0' })).code, 400);
  assert.equal(T.growth_settings.length, 0);
  assert.deepEqual((await call('boss', { version: '3.9.9' })).body, { ok: true, release: '3.9.9', total: 2, done: 1, behind: [{ name: 'Nhân viên A', version: '3.9.8' }] });
  assert.deepEqual((await call('nv', {})).body, { ok: true, release: '3.9.9' });       // nhân viên không thấy máy người khác
  T.zm_devices[0].version = '3.9.8'; await call('boss', { version: '3.9.8' });
  assert.equal(T.growth_settings[0].value.version, '3.9.9');
  assert.equal(T.zm_events.length, 1);
});
