// 🛡 BOT KIỂM DUYỆT – CHỐT 1: soát ngay sau khi quét data (anh Tường chốt 23/12/2026)
// • Đủ: mọi lượt tìm đã chạy xong, không lỗi, có địa điểm. Thiếu → tự cho máy quét lại ĐÚNG phần thiếu, tối đa 2 lần (GM Scanner ≥ 3.9.4).
// • Đúng địa bàn: địa bàn máy đã quét khớp lệnh /quet và không phải toàn địa điểm ngoài khu vực.
// • Vẫn chưa đạt → giữ lại, chưa cho /gui phiên đó, báo nhân sự + Trưởng phòng một tin kèm lý do. Đạt thì cho qua.
// Lệnh quét lại là 'rescan' riêng, KHÔNG dùng 'confirm' (trên máy, confirm còn là lệnh gửi Zalo đang chờ).
import { toKey } from '../js/growthModel.js';
import { PROVINCES } from '../js/growthProvinces.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
export const RESCAN_VER = '3.9.4', MAX_REDO = 2;
const vn = v => Number(String(v || '').replace(/\D/g, '')) || 0;
export const verLt = (a, b) => { const x = String(a || '0').split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };
const PROV = s => key(s).replace(/^(thanh pho|tinh|tp)\s+/, '');
const key = s => toKey(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Kết quả phiên quét: máy ≥3.9.4 gửi kèm số liệu (b.scan); máy cũ đọc từ dòng "Tiến độ" trong tin báo
export function scanFacts(b, status) {
  const s = b.scan && typeof b.scan === 'object' ? b.scan : null, n = v => Math.max(0, Math.min(1e6, parseInt(v, 10) || 0));
  if (s) return { jobId: String(s.jobId || '').slice(0, 40), done: n(s.done), total: n(s.total), errors: n(s.errors), incomplete: n(s.incomplete), places: n(s.places), outside: n(s.outside), inside: n(s.inside), area: String(s.area || '').slice(0, 1000), telegram: s.source === 'telegram' };
  const t = String(b.text || ''), p = t.match(/Tiến độ:\s*([\d.,]+)\s*\/\s*([\d.,]+)/), q = t.match(/Địa điểm:\s*([\d.,]+)(?:\s*·\s*lỗi\s*([\d.,]+))?/);
  if (!p || !q) return null;
  return { jobId: String(status?.id || '').slice(0, 40), done: vn(p[1]), total: vn(p[2]), errors: vn(q[2]), incomplete: 0, places: vn(q[1]), outside: 0, inside: 0, area: (t.match(/Địa bàn:\s*(.+)/) || [])[1] || '', telegram: false };
}

// Địa bàn trong lệnh /quet mà máy không quét. Chỉ xét cụm chắc chắn là địa bàn: tên tỉnh, hoặc có chữ phường/xã/đường.
export function areaMiss(command, area) {
  const a = ' ' + key(area) + ' ', cut = /\(\d+ xã\/phường\)/i.test(area), miss = [];
  for (const raw of String(command || '').split(/[,;|\n]+/).map(s => s.trim()).filter(Boolean)) {
    const bare = PROV(raw);
    if (PROVINCES.some(p => PROV(p.name) === bare)) { if (!a.includes(' ' + bare + ' ')) miss.push(raw); continue; }
    const m = raw.normalize('NFC').match(/^(?:phường|phuong|xã|xa|đặc khu|dac khu|đường|duong|phố|pho)\s+(.+)$/i);   // giữ dấu: "phở bò" không phải tên phố
    if (m && !cut && !a.includes(' ' + key(m[1]) + ' ')) miss.push(raw);
  }
  return miss;
}

export function judgeScan(f, command = '') {
  if (f.telegram && command) { const miss = areaMiss(command, f.area); if (miss.length) return { ok: false, redo: false, missing: 0, reason: `sai địa bàn: chưa quét ${miss.slice(0, 3).join(', ')}` }; }
  if (f.outside > 0 && f.inside === 0) return { ok: false, redo: false, missing: 0, reason: `sai địa bàn: cả ${f.outside} địa điểm đều nằm ngoài khu vực đã chọn` };
  const errors = Math.max(f.errors, 0) + Math.max(0, f.total - f.done), missing = errors + f.incomplete;
  if (!f.places) return { ok: false, redo: true, missing: missing || f.total, hard: true, reason: 'không thu được địa điểm nào' };
  if (missing) return { ok: false, redo: true, missing, hard: errors > 0, reason: `thiếu ${missing}/${f.total} lượt tìm` };
  return { ok: true, missing: 0, reason: '' };
}

const row = (pid, f, v, result, n, reason) => ({ profile_id: pid, stage: 'scan', tool: 'chot_care', source: 'maps', job_id: f.jobId, result, total: f.total, blocked: v.missing, others: f.outside, over: n, passed: Math.max(0, f.total - v.missing), block_total: 0, reason: String(reason || '').slice(0, 300) });
export async function recordScan(admin, r) { try { checked(await admin.from('zm_gate_checks').insert(r)); } catch (e) { console.error('gate scan log:', e.code || e.message); } }
const queueRescan = async (admin, pid, jobId) => checked(await admin.from('zm_commands').insert({ profile_id: pid, type: 'rescan', args: { jobId } }));
const nameOf = async (admin, pid) => { try { const p = checked(await admin.from('profiles').select('full_name,acc').eq('id', pid).maybeSingle()); return p?.acc || p?.full_name || ''; } catch { return ''; } };
async function giveUp(admin, pid, f, v, n, reason, deps) {
  await recordScan(admin, row(pid, f, v, 'return', n, reason));
  await deps.logEvent(admin, pid, 'gate', `Bot Kiểm duyệt trả về phiên quét: ${reason}`);
  await deps.notifyManagers(admin, pid, `🛡 Bot Kiểm duyệt: phiên quét của ${await nameOf(admin, pid)} CHƯA ĐẠT\nLý do: ${reason}.${f.area ? '\nĐịa bàn: ' + f.area.slice(0, 200) : ''}\nBot đang giữ lại, chưa cho gửi tin phiên này.`);
}

// Sự kiện 'done' / 'stopped' từ máy → dòng kết quả gắn vào tin báo cho nhân sự ('' = không thêm gì)
export async function scanCheck(admin, pid, dev, b, deps) {
  const f = scanFacts(b, dev.status);
  if (!f || !f.total) return '';
  const prev = f.jobId ? checked(await admin.from('zm_gate_checks').select('result,over').eq('profile_id', pid).eq('stage', 'scan').eq('job_id', f.jobId).order('id', { ascending: false }).limit(20)) : [];
  const n = prev.filter(r => r.result === 'redo').length;
  if (b.kind === 'stopped') {              // nhân sự tự dừng: ghi nhận, không tự chạy lại. Dừng giữa lúc bot đang quét lại thì phiên vẫn chưa đạt
    const v = { missing: Math.max(0, f.total - f.done) + f.errors };
    await recordScan(admin, row(pid, f, v, ['redo', 'return'].includes(prev[0]?.result) ? 'return' : 'alert', n, `nhân sự dừng khi mới quét ${f.done}/${f.total} lượt tìm`));
    return '';
  }
  let command = '';
  if (f.telegram) command = checked(await admin.from('zm_commands').select('args,result').eq('profile_id', pid).eq('type', 'plan').eq('status', 'done').order('id', { ascending: false }).limit(5)).find(c => c.result?.ok)?.args?.text || '';
  const v = judgeScan(f, command);
  if (v.ok || (n >= MAX_REDO && v.redo && !v.hard)) {   // hết 2 lần mà chỉ còn danh sách Google tải không hết: dữ liệu dùng được, cho qua và ghi lại
    await recordScan(admin, row(pid, f, v, 'pass', n, v.ok ? '' : `Google không tải hết danh sách ở ${v.missing} lượt tìm`));
    return `🛡 Bot Kiểm duyệt: ĐẠT – đủ ${f.total - v.missing}/${f.total} lượt tìm, đúng địa bàn${f.outside ? `, đã loại ${f.outside} điểm ngoài khu vực` : ''}${n ? ` (sau ${n} lần quét lại)` : ''}${v.ok ? '' : `; ${v.missing} lượt Google không tải hết danh sách`}.`;
  }
  if (v.redo && (!f.jobId || verLt(dev.version, RESCAN_VER))) {   // máy bản cũ chưa có lệnh quét lại: chỉ nhắc, không chặn việc đang làm
    await recordScan(admin, row(pid, f, v, 'alert', n, `${v.reason}; GM Scanner ${dev.version || 'bản cũ'} chưa tự quét lại được`));
    return `🛡 Bot Kiểm duyệt: ${v.reason}. Cập nhật GM Scanner lên bản ${RESCAN_VER} để bot tự quét lại phần thiếu.`;
  }
  if (v.redo && n < MAX_REDO) {
    await recordScan(admin, row(pid, f, v, 'redo', n + 1, v.reason));
    await queueRescan(admin, pid, f.jobId);
    await deps.logEvent(admin, pid, 'gate', `Bot Kiểm duyệt: ${v.reason}, tự quét lại lần ${n + 1}/${MAX_REDO}`);
    return `🛡 Bot Kiểm duyệt: CHƯA ĐẠT – ${v.reason}. Bot đang tự quét lại phần thiếu (lần ${n + 1}/${MAX_REDO}), bạn không cần làm gì, xong sẽ báo.`;
  }
  const reason = v.reason + (n ? ` sau ${n} lần quét lại` : '');
  await giveUp(admin, pid, f, v, n, reason, deps);
  return `🛡 Bot Kiểm duyệt: CHƯA ĐẠT – ${reason}. Bot giữ lại phiên này, chưa cho gửi tin. Gõ lại /quet để quét mới.`;
}

// Máy trả lời lệnh quét lại. Trả về tin cho nhân sự ('' = im lặng)
export async function rescanResult(admin, pid, cmd, result, deps) {
  if (result?.ok && !result.complete) return '';
  const jobId = String(cmd.args?.jobId || ''), reason = String(result?.text || 'máy không quét lại được').replace(/^⚠️\s*/, '').split('\n')[0].slice(0, 200);
  const last = checked(await admin.from('zm_gate_checks').select('result,total,blocked,others,over').eq('profile_id', pid).eq('stage', 'scan').eq('job_id', jobId).order('id', { ascending: false }).limit(1))[0];
  if (last?.result !== 'redo') return '';
  const f = { jobId, total: last.total, outside: last.others, area: '' }, v = { missing: last.blocked };
  if (result?.complete) { await recordScan(admin, row(pid, f, { missing: 0 }, 'pass', last.over, '')); return '🛡 Bot Kiểm duyệt: ĐẠT – phiên quét đã đủ, gõ lại /gui được rồi.'; }
  if (result?.skip) { await recordScan(admin, row(pid, f, v, 'return', last.over, reason)); return ''; }   // nhân sự đã chạy phiên khác: không cần báo TP
  await giveUp(admin, pid, f, v, last.over, `chưa quét lại được: ${reason}`, deps);
  return `🛡 Bot Kiểm duyệt: chưa quét lại được phần thiếu – ${reason}. Gõ lại /quet để quét mới.`;
}

// Trước /gui: phiên quét gần nhất chưa đạt thì giữ lại. Data trang tính (tt) và phiên cũ (/gui 2 …) không liên quan.
export async function scanHold(admin, pid, dev, args) {
  const t = toKey(args).trim(), no = t.match(/^(\d+)/);
  if (/^(tt|thu\b)/.test(t) || (no && Number(no[1]) !== 1)) return '';
  const last = checked(await admin.from('zm_gate_checks').select('id,result,reason,job_id,over,created_at').eq('profile_id', pid).eq('stage', 'scan').not('job_id', 'like', 'auto-%').gte('created_at', new Date(Date.now() - 864e5).toISOString()).order('id', { ascending: false }).limit(1))[0];
  if (!last || !['redo', 'return'].includes(last.result)) return '';
  if (last.result === 'return') return `🛡 Bot Kiểm duyệt: CHƯA ĐẠT – phiên quét gần nhất ${last.reason}.\nGõ /quet để quét mới, hoặc dùng phiên cũ hơn: /gui 2 … (xem số phiên bằng /lichsu).`;
  const s = dev?.status || {}, mine = String(s.id || '') === last.job_id, live = mine && ['running', 'paused', 'captcha'].includes(s.status);
  if (!live && Date.now() - Date.parse(last.created_at) > 3 * 60e3) await queueRescan(admin, pid, last.job_id);   // lệnh trước rơi mất (máy tắt giữa chừng): gửi lại
  return `🛡 Bot Kiểm duyệt đang cho quét lại phần thiếu (${last.reason})${live && s.total ? ` – ${s.done}/${s.total}` : ''}. Xong sẽ báo, lúc đó gõ lại /gui.`
    + (live && s.status === 'captcha' ? '\nGoogle đang đòi xác minh: xác minh trên máy rồi gõ /tieptuc.' : live && s.status === 'paused' ? '\nPhiên đang tạm dừng: gõ /tieptuc.' : '');
}

// ---- Ca quét DN mới tự động 8h / 14h ----
// Tỉnh đọc nguồn thất bại → đưa lại vào hàng đợi, tối đa 2 vòng nữa. true = cần quét lại
export function redoSlot(x) {
  const failed = Object.keys(x.found || {}).filter(s => x.found[s] === -1);
  if (!failed.length || (x.redo || 0) >= MAX_REDO) return false;
  x.redo = (x.redo || 0) + 1; x.queue = failed;
  for (const s of failed) { delete x.found[s]; if (x.tries) delete x.tries[s]; }
  return true;
}
// Địa chỉ ghi rõ một tỉnh KHÁC tỉnh đang lưu → trả về mã tỉnh đúng ('' = đúng hoặc không xác định được)
export function wrongProvince(item) {
  const tail = PROV(String(item.place || '').split(',').pop());
  const hit = PROVINCES.find(p => PROV(p.name) === tail);
  return hit && hit.slug !== item.province ? hit.slug : '';
}
