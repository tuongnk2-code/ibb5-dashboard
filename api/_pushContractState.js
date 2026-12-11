// Keep only the shared, unscoped source in server memory. Each request still
// authenticates and applies its caller's permissions after reading this source.
const cache = new WeakMap();
const check = result => { if (result.error) throw result.error; return result.data; };

export async function readPushContractState(admin) {
  let entry = cache.get(admin);
  if (!entry) { entry = {}; cache.set(admin, entry); }
  if (entry.loading) return entry.loading;
  entry.loading = (async () => {
    // Revisions include snapshot and every pending note, so imports, results,
    // appointment edits and cancellations invalidate the cached source.
    const version = check(await admin.rpc('push_state_version'));
    if (!entry.state || !version || entry.version !== version) {
      const state = check(await admin.rpc('push_contract_state'));
      entry.state = state;
      entry.version = version;
    }
    return entry.state;
  })();
  try { return await entry.loading; }
  finally { entry.loading = null; }
}
