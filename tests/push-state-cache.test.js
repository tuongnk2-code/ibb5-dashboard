import test from 'node:test';
import assert from 'node:assert/strict';
import { readPushContractState } from '../api/_pushContractState.js';

test('notification reads reuse unchanged state, coalesce concurrent work and reload on each revision change', async () => {
  let version = 'v1', reads = 0, checks = 0;
  const admin = { async rpc(name) {
    if (name === 'push_state_version') { checks++; return { data: version }; }
    reads++; return { data: { rows: [{ id: version }], notes: {} } };
  } };
  const first = await Promise.all([readPushContractState(admin), readPushContractState(admin)]);
  assert.equal(reads, 1); assert.equal(checks, 1);
  assert.equal(first[0], first[1]);
  await readPushContractState(admin);
  assert.equal(reads, 1); assert.equal(checks, 2);
  version = 'v2';
  assert.equal((await readPushContractState(admin)).rows[0].id, 'v2');
  assert.equal(reads, 2);
});

test('failed revision or source reads do not serve stale state or poison later retries', async () => {
  let version = 'v1', error = null, sourceError = null;
  const admin = { async rpc(name) {
    return name === 'push_state_version' ? { data: version, error } : { data: { rows: [version] }, error: sourceError };
  } };
  await readPushContractState(admin);
  error = Error('version unavailable');
  await assert.rejects(readPushContractState(admin), /version unavailable/);
  error = null; version = 'v2'; sourceError = Error('source unavailable');
  await assert.rejects(readPushContractState(admin), /source unavailable/);
  sourceError = null;
  assert.deepEqual((await readPushContractState(admin)).rows, ['v2']);
});
