// Bộ chẩn đoán cho Bản tin sáng: nhìn theo chặng ngắn (4 ngày làm việc gần nhất) và 7 ngày,
// tìm điểm nghẽn (bán, lên Online, hủy) rồi chọn hành động tương ứng, kèm gợi ý kênh bán thực tế.
// Mọi hàm ở đây là hàm thuần: chỉ đọc số liệu đưa vào, không gọi mạng, không ghi dữ liệu.

export const WINDOW_DAYS = 4;          // chặng ngắn để nhận định (ngày làm việc, bỏ Chủ nhật)
export const ALERT_RATIO = 0.4;        // Online trong chặng dưới 40% số cần → báo động
export const WATCH_RATIO = 0.8;        // dưới 80% → cần theo dõi
export const ZERO_STREAK = 3;          // 0 Online liên tiếp từng ấy ngày làm việc → báo động
export const ESCALATE_DAYS = 3;        // báo động liên tiếp từng ấy ngày → chuyển Trưởng phòng
export const CHANNEL_LOOKBACK = 45;    // xét chất lượng kênh trên HĐ tạo trong 45 ngày
export const CHANNEL_MATURE = 7;       // chỉ chấm tỷ lệ hủy/Online cho HĐ đã tạo đủ 7 ngày

const DAY = 86400000;
export const shiftDay = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const isSunday = day => new Date(day + 'T12:00:00Z').getUTCDay() === 0;
export const showDay = day => day.slice(8, 10) + '/' + day.slice(5, 7);
const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : null;
const sum = a => a.reduce((s, x) => s + x, 0);
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

// n ngày làm việc gần nhất, kết thúc tại `end` (tính cả `end` nếu không phải Chủ nhật), xếp tăng dần.
export function workingDays(end, n = WINDOW_DAYS) {
  const out = [];
  for (let d = end; out.length < n; d = shiftDay(d, -1)) if (!isSunday(d)) out.unshift(d);
  return out;
}
const dayValue = (p, day, key) => Number(p.days?.[day]?.[key]) || 0;

// Số Online/ngày cần từ nay tới cuối tháng để đạt cam kết cá nhân.
export const needPerDay = (p, input) => p.goal > 0 && input.remaining > 0 ? Math.max(0, p.goal - p.online) / input.remaining : null;

function windowStats(p, days) {
  const sold = days.map(d => dayValue(p, d, 'sold')), online = days.map(d => dayValue(p, d, 'online'));
  let zero = 0; for (let i = online.length - 1; i >= 0 && online[i] === 0; i--) zero++;
  return { days, sold, online, soldSum: sum(sold), onlineSum: sum(online), zeroStreak: zero };
}
function alertOf(stats, need) {
  if (need === null || need <= 0) return false;
  const want = Math.max(1, need * stats.days.length);
  return stats.onlineSum / want < ALERT_RATIO || stats.zeroStreak >= ZERO_STREAK;
}

// ---- Kênh bán ----
const CHANNEL_PLAYBOOK = [
  ['dai ly', 'Đại Lý', 'Mỗi ngày nhắn hoặc ghé 2–3 đối tác giới thiệu (thợ điện nước, môi giới nhà, chủ trọ, cửa hàng điện thoại). Nói rõ hoa hồng và báo lại kết quả cho đối tác sau khi lắp.'],
  ['kh cu', 'KH Cũ', 'Gọi 10 khách cũ đã lắp ổn định: hỏi thăm chất lượng, xin giới thiệu người quen, chào thêm Camera hoặc Wi-Fi Mesh.'],
  ['thi truong', 'Thị Trường', 'Đi một buổi ở khu trọ, khu dân cư mới hoặc dãy cửa hàng đang có hạ tầng. Mang theo lịch lắp để chốt ngày lắp ngay tại chỗ.'],
  ['top zalo', 'Top ZaLo', 'Lọc danh sách Zalo theo khu vực có hạ tầng. Khách trả lời thì gọi điện xác nhận nhu cầu trước khi lên HĐ.'],
  ['facebook ads', 'FaceBook ADS', 'Gọi lại khách để lại thông tin trong vòng 15 phút. Xác nhận địa chỉ, người quyết định và ngày lắp trước khi lên HĐ.'],
  ['to dan', 'Tờ Dán', 'Dán tờ rơi ở khu trọ và bảng tin chung cư mới, ghi số điện thoại riêng để theo dõi khách gọi về.'],
  ['web', 'Web', 'Gọi lại khách đăng ký qua web trong ngày, chốt luôn ngày lắp.'],
];
const playbookOf = channel => CHANNEL_PLAYBOOK.find(([key]) => norm(channel) === key);
const UNKNOWN = new Set(['', 'chua cap nhat', 'ibb', 'khac']);

// Thống kê kênh từ danh sách HĐ (deals: {created, channel, cancelled, online, onlineDate}).
// onlineN: HĐ đã Online và không hủy; onl7/onlPrev7: HĐ (không hủy) có ngày Online trong 7 ngày gần nhất / 7 ngày trước đó.
export function channelStats(deals, asOf) {
  const matureEnd = shiftDay(asOf, -CHANNEL_MATURE), from7 = shiftDay(asOf, -6), from14 = shiftDay(asOf, -13);
  const map = new Map();
  for (const d of deals || []) {
    const name = String(d.channel || '').trim() || 'Chưa cập nhật';
    const c = map.get(name) || { channel: name, created: 0, mature: 0, cancelled: 0, online: 0, last7: 0, prev7: 0, cancelledAll: 0, onlineN: 0, onl7: 0, onlPrev7: 0 };
    c.created++;
    if (d.cancelled) c.cancelledAll++;
    if (d.online && !d.cancelled) {
      c.onlineN++;
      const od = d.onlineDate || '';
      if (od >= from7 && od <= asOf) c.onl7++;
      else if (od >= from14 && od < from7) c.onlPrev7++;
    }
    if (d.created <= matureEnd) { c.mature++; if (d.cancelled) c.cancelled++; if (d.online) c.online++; }
    if (!d.cancelled && d.created >= from7) c.last7++;
    else if (!d.cancelled && d.created >= from14 && d.created < from7) c.prev7++;
    map.set(name, c);
  }
  // Chấm kênh so với mặt bằng chung của nhóm: tốt khi hủy thấp hơn trung bình ít nhất 5 điểm và lên Online không kém;
  // rủi ro khi hủy từ 40% hoặc cao hơn trung bình từ 15 điểm.
  const all = [...map.values()], mature = all.reduce((s, c) => s + c.mature, 0);
  const avgCancel = pct(all.reduce((s, c) => s + c.cancelled, 0), mature) ?? 0, avgOnline = pct(all.reduce((s, c) => s + c.online, 0), mature) ?? 0;
  return all.map(c => {
    const cancelRate = pct(c.cancelled, c.mature), onlineRate = pct(c.online, c.mature);
    const quality = c.mature < 8 ? 'it' : cancelRate >= 40 || cancelRate >= avgCancel + 15 ? 'rui_ro' : cancelRate <= avgCancel - 5 && onlineRate >= avgOnline ? 'tot' : 'tb';
    return { ...c, cancelRate, onlineRate, quality, avgCancel };
  }).sort((a, b) => b.created - a.created);
}
// Kênh nhân sự chủ động làm được (không tính kênh khách tự tìm đến như Web).
const ACTIVE = new Set(['dai ly', 'kh cu', 'thi truong', 'top zalo', 'facebook ads', 'to dan']);
export const isActiveChannel = channel => ACTIVE.has(norm(channel));

// Gợi ý kênh cho một nhân sự, dựa trên kênh của chính họ và kênh chất lượng của phòng.
export function channelPicks(p, deptChannels, status, asOf) {
  const mine = channelStats(p.deals, asOf);
  const known = mine.filter(c => !UNKNOWN.has(norm(c.channel)));
  const risky = known.filter(c => c.created >= 3 && pct(c.cancelledAll, c.created) >= 40).sort((a, b) => b.cancelledAll - a.cancelledAll)[0];
  const best = known.filter(c => c.created >= 3 && pct(c.cancelledAll, c.created) <= 20).sort((a, b) => (b.created - b.cancelledAll) - (a.created - a.cancelledAll))[0];
  let pick = null;
  if (status === 'thieu_dau_vao' || status === 'cham' || status === 'duoi_chuan_ban' || !best) {
    const total = mine.reduce((s, c) => s + c.created, 0) || 1;
    const usable = (deptChannels || []).filter(c => c.quality === 'tot' && isActiveChannel(c.channel) && playbookOf(c.channel));
    const tryNext = usable.filter(c => (mine.find(m => norm(m.channel) === norm(c.channel))?.created || 0) / total < 0.15).sort((a, b) => a.cancelRate - b.cancelRate)[0];
    pick = tryNext || usable.filter(c => norm(c.channel) !== norm(best?.channel)).sort((a, b) => a.cancelRate - b.cancelRate)[0] || null;
  }
  return { risky, best, pick };
}
export function channelAdvice(p, deptChannels, status, asOf) {
  const { risky, best, pick } = channelPicks(p, deptChannels, status, asOf);
  const lines = [];
  if (risky) lines.push(`${risky.channel}: ${risky.created} HĐ thì hủy ${risky.cancelledAll}. Trước khi lên HĐ phải gọi xác nhận người quyết định, nhu cầu thật và ngày lắp cụ thể.`);
  if (best) lines.push(`Kênh ra HĐ tốt nhất của bạn: ${best.channel} (${best.created - best.cancelledAll}/${best.created} HĐ giữ được). Giữ hoạt động kênh này mỗi ngày.`);
  if (status === 'thieu_dau_vao' || status === 'cham' || !best) {
    if (pick) lines.push(`Thêm kênh ${pick.channel} (cả phòng hủy ${pick.cancelRate}%, ${pick.onlineRate}% đã Online): ${playbookOf(pick.channel)[2]}`);
  }
  return lines.slice(0, 3);
}

// ---- Mục tiêu bán mỗi ngày: thâm niên + lịch sử của chính nhân sự ----
// Chuẩn sàn theo thâm niên (yêu cầu của Trưởng phòng 17/12/2026): 13+ tháng bán 2 HĐ/ngày, dưới 13 tháng 1 HĐ/ngày.
// Người đã từng bán cao hơn chuẩn thì mục tiêu nâng lên: lịch sử trung bình 2 HĐ/ngày thì mục tiêu 3.
// Lịch sử = trung bình HĐ bán (tình trạng bình thường) mỗi ngày làm việc của 2 tháng trước, tháng trước và 10 ngày làm việc trước chặng.
export const HISTORY_DAYS = 10;
export const tenureBase = tenure => {
  const t = String(tenure ?? '').trim();
  if (!t) return null;
  return /^13\s*\+/.test(t) ? 2 : 1;
};
const monthDays = (month, asOf) => {
  const out = [], [y, m] = month.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= last; d++) { const day = `${month}-${String(d).padStart(2, '0')}`; if (day <= asOf && new Date(day + 'T12:00:00Z').getUTCDay() !== 0) out.push(day); }
  return out;
};
const shiftMonth = (month, n) => { const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export function salesHistory(p, input) {
  const month = input.asOf.slice(0, 7), windowStart = workingDays(input.asOf)[0];
  const periods = [
    { key: 'm2', label: 'T' + +shiftMonth(month, -2).slice(5), days: monthDays(shiftMonth(month, -2), input.asOf) },
    { key: 'm1', label: 'T' + +shiftMonth(month, -1).slice(5), days: monthDays(shiftMonth(month, -1), input.asOf) },
    { key: 'd10', label: HISTORY_DAYS + ' ngày trước', days: workingDays(shiftDay(windowStart, -1), HISTORY_DAYS) }
  ].filter(x => x.days.length && (!input.historyFrom || x.days[0] >= input.historyFrom));
  // Cộng cả HĐ bán ngày Chủ nhật trong giai đoạn, chia cho số ngày làm việc (bỏ Chủ nhật).
  periods.forEach(x => { const from = x.days[0], to = x.days[x.days.length - 1]; x.sold = sum(Object.entries(p.days || {}).filter(([d]) => d >= from && d <= to).map(([, v]) => v.sold || 0)); x.avg = Math.round(x.sold / x.days.length * 10) / 10; });
  const avg = periods.length ? Math.round(periods.reduce((a, x) => a + x.sold / x.days.length, 0) / periods.length * 10) / 10 : null;
  return { periods, avg };
}
export function salesTarget(p, input) {
  const base = tenureBase(p.tenure), hist = salesHistory(p, input);
  const fromHistory = hist.avg && hist.avg >= 1 ? Math.floor(hist.avg) + 1 : 0;
  if (!base && !fromHistory) return null;
  const perDay = Math.max(base || 0, fromHistory);
  const label = fromHistory > (base || 0) ? `lịch sử của bạn TB ${hist.avg} HĐ/ngày` : base === 2 ? 'thâm niên 13+ tháng' : 'thâm niên dưới 13 tháng';
  return { perDay, base, hist, label };
}

// ---- Chẩn đoán từng nhân sự ----
const STATUS_LABEL = { tot: 'Đạt nhịp', dang_len: 'Đang lên', cham: 'Hơi chậm', ton_u: 'Có bán, không lên Online', thieu_dau_vao: 'Thiếu đầu vào', duoi_chuan_ban: 'Bán dưới chuẩn', no_goal: 'Chưa có cam kết' };
export const statusLabel = s => STATUS_LABEL[s] || s;

export function diagnosePerson(p, input) {
  const need = needPerDay(p, input), days = workingDays(input.asOf), stats = windowStats(p, days);
  const before = windowStats(p, workingDays(shiftDay(days[0], -1)));
  const want = need === null ? null : Math.max(1, Math.round(need * days.length * 10) / 10);
  const ratio = want ? stats.onlineSum / want : null;
  const alert = alertOf(stats, need);
  // Báo động liên tiếp: xét lại cùng quy tắc tại các ngày làm việc trước đó.
  let streak = 0;
  for (const end of workingDays(input.asOf, ESCALATE_DAYS).reverse()) { if (alertOf(windowStats(p, workingDays(end)), need)) streak++; else break; }
  const cancelRate = pct(p.cancel || 0, p.created || 0), highCancel = (p.cancel || 0) >= 3 && cancelRate >= 25;
  // Mục tiêu bán ngày (thâm niên + lịch sử), xét từng ngày: dưới mục tiêu khi tối đa 1 ngày đạt chuẩn, hoặc tổng bán dưới 75% chuẩn của chặng.
  const std = salesTarget(p, input), daysMet = std ? stats.sold.filter(s => s >= std.perDay).length : null;
  const salesBelow = !!std && (daysMet <= 1 || stats.soldSum < std.perDay * days.length * 0.75);
  // So với chính mình: chặng 4 ngày so với lịch sử → mới tụt hay thấp kéo dài.
  const winAvg = Math.round(stats.soldSum / days.length * 10) / 10, histAvg = std?.hist.avg ?? null;
  const trend = histAvg === null ? null : winAvg <= histAvg * 0.7 ? 'tut' : winAvg >= histAvg * 1.3 && winAvg - histAvg >= 0.5 ? 'tang' : 'giu';
  const chronicLow = !!std && histAvg !== null && std.base !== null && histAvg < std.base * 0.75;
  let status;
  if (need === null) status = salesBelow ? 'duoi_chuan_ban' : 'no_goal';
  else if (alert) status = stats.soldSum >= want * WATCH_RATIO && !salesBelow ? 'ton_u' : 'thieu_dau_vao';
  else if (salesBelow) status = 'duoi_chuan_ban';
  else if (stats.onlineSum - before.onlineSum >= 2 && ratio < 1) status = 'dang_len';
  else if (ratio < WATCH_RATIO) status = 'cham';
  else status = 'tot';
  return { acc: p.acc, team: p.team, need, want, ratio, stats, before, alert, streak, escalate: alert && streak >= ESCALATE_DAYS,
    status, highCancel, cancelRate, improved: stats.onlineSum - before.onlineSum, std, daysMet, salesBelow, winAvg, histAvg, trend, chronicLow };
}

// Xem từng ngày của chặng: mỗi ngày bán bao nhiêu so với chuẩn, Online bao nhiêu so với nhịp cần.
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export function dailyLines(d) {
  const onlineNeed = d.need ? Math.max(1, Math.round(d.need)) : null;
  return d.stats.days.map((day, i) => {
    const sold = d.stats.sold[i], online = d.stats.online[i];
    const soldPart = d.std ? `bán ${sold}/${d.std.perDay} ${sold >= d.std.perDay ? '✓' : '✗'}` : `bán ${sold}`;
    const onlinePart = onlineNeed ? `Online ${online}/${onlineNeed} ${online >= onlineNeed ? '✓' : '✗'}` : `Online ${online}`;
    return `${showDay(day)} (${WEEKDAY[new Date(day + 'T12:00:00Z').getUTCDay()]}): ${soldPart} · ${onlinePart}`;
  });
}
export const needsDailyView = d => ['ton_u', 'thieu_dau_vao', 'duoi_chuan_ban', 'cham'].includes(d.status);

export const stripText = values => values.join('·') + ' = ' + sum(values);
export function personLine(d, { team = false } = {}) {
  const ratio = d.want ? ` (${d.stats.onlineSum}/${Math.round(d.want)} cần, ${Math.round(d.ratio * 100)}%)` : '';
  const flags = [];
  if (d.std) flags.push(`mục tiêu bán ${d.std.perDay}/ngày: đạt ${d.daysMet}/${d.stats.days.length} ngày${d.histAvg !== null ? ', lịch sử TB ' + d.histAvg + (d.trend === 'tut' ? ' → đang tụt' : d.chronicLow ? ' → thấp kéo dài' : '') : ''}`);
  if (d.stats.zeroStreak >= ZERO_STREAK) flags.push(`0 Online ${d.stats.zeroStreak} ngày liền`);
  if (d.highCancel) flags.push(`hủy ${d.cancelRate}%`);
  if (d.escalate) flags.push(`báo động ${d.streak} ngày liền`);
  return `${d.acc}${team ? ' (B' + d.team + ')' : ''} · bán ${stripText(d.stats.sold)} · Online ${stripText(d.stats.online)}${ratio}${flags.length ? ' · ' + flags.join(', ') : ''}`;
}

// ---- Danh sách HĐ cần xử lý từ pendingList ----
const SLOT_ORDER = ['8h - 10h', '10h - 12h', '13h30 - 15h30', '15h30 - 17h30'];
const slotRank = s => { const i = SLOT_ORDER.indexOf(String(s || '').trim()); return i < 0 ? 9 : i; };
const age = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
export function pendingWork(p, input) {
  const today = shiftDay(input.asOf, 1), weekEnd = shiftDay(today, 6), list = p.pendingList || [];
  const dated = x => /^\d{4}-\d{2}-\d{2}$/.test(x.expected || '');
  const expectedCancel = x => norm(x.result) === 'du kien huy';
  const cancelAsked = x => norm(x.result) === 'huy';
  return {
    today: list.filter(x => x.expected === today).sort((a, b) => slotRank(a.timeSlot) - slotRank(b.timeSlot)),
    overdue: list.filter(x => dated(x) && x.expected < today),
    stuck: list.filter(x => expectedCancel(x) || cancelAsked(x) || (dated(x) && x.expected < today)),
    week: list.filter(x => dated(x) && x.expected > today && x.expected <= weekEnd).sort((a, b) => a.expected.localeCompare(b.expected)),
    far: list.filter(x => dated(x) && x.expected > shiftDay(today, 7)),
    noDate: list.filter(x => !dated(x)),
    describe: x => x.id + (x.timeSlot ? ' (' + x.timeSlot.replace(/\s/g, '') + ')' : '') + (expectedCancel(x) ? ' [Dự Kiến Hủy]' : ''),
    stuckText: x => x.id + (dated(x) && x.expected < today ? ' hẹn ' + showDay(x.expected) + ', quá ' + age(x.expected, today) + ' ngày' : '') + (x.created ? ' · tạo ' + age(x.created, today) + ' ngày' : '') + (expectedCancel(x) ? ' · Dự Kiến Hủy' : cancelAsked(x) ? ' · đã báo Hủy, chờ duyệt' : ''),
  };
}

// ---- Chẩn đoán toàn phòng / bầy: chọn điểm nghẽn chính ----
export function groupTrend(people, asOf) {
  const last = [], prev = [];
  for (let i = 0; i < 7; i++) { last.push(shiftDay(asOf, -i)); prev.push(shiftDay(asOf, -7 - i)); }
  const tot = (days, key) => sum(people.flatMap(p => days.map(d => dayValue(p, d, key))));
  return { sold7: tot(last, 'sold'), soldPrev7: tot(prev, 'sold'), online7: tot(last, 'online'), onlinePrev7: tot(prev, 'online') };
}
export function bottleneck(trend, { cancelRate = null } = {}) {
  const change = (a, b) => b > 0 ? (a - b) / b : 0;
  const s = change(trend.sold7, trend.soldPrev7), o = change(trend.online7, trend.onlinePrev7);
  // Bán giữ hoặc tăng nhưng Online giảm, hoặc bán tăng rõ mà Online không theo kịp.
  if ((s >= -0.05 && o <= -0.1) || (s >= 0.1 && o < 0.05 && s - o >= 0.15)) return 'len_online';
  if (s <= -0.1) return 'dau_vao';
  if (cancelRate !== null && cancelRate >= 25) return 'huy';
  return o >= 0.1 ? 'dang_tang' : 'on_dinh';
}
export const BOTTLENECK_TEXT = {
  len_online: 'Chỗ nghẽn là khâu đưa HĐ lên Online: bán vẫn giữ hoặc tăng nhưng Online không theo kịp. Ưu tiên giữ lịch hẹn và xử lý HĐ treo trước khi đẩy bán mới.',
  dau_vao: 'Chỗ nghẽn là đầu vào: bán mới đang giảm. Ưu tiên giao chỉ tiêu tiếp cận theo kênh có chất lượng, rồi mới tới rà HĐ tồn.',
  huy: 'Chỗ nghẽn là tỷ lệ hủy cao: HĐ bán ra bị rơi nhiều. Siết bước xác nhận khách trước khi lên HĐ.',
  dang_tang: 'Online đang tăng so với 7 ngày trước. Giữ nhịp: lịch hẹn mỗi ngày và bán mới đều.',
  on_dinh: 'Bán và Online đi ngang so với 7 ngày trước. Muốn tăng tốc cần thêm đầu vào ở kênh chất lượng và kéo sớm các HĐ hẹn xa.',
};
export const trendText = t => {
  const arrow = (a, b) => `${b} → ${a}${b > 0 ? ' (' + (a >= b ? '+' : '') + Math.round((a - b) / b * 100) + '%)' : ''}`;
  return `7 ngày qua so với 7 ngày trước: bán ${arrow(t.sold7, t.soldPrev7)} · Online ${arrow(t.online7, t.onlinePrev7)}`;
};

// Dòng lịch sử: TB bán/ngày từng giai đoạn so với chặng 4 ngày, kèm nhận định mới tụt hay thấp kéo dài.
export function historyLine(d) {
  if (!d.std || !d.std.hist.periods.length) return '';
  const parts = d.std.hist.periods.map(x => `${x.label} ${x.avg}`).concat(`${WINDOW_DAYS} ngày gần nhất ${d.winAvg}`);
  const verdict = d.trend === 'tut' ? (d.chronicLow ? 'vốn đã thấp nay còn tụt thêm' : 'đang tụt so với chính mình, cần hỏi nguyên nhân cụ thể (khách, kênh, việc riêng)')
    : d.chronicLow ? `thấp kéo dài dưới chuẩn thâm niên ${d.std.base}/ngày, cần kèm cách làm từ đầu (kênh, kịch bản, lịch tiếp cận) chứ không chỉ nhắc số`
    : d.trend === 'tang' ? 'đang tăng so với chính mình' : 'giữ mức như trước';
  return `Bán TB/ngày: ${parts.join(' · ')} → ${verdict}. Mục tiêu ${d.std.perDay} HĐ/ngày (${d.std.label}).`;
}

// ---- Kèm từng người: góc nhìn của Trưởng phòng / Trưởng bầy ----
// Ghép các yếu tố (bán so với mục tiêu ngày và lịch sử, lên Online, HĐ treo, hủy, kênh) thành: vấn đề chính → việc làm hôm nay.
export const needsCoaching = d => ['ton_u', 'thieu_dau_vao', 'duoi_chuan_ban', 'cham'].includes(d.status) || d.escalate || d.highCancel;
export function coachLine(d, p, input, deptChannels, { role = 'tp', team = false, ctx = { slots: 2 } } = {}) {
  const w = pendingWork(p, input), { risky, best, pick } = channelPicks(p, deptChannels, d.status, input.asOf);
  const me = role === 'tp' ? 'TP' : 'TB';
  const head = `${d.escalate ? '⚑ ' : ''}${d.acc}${team ? ' (B' + d.team + ')' : ''}`;
  const nums = `bán ${d.stats.sold.join('·')}${d.std ? ' (mục tiêu ' + d.std.perDay + '/ngày, đạt ' + d.daysMet + '/' + d.stats.days.length + ')' : ''} · Online ${d.stats.online.join('·')}${d.want ? ' (' + d.stats.onlineSum + '/' + Math.round(d.want) + ' cần)' : ''}`;
  const issues = [], acts = [];
  const ids = list => list.slice(0, 3).map(t => t.id).join(', ') + (list.length > 3 ? '…' : '');
  // 1) Chuyển đổi: có bán nhưng không lên Online → chỉ ra đúng HĐ cần xử lý.
  if (d.status === 'ton_u' || (d.ratio !== null && d.ratio < WATCH_RATIO && !d.salesBelow && d.status !== 'thieu_dau_vao')) {
    const fix = [...new Set([...w.stuck, ...w.overdue, ...w.noDate])];
    issues.push('bán được nhưng không lên Online');
    if (fix.length) acts.push(`ngồi cùng rà ${fix.length} HĐ treo/quá hẹn/chưa hẹn (${ids(fix)}) trước 10h, HĐ không cứu được thì hủy sớm`);
    if (w.today.length) acts.push(`giữ ${w.today.length} HĐ hẹn hôm nay (${ids(w.today)})`);
    if (w.far.length) acts.push(`xin khách lắp sớm ${w.far.length} HĐ hẹn xa (${ids(w.far)})`);
    if (!fix.length && !w.today.length && !w.far.length) acts.push('HĐ vừa bán chưa có lịch lắp: hẹn ngày cụ thể với khách');
  }
  // 2) Đầu vào: bán dưới mục tiêu ngày; tách mới tụt / thấp kéo dài / đang khá lên / không đều.
  if (d.salesBelow || d.status === 'thieu_dau_vao') {
    const mine = channelStats(p.deals, input.asOf).filter(c => c.created), all = mine.reduce((x, c) => x + c.created, 0), top = mine[0];
    const oneChannel = all >= 5 && top && top.created / all >= 0.7;
    if (d.trend === 'tut' && !d.chronicLow) { issues.push(`bán mới tụt (TB ${d.histAvg} → ${d.winAvg}/ngày)`); acts.push('hỏi 1-1 nguyên nhân (nguồn khách, kênh, việc riêng), chốt lịch tiếp cận hôm nay'); }
    else if (d.chronicLow && d.winAvg >= d.histAvg + 0.3 && d.winAvg >= d.std.base * 0.6) { issues.push(`bán khá lên (TB ${d.histAvg} → ${d.winAvg}/ngày) nhưng chưa đạt ${d.std.perDay}`); acts.push(`ghi nhận để giữ đà, nâng dần lên ${d.std.perDay}/ngày`); }
    else if (d.chronicLow) {
      issues.push(`bán thấp kéo dài (TB ${d.histAvg}/ngày, chuẩn ${d.std.base})`);
      if (ctx.slots > 0) { ctx.slots--; acts.push(`kèm sát: đi cùng 1 buổi hoặc nghe 3 cuộc gọi, sửa kịch bản`); }
      else acts.push('giao ≥10 cuộc tiếp cận mỗi ngày, xem lại danh sách cuối ngày');
    } else { issues.push(`bán không đều (${d.stats.sold.join('·')})`); acts.push(`giao ${d.std ? d.std.perDay : 1} HĐ/ngày, kiểm tra 12h và 17h30`); }
    if (oneChannel) issues.push(`phụ thuộc 1 kênh ${top.channel} (${Math.round(top.created / all * 100)}% HĐ)`);
    if (pick) acts.push(`mở kênh ${pick.channel}, giao số tiếp cận cụ thể (phòng hủy ${pick.cancelRate}%)`);
    else if (best) acts.push(`dồn thêm thời gian cho ${best.channel}, kênh giữ HĐ tốt nhất`);
  }
  // 3) Chất lượng HĐ: hủy cao.
  if (d.highCancel) { issues.push(`hủy ${d.cancelRate}%${risky ? ', nhiều nhất ở ' + risky.channel : ''}`); acts.push('duyệt trước HĐ mới (người quyết định, nhu cầu, ngày lắp)'); }
  if (!issues.length) { issues.push('Online hơi chậm so với nhịp cần'); acts.push('kéo sớm HĐ hẹn xa, giữ lịch hẹn hôm nay'); }
  if (d.escalate) acts.push(role === 'tp' ? `gặp 1-1 chốt kế hoạch tuần có số (báo động ${d.streak} ngày liền)` : 'báo TP để gặp 1-1');
  return `${head} · ${nums} → ${issues.join('; ')} → ${me}: ${acts.join('; ')}.`;
}
