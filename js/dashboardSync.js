import { getSession } from './auth.js';
import { requestDashboard } from './dashboardRequest.js';
import { LEGACY_KEYS, stateRows, mergeStateRows, monthKey, commitmentTarget } from './dashboardStateModel.js';

async function request(method, body, query = '') {
  const session = await getSession();
  if (!session?.access_token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  return requestDashboard(session.access_token, method, body, query);
}
function legacy() {
  const values = {};
  for (const [name, key] of Object.entries(LEGACY_KEYS)) { try { values[name] = JSON.parse(localStorage.getItem(key) || 'null'); } catch { values[name] = null; } }
  return values;
}
function fingerprint(value) {
  const text = JSON.stringify(value); let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}
export async function bootstrapDashboardSync(profile) {
  let state = await request('GET');
  if (profile.role === 'manager') {
    const old = legacy(), marker = 'ibb5_cloud_migrated:' + profile.id, version = fingerprint(old);
    let migrated; try { migrated = localStorage.getItem(marker); } catch { /* Storage may be disabled. */ }
    if (migrated !== version && (old.snapshot?.data?.length || Object.keys(old.commitments || {}).length || Object.keys(old.notes || {}).length)) {
      await request('POST', { kind: 'migrate', ...old }); state = await request('GET');
      try { localStorage.setItem(marker, version); } catch { /* Migration is idempotent. */ }
    }
  }
  function apply() {
    window.IBB5_SHARED_STATE = state;
    window.IBB5_PENDING_NOTES = state.notes;
    if (state.snapshot) { window.IBB5_IMPORTED_DATA = state.snapshot.data; window.IBB5_IMPORT_META = state.snapshot.meta; window.IBB5_CANCELLED_NET = state.snapshot.cancelledNet || []; }
    else { delete window.IBB5_IMPORTED_DATA; delete window.IBB5_IMPORT_META; delete window.IBB5_CANCELLED_NET; }
  }
  function merge(rows, removed = {}) {
    const result = mergeStateRows(state, rows, removed);
    if (!result.changed.length) return false;
    state = result.state; apply();
    const detail = { keys: result.changed };
    if (result.changed.includes('snapshot')) document.dispatchEvent(new CustomEvent('ibb5-snapshot-updated', { detail }));
    document.dispatchEvent(new CustomEvent('ibb5-shared-updated', { detail }));
    return true;
  }
  let refreshing = null;
  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const baseline = { ...state.revisions }, versions = await request('GET', null, '?versions=1');
      if (versions.signature === state.signature) return false;
      if (!versions.revisions) { const next = await request('GET'); return merge(stateRows(next)); }
      const keys = Object.keys(versions.revisions).filter(key => versions.revisions[key] > (state.revisions[key] || 0));
      const rows = [];
      for (let i=0; i<keys.length; i+=100) { const result = await request('GET', null, '?keys=' + encodeURIComponent(JSON.stringify(keys.slice(i,i+100)))); rows.push(...result.rows); }
      const removed = Object.fromEntries(Object.entries(baseline).filter(([key]) => !(key in versions.revisions)));
      return merge(rows, removed);
    })();
    try { return await refreshing; } finally { refreshing = null; }
  }
  apply();
  window.IBB5_SYNC = {
    refresh,
    async cancelPending(id, expectedRevision) { const result = await request('POST', { kind: 'cancelPending', id, revision: expectedRevision ?? state.revisions['pending:' + id] ?? 0 }); merge([result.row]); return result.row.data; },
    async continuePending(id, expectedRevision) { const result = await request('POST', { kind: 'continuePending', id, revision: expectedRevision ?? state.revisions['pending:' + id] ?? 0 }); merge([result.row]); return result.row.data; },
    async pending(id, value, expectedRevision) { const result = await request('POST', { kind: 'pending', id, value, revision: expectedRevision ?? state.revisions['pending:' + id] ?? 0 }); merge([result.row]); return result.row.data; },
    async commit(payload) {
      const { expectedRevision, ...body } = payload, key = monthKey(body.month, body.room);
      if (body.action !== 'import' && !Object.hasOwn(body,'expectedTarget')) body.expectedTarget = commitmentTarget(state.commitments[body.month]?.[body.room || '__ALL__'],body.action,body.acc);
      try {
        const result = await request('POST', { kind: 'commit', ...body, revision: expectedRevision ?? state.revisions[key] ?? 0 });
        merge([result.row]); return state.commitments;
      } catch (err) { if (err.status === 409 && err.row) merge([err.row]); throw err; }
    },
    async snapshot(value, types) { const result = await request('POST', { kind: 'snapshot', snapshot: value, types, revision: state.revisions.snapshot || 0 }); merge([result.row]); return result.row.data; },
  };
  return state;
}
export function installSyncControls() {
  const host = document.querySelector('.top-right');
  if (!host || document.getElementById('dashboardSyncBtn')) return;
  const button = document.createElement('button'); button.id = 'dashboardSyncBtn'; button.type = 'button'; button.textContent = '↻ Đồng bộ'; button.title = 'Tự cập nhật mỗi 30 giây; bấm để lấy ngay dữ liệu mới'; host.prepend(button);
  const tag = host.querySelector('.tag');
  const banner = document.createElement('div'); banner.id = 'dashboardSyncNotice'; banner.hidden = true; banner.setAttribute('role', 'status'); document.querySelector('.content').prepend(banner);
  let checking = false, lastCheck = Date.now();
  async function check(force = false) {
    if (checking || document.hidden || (!force && Date.now() - lastCheck < 5000)) return;
    checking = true;
    lastCheck = Date.now();
    try {
      await window.IBB5_SYNC.refresh(); banner.hidden = true;
      if (tag) { tag.textContent = '● Tự đồng bộ'; tag.title = 'Lần kiểm tra gần nhất: ' + new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); }
      button.textContent = '↻ Đồng bộ';
    } catch (err) {
      if (tag) tag.textContent = '● Chờ kết nối';
      banner.textContent = 'Chưa đồng bộ được: ' + err.message + ' Hệ thống sẽ tự thử lại; nội dung đang nhập được giữ nguyên.'; banner.hidden = false; button.textContent = '↻ Thử đồng bộ';
    } finally { checking = false; }
  }
  button.onclick = () => check(true);
  setInterval(() => check(), 30000);
  document.addEventListener('visibilitychange', () => check()); window.addEventListener('focus', () => check()); window.addEventListener('online', () => check(true));
  // bootstrapDashboardSync just fetched the current state; do not fetch it again.
}
