// Kế hoạch theo kỳ (tuần, 2–3 ngày…) do Trưởng phòng / Trưởng Bầy giao: cam kết số, số theo kênh bán, nhiệm vụ khác.
// Tiến độ tự đếm từ HĐ trên dashboard, cùng công thức với Cam kết ngày (js/dailyCommitmentModel.js).
import { validDay } from './dailyReportModel.js';
import { normalNetSales } from './dailyPerformanceModel.js';
import { includeInDashboardReports } from './reportScope.js';
import { salesChannel, SALES_CHANNELS } from './analyticsDetails.js';

export const PLAN_CHANNELS = [...SALES_CHANNELS.filter(c => c !== 'Khác').flatMap(c => c === 'Face Book' ? [c, 'FaceBook Free'] : [c]), 'Khác'];
export const PLAN_KINDS = { sold: 'Bán mới', online: 'Online' };
export const PLAN_MAX_DAYS = 31, PLAN_MAX_TARGETS = 8, PLAN_MAX_N = 999;
const norm = s => String(s || '').trim().toLowerCase();
export const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const planDays = p => Math.round((Date.parse(p.end) - Date.parse(p.start)) / 86400000) + 1;
const weekday = day => (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;          // 0 = thứ Hai
const dm = day => day.slice(8, 10) + '/' + day.slice(5, 7);

// Kỳ chọn nhanh: 2 ngày, 3 ngày (tính từ hôm nay), tuần này, tuần sau (thứ Hai → Chủ nhật).
export function planPeriod(kind, today) {
  if (kind === '2' || kind === '3') return { start: today, end: addDays(today, Number(kind) - 1) };
  const monday = addDays(today, -weekday(today) + (kind === 'next' ? 7 : 0));
  return { start: monday, end: addDays(monday, 6) };
}
export const defaultPeriod = today => weekday(today) >= 5 ? 'next' : 'week';
export const planTitle = p => 'Kế hoạch ' + (planDays(p) === 7 && weekday(p.start) === 0 ? 'tuần' : planDays(p) + ' ngày') + ' ' + (p.start === p.end ? dm(p.start) : dm(p.start) + ' – ' + dm(p.end));
export const planRange = p => p.start === p.end ? dm(p.start) : dm(p.start) + ' → ' + dm(p.end);
export const targetLabel = t => t.channel ? t.channel + (t.kind === 'online' ? ' (Online)' : '') : PLAN_KINDS[t.kind];

const count = (value, label) => { const n = value === '' || value == null ? 0 : Number(value); if (!Number.isInteger(n) || n < 0 || n > PLAN_MAX_N) throw new Error(label + ' phải là số nguyên từ 0 đến ' + PLAN_MAX_N + '.'); return n; };
// by = số riêng của từng người (id → số); không có thì dùng số chung n. assigneeIds: người thật sự nhận kế hoạch.
export function validatePlan(input, body, today, assigneeIds = null) {
  const { start, end } = input || {};
  if (!validDay(start) || !validDay(end)) throw new Error('Chọn ngày bắt đầu và ngày kết thúc kế hoạch.');
  if (end < start) throw new Error('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  if (end < today) throw new Error('Kỳ kế hoạch đã qua, chọn ngày kết thúc từ hôm nay.');
  if (planDays({ start, end }) > PLAN_MAX_DAYS) throw new Error('Kế hoạch tối đa ' + PLAN_MAX_DAYS + ' ngày.');
  if (input.targets != null && (!Array.isArray(input.targets) || input.targets.length > PLAN_MAX_TARGETS)) throw new Error('Tối đa ' + PLAN_MAX_TARGETS + ' chỉ tiêu mỗi kế hoạch.');
  const seen = new Set(), targets = [];
  for (const t of input.targets || []) {
    const channel = t?.channel || '';
    if (!Object.hasOwn(PLAN_KINDS, t?.kind) || (channel && !PLAN_CHANNELS.includes(channel))) throw new Error('Chỉ tiêu kế hoạch không hợp lệ.');
    const label = targetLabel({ kind: t.kind, channel }), n = count(t.n, label), by = {};
    for (const [id, value] of Object.entries(t.by || {})) {
      if (assigneeIds && !assigneeIds.includes(id)) throw new Error('Có số riêng của người không nhận kế hoạch.');
      const own = count(value, label); if (own !== n) by[id] = own;
    }
    if (!n && !Object.values(by).some(Boolean)) continue;
    if (seen.has(t.kind + channel)) throw new Error('"' + label + '" bị chọn trùng.');
    seen.add(t.kind + channel);
    targets.push({ kind: t.kind, channel, n, ...(Object.keys(by).length ? { by } : {}) });
  }
  if (!targets.length && !String(body || '').trim()) throw new Error('Nhập ít nhất một chỉ tiêu hoặc một nhiệm vụ.');
  return { start, end, targets };
}
// Chỉ tiêu của một người (đã thay số riêng, bỏ số 0), không kèm số của người khác.
export const targetsOf = (plan, id) => (plan?.targets || []).map(({ by, ...t }) => ({ ...t, n: by?.[id] ?? t.n })).filter(t => t.n > 0);
export const ownPlan = (plan, id) => plan ? { start: plan.start, end: plan.end, targets: targetsOf(plan, id) } : null;

// Bộ đếm dùng chung cho cả danh sách: lọc HĐ một lần, trả về hàm đếm theo người và kỳ. null = chưa có dữ liệu / không có quyền xem.
export function planCounter({ rows = [], notes = {}, canView = () => true } = {}) {
  const net = rows.filter(r => r.type === 'Internet' && includeInDashboardReports(r)), latest = new Map(), sold = new Map(), online = new Map();
  const put = (map, r) => { const k = norm(r.staff); map.has(k) ? map.get(k).push(r) : map.set(k, [r]); };
  for (const r of net) if (String(r.id || '').trim()) latest.set(String(r.id).trim().toUpperCase(), r);
  normalNetSales(net).forEach(r => put(sold, r)); for (const r of latest.values()) if (r.date) put(online, r);
  return (acc, plan, t) => {
    if (!net.length || !acc || !canView({ staff: acc })) return null;
    const field = t.kind === 'online' ? 'date' : 'created';
    return ((t.kind === 'online' ? online : sold).get(norm(acc)) || []).filter(r => r[field] >= plan.start && r[field] <= plan.end && (!t.channel || salesChannel(r, notes) === t.channel)).length;
  };
}
