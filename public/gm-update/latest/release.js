// Trưởng phòng bấm 1 lần → cả phòng lên bản mới.
// 1) Máy Trưởng phòng lên bản mới trước; chạy lại và nối được dashboard thì mới phát lệnh duyệt (bản lỗi không lan ra phòng).
// 2) Máy nhân viên hỏi bản đã duyệt mỗi 5 phút; file mới đã nằm sẵn trong thư mục cài + máy đang rảnh → tự khởi động lại.
import { newer } from './update.js';

export const WAIT_APP_MS = 30 * 60e3;     // đang mở GM Scanner để làm việc: đợi tối đa 30 phút
const RETRY_MS = 6 * 3600e3;              // cùng 1 bản chỉ tự thử lại sau 6 giờ, tránh khởi động lại liên tục

// Có tự nâng cấp lúc này không? (tách riêng để kiểm tra được)
export function shouldUpgrade({ role, release, current, disk, busy, appOpen, seenAt, last, now }) {
  if (role === 'manager' || !release) return false;
  if (!newer(disk, current) || newer(disk, release)) return false;        // chưa tải xong, hoặc bản trong máy chưa được duyệt
  if (busy) return false;
  if (appOpen && now - (seenAt || now) < WAIT_APP_MS) return false;
  return !(last && last.v === disk && now - last.at < RETRY_MS);
}

export async function releaseTick({ call, isBusy }) {
  const L = chrome.storage.local, current = chrome.runtime.getManifest().version;
  let st = await L.get(['pendingRelease', 'remoteOwner', 'relSeen', 'relLast']);
  const role = (st.remoteOwner && st.remoteOwner.role) || '';
  let r;
  if (role === 'manager' && st.pendingRelease === current) {
    r = await call('release', { version: current }, 20000);
    await L.remove('pendingRelease');
  } else r = await call('release', {}, 20000);
  await L.set({ relInfo: { release: r.release || '', total: r.total || 0, done: r.done || 0, behind: r.behind || [], at: Date.now() } });
  if (role === 'manager' || !r.release || !newer(r.release, current)) return 'ok';
  let disk = current;
  try { disk = (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version || current; } catch { /* thử lại lượt sau */ }
  const now = Date.now();
  const seen = st.relSeen && st.relSeen.v === r.release ? st.relSeen : { v: r.release, at: now };
  if (seen !== st.relSeen) await L.set({ relSeen: seen });
  const appOpen = (await chrome.tabs.query({ url: chrome.runtime.getURL('app.html'), active: true, lastFocusedWindow: true }).catch(() => [])).length > 0;
  if (!shouldUpgrade({ role, release: r.release, current, disk, busy: await isBusy(), appOpen, seenAt: seen.at, last: st.relLast, now })) return 'wait';
  await L.set({ relLast: { v: disk, at: now } });
  chrome.runtime.reload();
  return 'reload';
}
