// Đăng nhập, phân quyền (admin / staff) và khóa theo máy, kiểm tra với máy chủ Google Apps Script.
import { API_URL } from './config.js';

const RECHECK_MS = 6 * 3600 * 1000;       // hỏi lại máy chủ mỗi 6 giờ
const OFFLINE_GRACE_MS = 24 * 3600 * 1000; // mất mạng: vẫn cho dùng tối đa 24 giờ kể từ lần kiểm tra cuối

export const ROLE_LABEL = { admin: 'Trưởng phòng · Quản trị', staff: 'Nhân viên' };

export async function getApiUrl() {
  const { apiUrl } = await chrome.storage.local.get('apiUrl');
  return (apiUrl || API_URL || '').trim();
}
export async function setApiUrl(url) {
  await chrome.storage.local.set({ apiUrl: String(url || '').trim() });
}

export async function getMachineId() {
  let { machineId } = await chrome.storage.local.get('machineId');
  if (!machineId) {
    const r = crypto.randomUUID().replace(/-/g, '').toUpperCase();
    machineId = `GM-${r.slice(0, 4)}-${r.slice(4, 8)}-${r.slice(8, 12)}`;
    await chrome.storage.local.set({ machineId });
  }
  return machineId;
}

export async function api(action, data = {}) {
  const url = await getApiUrl();
  if (!url) throw new Error('Chưa cấu hình địa chỉ máy chủ tài khoản (Apps Script URL).');
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...data }),
    });
  } catch (e) {
    throw Object.assign(new Error('Không kết nối được máy chủ tài khoản. Kiểm tra mạng.'), { network: true });
  }
  const text = await res.text();
  let j;
  try { j = JSON.parse(text); } catch (e) {
    throw new Error('Máy chủ trả về dữ liệu không hợp lệ. Kiểm tra lại URL Apps Script và quyền truy cập "Anyone".');
  }
  if (!j.ok) throw new Error(j.error || 'Lỗi máy chủ.');
  return j;
}

export async function getLicense() {
  return (await chrome.storage.local.get('license')).license || null;
}

export async function login(username, password) {
  const machineId = await getMachineId();
  const r = await api('login', { username: String(username || '').trim(), password, machineId });
  const lic = { username: r.username, role: r.role, token: r.token, checkedAt: Date.now() };
  await chrome.storage.local.set({ license: lic });
  return lic;
}

export async function logout() {
  await chrome.storage.local.remove('license');
}

// Gọi chức năng quản trị bằng chính phiên đăng nhập của trưởng phòng.
export async function adminApi(op, data = {}) {
  const lic = await getLicense();
  if (!lic) throw new Error('Chưa đăng nhập.');
  const machineId = await getMachineId();
  return api('admin', { username: lic.username, token: lic.token, machineId, op, ...data });
}

// Trả về { ok, lic, reason }. force = true: luôn hỏi lại máy chủ.
export async function verifyLicense({ force = false } = {}) {
  const lic = await getLicense();
  if (!lic) return { ok: false, reason: 'Chưa đăng nhập.' };
  if (!force && Date.now() - (lic.checkedAt || 0) < RECHECK_MS) return { ok: true, lic };
  try {
    const machineId = await getMachineId();
    const r = await api('check', { username: lic.username, token: lic.token, machineId });
    const upd = { ...lic, role: r.role, checkedAt: Date.now() };
    await chrome.storage.local.set({ license: upd });
    return { ok: true, lic: upd };
  } catch (e) {
    if (e.network) {
      if (Date.now() - (lic.checkedAt || 0) < OFFLINE_GRACE_MS) return { ok: true, lic, offline: true };
      return { ok: false, reason: e.message };
    }
    await logout();
    return { ok: false, reason: e.message };
  }
}

// Trưởng phòng: danh sách chiến dịch quét của cả phòng (báo về từ máy từng nhân viên).
export async function adminJobs() {
  const lic = await getLicense();
  if (!lic) throw new Error('Chưa đăng nhập.');
  const machineId = await getMachineId();
  return api('adminJobs', { username: lic.username, token: lic.token, machineId });
}
