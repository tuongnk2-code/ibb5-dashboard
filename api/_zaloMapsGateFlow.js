// 🛡 FTQ AI (bot kiểm duyệt) – CHỐT 5: các quy trình còn lại (anh Tường giao 24/12/2026: FTQ là đơn vị thực thi và kiểm duyệt TẤT CẢ quy trình của hệ thống)
// lookup = tra Google Maps cho DN mới · assign = phân việc cho nhân sự · radar = Radar nhà mới lấy tin · lead = khách để lại số qua link đối tác
// Thiếu → tự làm lại, tối đa 2 lần → vẫn thiếu thì ghi nhận và báo. Nhật ký chỉ lưu SỐ LƯỢNG, không lưu số điện thoại.
import { loadBlocklist, gatePhone } from './_zaloMapsGate.js';
import { recordScan, MAX_REDO } from './_zaloMapsGateScan.js';

const checked = r => { if (r.error) throw r.error; return r.data; };
export const FLOW_STAGES = ['lookup', 'assign', 'radar', 'lead'];
export const flowLog = (admin, r) => recordScan(admin, { tool: 'chot_care', source: 'maps', total: 0, blocked: 0, others: 0, over: 0, passed: 0, block_total: 0, ...r, reason: String(r.reason || '').slice(0, 300) });
export const managerId = async admin => checked(await admin.from('profiles').select('id').eq('role', 'manager'))[0]?.id || null;

// Máy vừa tra xong một lượt Google Maps: đủ DN chưa, có trang nào tải không ra, có số nào nằm trong danh sách chặn
// Bình thường khoảng 1/4 DN không có kết quả nào trên Maps; quá 70% cả lượt là do mạng/Google → tra lại, không ghi nhận "không thấy"
export const lookupOdd = (done, empty) => done >= 10 && empty / done >= 0.7;
export async function lookupCheck(admin, pid, id, cmd, result, deps, { blocklist = loadBlocklist } = {}) {
  const list = cmd.args?.items || [], ids = list.map(i => i.id), n = Number(cmd.args?.redo) || 0;
  if (!ids.length) return '';
  const rows = checked(await admin.from('growth_items').select('id,info').in('id', ids));
  const done = rows.filter(r => r.info?.maps && (!cmd.claimed_at || Date.parse(r.info.maps.at) >= Date.parse(cmd.claimed_at) - 60e3));
  let again = rows.filter(r => !done.includes(r)).map(r => r.id);
  const missing = again.length, empty = done.filter(r => !r.info.maps.found && !r.info.maps.seen), odd = lookupOdd(done.length, empty.length);
  if (odd) for (const r of empty) {                       // kết quả không tin được: bỏ ghi nhận để tra lại, mỗi DN tối đa 2 lần
    const t = Number(r.info.maps_redo) || 0; if (t >= MAX_REDO) continue;
    const { maps: _drop, ...info } = r.info;
    checked(await admin.from('growth_items').update({ info: { ...info, maps_redo: t + 1 } }).eq('id', r.id)); again.push(r.id);
  }
  let hits = 0, total = 0, warn = '';
  const withPhone = done.filter(r => gatePhone(r.info.maps.phone));
  if (withPhone.length) {
    try {
      const block = (await blocklist(admin)).phones; total = block.size;
      for (const r of withPhone) if (block.has(gatePhone(r.info.maps.phone))) {      // số chặn tuyệt đối: không đưa số này cho nhân sự gọi
        checked(await admin.from('growth_items').update({ info: { ...r.info, maps: { ...r.info.maps, phone: null, blocked: true } } }).eq('id', r.id)); hits++;
      }
    } catch (e) { console.error('gate lookup blocklist:', e.message); warn = 'chưa đối chiếu được số chặn, sẽ soát lại lúc phân việc'; }
  }
  const stopped = result?.ok === false, auto = !!cmd.args?.auto, short = again.length;
  const base = { profile_id: pid, stage: 'lookup', job_id: 'lookup-' + id, total: ids.length, blocked: short, others: hits, passed: ids.length - short, block_total: total };
  const why = [missing && `còn ${missing}/${ids.length} DN chưa tra${stopped ? ' (máy dừng giữa chừng: Google hỏi xác minh hoặc máy đang bận)' : ''}`, odd && `${empty.length}/${done.length} DN không tải được kết quả`, warn].filter(Boolean).join('; ');
  if (!short) { await flowLog(admin, { ...base, result: 'pass', over: n, reason: why }); return hits ? `🛡 FTQ AI: đã ẩn ${hits} số nằm trong danh sách chặn.` : ''; }
  if (auto) { await flowLog(admin, { ...base, result: 'redo', over: Math.min(n + 1, MAX_REDO), reason: why }); return ''; }      // ca tự động: lịch 3 phút tự gửi lại đúng phần còn thiếu
  if (!stopped && n < MAX_REDO) {
    checked(await admin.from('zm_commands').insert({ profile_id: pid, chat_id: cmd.chat_id || null, type: 'lookup', args: { items: list.filter(i => again.includes(i.id)), redo: n + 1 } }));
    await flowLog(admin, { ...base, result: 'redo', over: n + 1, reason: why });
    return `🛡 FTQ AI: ${why}. Bot đang cho tra lại (lần ${n + 1}/${MAX_REDO}).`;
  }
  await flowLog(admin, { ...base, result: 'return', over: n, reason: why });
  await deps?.logEvent?.(admin, pid, 'gate', `FTQ AI: tra Google Maps – ${why}`);
  return `🛡 FTQ AI: CHƯA ĐỦ – ${why}. Mở máy, xác minh nếu Google hỏi, rồi bấm tra lại trên dashboard.`;
}

// Trước khi giao DN cho nhân sự: số nằm trong danh sách chặn thì KHÔNG giao. Không đọc được danh sách chặn thì chưa giao DN có SĐT (cùng nguyên tắc với gửi tin).
export async function assignCheck(admin, owner, rows, { blocklist = loadBlocklist } = {}) {
  const base = { profile_id: owner, stage: 'assign', total: rows.length }, phoned = rows.filter(r => gatePhone(r.info?.maps?.phone));
  let block = new Set();
  if (phoned.length) {
    try { block = (await blocklist(admin)).phones; }
    catch (e) { await flowLog(admin, { ...base, result: 'return', reason: e.message }); return { error: `🛡 FTQ AI chưa cho giao: ${e.message}. Thử lại sau ít phút.` }; }
  }
  const held = phoned.filter(r => block.has(gatePhone(r.info.maps.phone))), ok = rows.filter(r => !held.includes(r));
  await flowLog(admin, { ...base, result: ok.length ? 'pass' : 'return', others: held.length, blocked: 0, passed: ok.length, block_total: block.size, reason: held.length ? `giữ lại ${held.length} DN có số nằm trong danh sách chặn` : '' });
  return { ok, held: held.length };
}

// Radar: nguồn tin nào lỗi. fails = số lần liền trước đã thiếu. Trả về { again: true } khi cần đọc lại sớm (30 phút)
export async function radarCheck(admin, { total, failed, found, fails = 0 }, notify) {
  const pid = await managerId(admin); if (!pid) return { again: false };
  const again = failed > 0 && fails < MAX_REDO, result = !failed ? 'pass' : again ? 'redo' : 'return', reason = failed ? `${failed}/${total} nguồn tin không đọc được` : '';
  await flowLog(admin, { profile_id: pid, stage: 'radar', total, blocked: failed, others: found, passed: total - failed, over: failed ? Math.min(fails + 1, MAX_REDO) : fails, result, reason });
  if (result === 'return') await Promise.resolve(notify?.(pid, `🛡 FTQ AI: Radar nhà mới ${reason} sau ${fails} lần đọc lại. Bot thử lại ở lượt 6 giờ tới.`)).catch(() => false);
  return { again };
}

// Khách tự để lại số qua link đối tác: vẫn nhận, nhưng số trong danh sách chặn thì cảnh báo nhân sự hỏi Trưởng phòng trước
export async function leadCheck(admin, owner, phone, { blocklist = loadBlocklist, limit = 5000 } = {}) {
  let hit = false, total = 0, reason = '', timer;
  try {
    const list = await Promise.race([blocklist(admin), new Promise((_, no) => { timer = setTimeout(() => no(Error('đọc danh sách chặn quá lâu')), limit); })]);
    hit = list.phones.has(gatePhone(phone)); total = list.phones.size; if (hit) reason = 'khách trong danh sách chặn tự để lại số';
  } catch (e) { reason = 'chưa đối chiếu được số chặn: ' + e.message; } finally { clearTimeout(timer); }
  await flowLog(admin, { profile_id: owner, stage: 'lead', source: 'import', total: 1, others: hit ? 1 : 0, passed: hit ? 0 : 1, block_total: total, result: reason ? 'alert' : 'pass', reason });
  return hit ? '\n⚠️ FTQ AI: số này đang nằm trong DANH SÁCH CHẶN. Hỏi Trưởng phòng trước khi liên hệ.' : '';
}
