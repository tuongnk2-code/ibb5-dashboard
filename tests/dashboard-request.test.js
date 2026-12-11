import test from 'node:test';
import assert from 'node:assert/strict';
import { requestDashboard } from '../js/dashboardRequest.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
test('slow reads have a 60-second budget instead of aborting at 15 seconds', async () => {
  const originalSetTimeout = globalThis.setTimeout;
  let budget;
  globalThis.setTimeout = (callback, ms) => { budget = ms; return originalSetTimeout(callback, ms); };
  try {
    const result = await requestDashboard('session', 'GET', null, '', { fetchImpl: async () => json({ snapshot: { data: [] } }) });
    assert.equal(budget, 60000);
    assert.deepEqual(result.snapshot.data, []);
  } finally { globalThis.setTimeout = originalSetTimeout; }
});

test('retry interrupted reads and transient gateway failures once; preserve auth and query', async () => {
  for (const failure of ['network', 'timeout', 502, 503, 504]) {
    let calls = 0;
    const result = await requestDashboard('session', 'GET', null, '?versions=1', { fetchImpl: async (url, options) => {
      assert.equal(url, '/api/dashboard-sync?versions=1');
      assert.equal(options.headers.Authorization, 'Bearer session');
      if (++calls === 1) {
        if (failure === 'network') throw new TypeError('Failed to fetch');
        if (failure === 'timeout') throw new DOMException('Aborted', 'AbortError');
        return json({ error: 'Unavailable' }, failure);
      }
      return json({ signature: 'latest' });
    } });
    assert.equal(calls, 2);
    assert.equal(result.signature, 'latest');
  }
});

test('real timeout aborts both read attempts and ends with a server connection error', async () => {
  let calls = 0;
  await assert.rejects(requestDashboard('session', 'GET', null, '', { timeoutMs: 5, fetchImpl: async (_url, { signal }) => {
    calls++;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
  } }), /Máy chủ đồng bộ phản hồi chậm/);
  assert.equal(calls, 2);
});

test('never replay writes or retry permission/conflict errors; retain conflict data', async () => {
  for (const method of ['GET', 'POST']) for (const status of [401, 403, 409]) {
    let calls = 0;
    await assert.rejects(requestDashboard('session', method, { kind: 'pending' }, '', { fetchImpl: async () => {
      calls++; return json({ error: 'denied', row: { revision: 4 } }, status);
    } }), error => error.status === status && error.row.revision === 4);
    assert.equal(calls, 1);
  }
  for (const failure of ['network', 503]) {
    let calls = 0;
    await assert.rejects(requestDashboard('session', 'POST', { kind: 'pending' }, '', { fetchImpl: async () => {
      calls++;
      if (failure === 'network') throw new TypeError('offline');
      return json({ error: 'unavailable' }, failure);
    } }));
    assert.equal(calls, 1);
  }
});

test('malformed successful responses cannot open a dashboard with empty state', async () => {
  await assert.rejects(requestDashboard('session', 'GET', null, '', { fetchImpl: async () => new Response('<html>gateway</html>') }), /không hợp lệ/);
});
