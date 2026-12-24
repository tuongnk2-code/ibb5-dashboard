// 🛡 FTQ AI (bot kiểm duyệt) (anh Tường chốt 23/12/2026) – đứng giữa "quét / nạp data" và "gửi tin", cho cả Chốt Care và Top Zalo.
// Quy trình: quét / nạp data → lọc trùng → loại số trong trang tính SỐ CHẶN → đạt thì cho đi tiếp, chưa đạt thì trả về (không gửi tin nào).
// • Mọi lệnh gửi đều phải xin máy chủ cấp số (op 'reserve'), nên bot đặt ở đây là áp dụng cho mọi máy, không cần cập nhật GM Scanner.
// • Không đọc được trang tính số chặn → tự thử lại 2 lần; vẫn lỗi thì KHÔNG cho gửi (số chặn là tuyệt đối).
// • Link trang tính nằm trong growth_settings (khóa zm_blocklist), không ghi trong mã nguồn. Không lưu SĐT vào nhật ký.
import { parseCsv, csvUrl } from './_zaloMapsSheets.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
export const GATE_MAX = 4000, BLOCK_KEY = 'zm_blocklist';
const CACHE_MS = 30_000, TRIES = 3;
export const gatePhone = v => { let d = String(v ?? '').replace(/\D/g, ''); if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2); if (d.length === 9 && /^[35789]/.test(d)) d = '0' + d; return /^0[35789]\d{8}$/.test(d) ? d : ''; };

// Lấy mọi SĐT trong bảng (một ô có thể ghi nhiều số). odd = ô ở cột SĐT có số nhưng không phải số di động hợp lệ (gõ sai).
export function blockPhones(table) {
  const phones = new Set(); let odd = 0, col = -1;
  const fold = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
  for (const row of table || []) {
    if (col < 0) { const i = row.findIndex(c => /^(sdt|so dien thoai|dien thoai|phone)$/.test(fold(c))); if (i >= 0) { col = i; continue; } }
    row.forEach((cell, i) => {
      const text = String(cell ?? ''); let hit = false;
      const whole = gatePhone(text);
      if (whole) { phones.add(whole); return; }
      for (const m of text.matchAll(/(?<!\d)(?:\+?84|0)?[ .-]?[35789](?:[ .-]?\d){8}(?!\d)/g)) { const p = gatePhone(m[0]); if (p) { phones.add(p); hit = true; } }
      if (i === col && !hit && text.replace(/\D/g, '').length >= 7) odd++;
    });
  }
  return { phones, odd };
}

let cache = { at: 0, v: null };
export const resetGateCache = () => { cache = { at: 0, v: null }; };
export async function loadBlocklist(admin, { fetcher = fetch, now = Date.now(), wait = 700, onDrop } = {}) {
  if (cache.v && now - cache.at < CACHE_MS) return cache.v;
  const cfg = checked(await admin.from('growth_settings').select('value').eq('key', BLOCK_KEY).maybeSingle())?.value;
  if (!cfg?.sheet_id) throw Error('Chưa cài trang tính số chặn');
  let last;
  for (let i = 0; i < TRIES; i++) {
    if (i) await new Promise(r => setTimeout(r, wait));
    try {
      const r = await fetcher(csvUrl({ sheet_id: cfg.sheet_id, gid: cfg.gid || '0' }), { redirect: 'follow', signal: AbortSignal.timeout(8000) });
      if (!r.ok || /text\/html/i.test(String(r.headers?.get?.('content-type') || ''))) throw Error('Trang tính số chặn không mở được (kiểm tra quyền xem bằng đường liên kết)');
      const v = blockPhones(parseCsv(await r.text()));
      if (!v.phones.size) throw Error('Trang tính số chặn không có số nào');
      cache = { at: now, v };
      if (cfg.count !== v.phones.size || now - Date.parse(cfg.at || 0) > 600e3) {
        try { checked(await admin.from('growth_settings').upsert({ key: BLOCK_KEY, value: { ...cfg, count: v.phones.size, odd: v.odd, at: new Date(now).toISOString() }, updated_at: new Date(now).toISOString() }, { onConflict: 'key' })); } catch (e) { console.error('gate count:', e.message); }
        if (cfg.count >= 20 && v.phones.size < cfg.count * 0.8) await Promise.resolve(onDrop?.(cfg.count, v.phones.size)).catch(e => console.error('gate drop:', e.message));   // có người xóa nhầm nhiều dòng?
      }
      return v;
    } catch (e) { last = e; }
  }
  throw Error(/^Trang tính số chặn/.test(last?.message || '') ? last.message : 'Không đọc được trang tính số chặn');
}

const record = async (admin, row) => { try { checked(await admin.from('zm_gate_checks').insert(row)); } catch (e) { console.error('gate log:', e.code || e.message); } };
const failText = reason => `${reason}. Đã tự thử lại ${TRIES - 1} lần, chưa cho gửi`;
export const gateLine = r => r.result === 'return'
  ? `🛡 FTQ AI: CHƯA ĐẠT – ${r.reason}.`
  : `🛡 FTQ AI: ĐẠT – đối chiếu ${r.block_total} số chặn, loại ${r.blocked} số${r.others ? ` · ${r.others} số người khác đang giữ` : ''}${r.over ? ` · ${r.over} số vượt mức ${GATE_MAX}` : ''} · ${r.passed} số được đi tiếp.`;

// deps: { logEvent, notifyManagers }
const onDropOf = (admin, pid, deps) => (a, b) => deps.notifyManagers?.(admin, null, `⚠️ FTQ AI: trang tính số chặn giảm từ ${a} còn ${b} số. Anh kiểm tra có ai xóa nhầm không.`);
export async function gateBlocklist(admin, pid, base, deps, opts = {}) {
  try { return await loadBlocklist(admin, { ...opts, onDrop: onDropOf(admin, pid, deps) }); }
  catch (e) {
    const reason = failText(e.message);
    let told = [];
    try { told = checked(await admin.from('zm_gate_checks').select('id').eq('result', 'return').in('stage', ['plan', 'send', 'file', 'run', 'test']).eq('block_total', 0).gte('created_at', new Date(Date.now() - 30 * 60e3).toISOString()).limit(1)); } catch { /* chỉ để tránh báo dồn */ }
    await record(admin, { profile_id: pid, stage: 'send', tool: 'chot_care', source: 'maps', ...base, result: 'return', blocked: 0, passed: 0, block_total: 0, reason });
    await deps.logEvent?.(admin, pid, 'gate', `FTQ AI trả về: ${reason}`);
    if (!told.length) await deps.notifyManagers?.(admin, null, `🛡 FTQ AI đang CHẶN mọi chiến dịch\n${reason}.\nMở lại trang tính là tự chạy lại bình thường.`);
    return { error: reason };
  }
}

// Soát danh sách trước khi gửi. reserve(phones) = giữ chỗ trong sổ chung → [{phone, allowed, owner_id}]
export async function gateCheck(admin, { pid, phones, tool, source = 'maps', stage, reserve }, deps, opts = {}) {
  const base = { profile_id: pid, stage, tool, source, total: phones.length };
  const list = await gateBlocklist(admin, pid, base, deps, opts);
  if (list.error) return { ok: false, reason: list.error, allowed: [], bad: phones.length, others: [], blockedCount: 0 };
  const clean = phones.filter(p => !list.phones.has(p)), blocked = phones.length - clean.length;
  const take = clean.slice(0, GATE_MAX), over = clean.length - take.length;
  const rows = take.length ? await reserve(take) : [];
  const allowed = rows.filter(r => r.allowed && !list.phones.has(r.phone)).map(r => r.phone), others = rows.filter(r => !r.allowed);
  const row = { ...base, result: allowed.length ? 'pass' : 'return', blocked, others: others.length, over, passed: allowed.length, block_total: list.phones.size,
    reason: allowed.length ? '' : `không còn số hợp lệ (loại ${blocked} số chặn, ${others.length} số người khác đang giữ)` };
  await record(admin, row);
  if (stage !== 'plan') await deps.logEvent?.(admin, pid, 'gate', gateLine(row).replace(/^🛡 /, ''));
  return { ok: true, allowed, others, blockedCount: blocked, line: gateLine(row) };
}

// Chiến dịch nhân sự TỰ chạy trên Chốt Care / Top Zalo (không qua lệnh hệ thống): không chặn trước được → phát hiện là báo ngay
export async function gateManual(admin, { pid, phones, tool, campaign }, deps, opts = {}) {
  let list;
  try { list = await loadBlocklist(admin, opts); } catch (e) { console.error('gate manual:', e.message); return { hits: [] }; }
  const hits = phones.filter(p => list.phones.has(p));
  await record(admin, { profile_id: pid, stage: 'manual', tool, source: 'import', result: hits.length ? 'alert' : 'pass', total: phones.length, blocked: hits.length, passed: phones.length - hits.length, block_total: list.phones.size, job_id: campaign ? 'cc-' + campaign.replace(/^#/, '') : '',
    reason: hits.length ? 'Chiến dịch tự chạy có số trong danh sách chặn' : '' });
  if (hits.length) {
    const p = await admin.from('profiles').select('full_name,acc').eq('id', pid).maybeSingle().then(checked).catch(() => null);
    const text = `⛔ PHÁT HIỆN ${hits.length} SỐ CHẶN trong chiến dịch tự chạy trên ${tool === 'top_zalo' ? 'Top Zalo' : 'Chốt Care'}${campaign ? ` (${campaign})` : ''}\n${hits.slice(0, 20).join(', ')}${hits.length > 20 ? '…' : ''}`;
    await deps.logEvent?.(admin, pid, 'gate', `FTQ AI: phát hiện ${hits.length} số chặn trong chiến dịch tự chạy`);
    await deps.notifyProfile?.(admin, pid, text + '\nDừng chiến dịch và bỏ các số này ngay.').catch(() => false);
    await deps.notifyManagers?.(admin, pid, `${text}\nNhân sự: ${p?.full_name || p?.acc || ''}`);
  }
  return { hits };
}

// Dòng kết quả gắn vào tin trả lời Telegram của lệnh /gui, /xacnhan (gộp mọi nhóm vừa soát trong lệnh đó)
export async function gateSummary(admin, pid, since, stage) {
  if (!since) return '';
  let rows = [];
  try { rows = checked(await admin.from('zm_gate_checks').select('result,total,blocked,others,over,passed,block_total,reason').eq('profile_id', pid).eq('stage', stage).gte('created_at', since).order('id', { ascending: true }).limit(4)); } catch { return ''; }
  if (!rows.length) return '';
  const bad = rows.find(r => r.result === 'return' && !r.block_total);
  if (bad) return gateLine(bad);
  const sum = k => rows.reduce((s, r) => s + (r[k] || 0), 0), passed = sum('passed');
  return gateLine({ result: passed ? 'pass' : 'return', blocked: sum('blocked'), others: sum('others'), over: sum('over'), passed, block_total: rows[0].block_total, reason: rows.find(r => r.reason)?.reason || '' });
}

// Số liệu cho văn phòng 3D (không có SĐT)
export async function gateOffice(admin, since) {
  const [rows, cfg] = await Promise.all([
    admin.from('zm_gate_checks').select('profile_id,stage,tool,source,result,total,blocked,others,over,passed,block_total,reason,job_id,created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(300).then(checked),
    admin.from('growth_settings').select('value').eq('key', BLOCK_KEY).maybeSingle().then(checked),
  ]);
  const scans = rows.filter(r => r.stage === 'scan');
  const after = rows.filter(r => r.stage === 'after'), num = k => after.filter(r => r.result === k).length;
  const real = rows.filter(r => ['send', 'file', 'run', 'test', 'manual'].includes(r.stage));           // /gui rồi /xacnhan là một chiến dịch: chỉ đếm lượt chốt
  return { count: cfg?.value?.count || 0, odd: cfg?.value?.odd || 0, at: cfg?.value?.at || null, checks: real.length, removed: real.filter(r => r.stage !== 'manual').reduce((s, r) => s + r.blocked, 0),
    returned: real.filter(r => r.result === 'return').length, alerts: real.filter(r => r.result === 'alert').length, 
    scans: { pass: scans.filter(r => r.result === 'pass').length, redo: scans.filter(r => r.result === 'redo').length, back: scans.filter(r => r.result === 'return').length },
    after: { pass: num('pass'), redo: num('redo'), back: num('return') + num('alert') },
    flow: Object.fromEntries(['lookup', 'assign', 'radar', 'lead'].map(k => { const l = rows.filter(r => r.stage === k); return [k, { n: l.length, pass: l.filter(r => r.result === 'pass').length, redo: l.filter(r => r.result === 'redo').length, back: l.filter(r => ['return', 'alert'].includes(r.result)).length, held: l.reduce((s, r) => s + (k === 'radar' ? 0 : r.others), 0) }]; })),
    recent: rows.slice(0, 40).map(({ job_id, ...r }) => ({ ...r, auto: /^auto-/.test(job_id || '') })), rows: real };
}
