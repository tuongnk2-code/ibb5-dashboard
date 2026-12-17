// Bản tin sáng: nhận định theo chặng ngắn (4 ngày làm việc gần nhất và 7 ngày) từ số liệu đã chốt hôm trước,
// tìm điểm nghẽn (bán, lên Online, hủy) rồi đưa hành động có tên người, mã HĐ và cách đo.
// Trưởng phòng nhận lúc 08:45; trưởng bầy và nhân viên nhận lúc 07:45.
import { workingDays, diagnosePerson, personLine, statusLabel, pendingWork, channelStats, channelAdvice, groupTrend, bottleneck,
  BOTTLENECK_TEXT, trendText, showDay as dm, shiftDay, stripText, isActiveChannel, dailyLines, needsDailyView, WINDOW_DAYS, ESCALATE_DAYS } from './briefInsightModel.js';

export const MORNING_BRIEF_TIME = '08:45';
export const STAFF_BRIEF_TIME = '07:45';
export const briefTimeFor = role => role === 'manager' ? MORNING_BRIEF_TIME : STAFF_BRIEF_TIME;
export const LATE_FEE_TRACKER = 'dng.hoantb6';

const vnParts = now => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]));

// Trả về ngày cần gửi (YYYY-MM-DD giờ VN) khi đã tới giờ gửi và hôm nay chưa gửi; ngược lại null.
export function morningBriefDue(now, lastSentDay, time = MORNING_BRIEF_TIME) {
  const p = vnParts(now), day = p.year + '-' + p.month + '-' + p.day;
  return p.hour + ':' + p.minute >= time && lastSentDay !== day ? day : null;
}

// Bản tin luôn dùng dữ liệu mới nhất lúc gửi: nếu tệp dữ liệu HĐ được cập nhật sau khi bản tin
// trong ngày đã tạo (và còn trước 12:00 giờ VN), bản tin được tổng hợp lại theo dữ liệu mới.
export function briefNeedsRefresh(record, dataAt, now = new Date()) {
  if (!record?.dataAt || !Number.isFinite(Date.parse(dataAt)) || Date.parse(dataAt) <= Date.parse(record.dataAt)) return false;
  const p = vnParts(now);
  return record.day === p.year + '-' + p.month + '-' + p.day && p.hour + ':' + p.minute < '12:00';
}
export const briefDataTime = dataAt => { if (!Number.isFinite(Date.parse(dataAt))) return ''; const p = vnParts(new Date(dataAt)); return p.hour + ':' + p.minute + ' ' + p.day + '/' + p.month; };

const pct = (a, b) => b > 0 ? Math.round(a / b * 100) : null;
const show = day => day.split('-').reverse().join('/');
const money = n => n.toLocaleString('vi-VN') + 'đ';
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const total = (rows, key) => rows.reduce((s, p) => s + (Number(p[key]) || 0), 0);
const accs = list => list.map(d => d.acc).join(', ');
const windowLabel = asOf => workingDays(asOf).map(d => d.slice(8, 10)).join(', ') + '/' + asOf.slice(5, 7);
const countBy = (items, max = 3) => items.filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, max).map(x => x.acc + ' ' + x.n).join(', ');

// Dòng thống kê kênh và kết luận kênh cho một nhóm nhân sự.
function channelSection(people, asOf, title) {
  const channels = channelStats(people.flatMap(p => p.deals || []), asOf), shown = channels.filter(c => c.mature >= 8).slice(0, 6);
  if (!shown.length) return { channels, section: null };
  const lines = shown.map(c => {
    const tag = c.quality === 'tot' ? ' → chất lượng tốt' : c.quality === 'rui_ro' ? ' → rủi ro hủy' : '';
    return `${c.channel}: ${c.created} HĐ · hủy ${c.cancelRate}% · đã Online ${c.onlineRate}% · bán 7 ngày ${c.prev7} → ${c.last7}${tag}`;
  });
  const good = shown.filter(c => c.quality === 'tot' && isActiveChannel(c.channel)).map(c => c.channel);
  if (good.length) lines.push(`Nên dồn lực: ${good.join(', ')} (hủy thấp hơn mức chung ${shown[0].avgCancel}%, lên Online tốt hơn). Giao chỉ tiêu tiếp cận cụ thể mỗi ngày cho các kênh này.`);
  shown.filter(c => c.quality === 'rui_ro' && isActiveChannel(c.channel)).forEach(c => {
    const who = countBy(people.map(p => ({ acc: p.acc, n: (p.deals || []).filter(d => same(d.channel, c.channel)).length })));
    lines.push(`${c.channel} hủy ${c.cancelRate}%: bắt buộc gọi xác nhận người quyết định và ngày lắp trước khi lên HĐ${who ? ' (nhiều HĐ nhất: ' + who + ')' : ''}.`);
  });
  shown.filter(c => isActiveChannel(c.channel) && c.prev7 >= 5 && c.last7 < c.prev7 * 0.8).forEach(c => lines.push(`${c.channel} đang giảm (${c.prev7} → ${c.last7} HĐ/7 ngày): kiểm tra nguồn khách và tài khoản/công cụ đang chạy kênh này.`));
  return { channels, section: { title: `${title} (HĐ tạo ${CHANNEL_DAYS} ngày; tỷ lệ tính trên HĐ đủ 7 ngày)`, lines } };
}
const CHANNEL_DAYS = 45;

// Hành động cho một nhóm (phòng hoặc bầy), sắp theo điểm nghẽn hôm nay.
function groupActions(diags, people, input, key, { lead = false } = {}) {
  const work = people.map(p => ({ p, w: pendingWork(p, input) }));
  const today = work.flatMap(x => x.w.today.map(t => ({ acc: x.p.acc, t }))), stuck = work.flatMap(x => x.w.stuck.map(t => ({ acc: x.p.acc, t, w: x.w })));
  const far = work.flatMap(x => x.w.far.map(t => ({ acc: x.p.acc, t })));
  const acts = {};
  if (today.length) acts.today = `Đưa ${today.length} HĐ hẹn hôm nay lên Online: ${lead ? 'gọi' : 'trưởng bầy gọi'} xác nhận khách và kỹ thuật trước 9h (nhiều nhất: ${countBy(work.map(x => ({ acc: x.p.acc, n: x.w.today.length })))}). Đo cuối ngày: ≥${Math.ceil(today.length * 0.8)}/${today.length} lên Online.`;
  if (stuck.length) acts.stuck = `Chốt cứu hay hủy trước 12h ${stuck.length} HĐ treo (quá hẹn, Dự Kiến Hủy hoặc đã báo Hủy): ` + Object.entries(stuck.reduce((m, x) => ((m[x.acc] ||= []).push(lead ? x.w.stuckText(x.t) : x.t.id), m), {})).map(([a, l]) => lead ? a + ': ' + l.slice(0, 3).join('; ') : a + ' ' + l.length + ' (' + l.slice(0, 3).join(', ') + ')').join(' · ');
  if (far.length) acts.far = `Kéo sớm ${far.length} HĐ hẹn sau ${dm(shiftDay(input.asOf, 8))}: gọi khách xin lắp sớm hơn (${countBy(work.map(x => ({ acc: x.p.acc, n: x.w.far.length })))}).`;
  const tonU = diags.filter(d => d.status === 'ton_u'), thieu = diags.filter(d => d.status === 'thieu_dau_vao'), esc = diags.filter(d => d.escalate);
  if (tonU.length) acts.tonU = `Rà từng HĐ tồn với ${accs(tonU)}: có bán nhưng không lên Online trong ${WINDOW_DAYS} ngày làm việc.`;
  if (thieu.length) acts.thieu = `Giao chỉ tiêu tiếp cận theo kênh cho ${accs(thieu)}: bán và Online đều thấp, rà HĐ tồn không giải quyết được (gợi ý kênh có trong bản tin của từng người).`;
  const chuan = diags.filter(d => d.status === 'duoi_chuan_ban');
  if (chuan.length) acts.chuan = `Giao chỉ tiêu bán tối thiểu ${chuan[0].std.perDay} HĐ mỗi ngày và kiểm tra cuối ngày cho ${chuan.map(d => d.acc + ' (đạt chuẩn ' + d.daysMet + '/' + d.stats.days.length + ' ngày)').join(', ')}: thâm niên 13+ tháng nhưng bán dưới chuẩn, Online sẽ hụt ở tuần sau.`;
  if (esc.length) acts.esc = `${lead ? 'Báo TP: ' : 'TP gặp trực tiếp '}${accs(esc)}: báo động ${ESCALATE_DAYS} ngày làm việc liền, cần kế hoạch tuần có số cụ thể.`;
  const order = { len_online: ['today', 'stuck', 'tonU', 'far', 'esc', 'thieu', 'chuan'], dau_vao: ['thieu', 'chuan', 'today', 'stuck', 'esc', 'tonU', 'far'], huy: ['today', 'stuck', 'thieu', 'chuan', 'esc', 'tonU', 'far'],
    dang_tang: ['today', 'stuck', 'esc', 'thieu', 'chuan', 'tonU', 'far'], on_dinh: ['today', 'far', 'thieu', 'chuan', 'stuck', 'esc', 'tonU'] }[key];
  const lines = order.map(k => acts[k]).filter(Boolean).slice(0, 7);
  const praise = diags.filter(d => d.status === 'dang_len').sort((a, b) => b.improved - a.improved)[0] || diags.filter(d => d.status === 'tot').sort((a, b) => b.ratio - a.ratio)[0];
  if (praise) lines.push(`Ghi nhận ${praise.acc} ${lead ? 'trong bầy' : 'trước phòng'}: ${praise.status === 'dang_len' ? `Online ${WINDOW_DAYS} ngày tăng ${praise.before.onlineSum} → ${praise.stats.onlineSum}` : `Online ${WINDOW_DAYS} ngày ${praise.stats.onlineSum}, vượt số cần`}. Mời chia sẻ cách làm.`);
  return lines;
}

// Nhân sự yếu trong chặng ngắn, chia theo điểm nghẽn.
function weakSection(diags, { team = false } = {}) {
  const lines = [];
  const add = (status, head) => { const list = diags.filter(d => d.status === status).sort((a, b) => (b.escalate - a.escalate) || a.ratio - b.ratio); if (list.length) { lines.push(head); list.forEach(d => lines.push((d.escalate ? '⚑ ' : '') + personLine(d, { team }))); } };
  add('ton_u', 'Có bán nhưng không lên Online → rà từng HĐ tồn:');
  add('thieu_dau_vao', 'Bán và Online đều thấp → thiếu đầu vào, giao chỉ tiêu tiếp cận theo kênh:');
  add('duoi_chuan_ban', 'Thâm niên 13+ tháng bán dưới chuẩn 2 HĐ/ngày (Online chưa báo động nhưng tuần sau sẽ hụt):');
  return lines;
}

export function buildMorningBrief(input, late = null) {
  const { asOf, target, online, online7, elapsed, remaining, people } = input;
  const pace7 = Math.round(online7 / 7 * 10) / 10;
  const forecast = online + Math.round(online7 / 7 * remaining);
  const gap = target === null ? null : Math.max(0, target - online);
  // Cùng cách làm tròn với thẻ "Online trung bình ngày còn lại" ở Tổng quan.
  const need = gap === null || !remaining ? null : gap > 0 ? Math.max(1, Math.round(gap / remaining)) : 0;
  const trend = groupTrend(people, asOf);
  const sections = [];

  const overview = [`Online tháng: ${online}${target !== null ? '/' + target + ' (' + pct(online, target) + '%)' : ' · chưa có cam kết phòng'}`,
    `Ngày ${show(asOf)}: Bán mới ${input.soldDay} · Online ${input.onlineDay}`];
  if (need !== null) overview.push(`Cần ${need} HĐ/ngày trong ${remaining} ngày còn lại · TB 7 ngày gần nhất ${pace7} HĐ/ngày → ${pace7 >= need ? 'đang đủ nhịp' : 'thiếu khoảng ' + Math.round((need - pace7) * 10) / 10 + ' HĐ/ngày'}`);
  if (target !== null) overview.push(`Dự phóng cuối tháng: ${forecast} HĐ (${pct(forecast, target)}% KPI)${forecast < target ? ', thiếu ' + (target - forecast) + ' HĐ' : ''}`);
  overview.push(trendText(trend));
  overview.push(`HĐ tồn: ${input.pending} · tồn từ 7 ngày: ${input.aged}`);
  sections.push({ title: 'Toàn phòng', lines: overview });

  const diags = people.map(p => diagnosePerson(p, input)).filter(d => d.status !== 'no_goal');
  const key = bottleneck(trend, { cancelRate: pct(total(people, 'cancel'), total(people, 'created')) });
  const diag = [BOTTLENECK_TEXT[key]];
  const week = people.reduce((s, p) => s + pendingWork(p, input).week.length + pendingWork(p, input).today.length, 0);
  if (week) diag.push(`${week} HĐ đã hẹn Online từ ${dm(shiftDay(asOf, 1))} đến ${dm(shiftDay(asOf, 7))}: giữ được 80% là thêm khoảng ${Math.round(week * 0.8 / 7 * 10) / 10} HĐ/ngày.`);
  sections.push({ title: 'Chẩn đoán', lines: diag });

  const { section: channels } = channelSection(people, asOf, 'Kênh bán');
  if (channels) sections.push(channels);

  const weak = weakSection(diags, { team: true });
  if (weak.length) sections.push({ title: `Nhân sự yếu ${WINDOW_DAYS} ngày làm việc (${windowLabel(asOf)})`, lines: [...weak, `⚑ = báo động ${ESCALATE_DAYS} ngày liền: TP xử lý trực tiếp.`] });

  const good = [...diags.filter(d => d.status === 'dang_len').sort((a, b) => b.improved - a.improved).slice(0, 2).map(d => `${d.acc}: Online ${WINDOW_DAYS} ngày ${d.before.onlineSum} → ${d.stats.onlineSum} (đang lên)`),
    ...diags.filter(d => d.status === 'tot').sort((a, b) => b.ratio - a.ratio).slice(0, 3).map(d => `${d.acc}: Online ${WINDOW_DAYS} ngày ${d.stats.onlineSum}/${Math.round(d.want)} cần · bán ${d.stats.soldSum}`)];
  if (good.length) sections.push({ title: 'Đang làm tốt', lines: good });

  const warnings = [];
  people.filter(p => p.cancel >= 3 && pct(p.cancel, p.created) >= 25).sort((a, b) => b.cancel / b.created - a.cancel / a.created)
    .forEach(p => warnings.push(`${p.acc}: hủy ${p.cancel}/${p.created} HĐ tạo trong tháng (${pct(p.cancel, p.created)}%)`));
  if (input.expectedCancel.length) warnings.push(`${input.expectedCancel.length} HĐ tồn đang “Dự Kiến Hủy”: ${input.expectedCancel.slice(0, 6).map(x => x.id).join(', ')}${input.expectedCancel.length > 6 ? '…' : ''}`);
  if (input.overdueAppointments) warnings.push(`${input.overdueAppointments} HĐ tồn đã tới/qua ngày hẹn mà chưa Online`);
  if (warnings.length) sections.push({ title: 'Cảnh báo', lines: warnings });

  if (late) {
    const lines = [`Tháng này: ${late.count} lần trễ · đã nộp ${money(late.paid)} · còn ${money(late.remaining)}`];
    if (late.missingYesterday.length) lines.push(`Chưa gửi báo cáo ngày ${show(asOf)}: ${late.missingYesterday.join(', ')}`);
    const debtors = late.debtors.filter(d => d.remaining > 0).sort((a, b) => b.remaining - a.remaining).slice(0, 5);
    if (debtors.length) lines.push('Còn nợ phạt: ' + debtors.map(d => `${d.acc} ${money(d.remaining)}`).join(', '));
    sections.push({ title: 'Báo cáo ngày', lines });
  }

  const actions = groupActions(diags, people, input, key);
  if (late?.missingYesterday.length) actions.push('Nhắc nhân sự chưa gửi báo cáo ngày hôm qua.');
  sections.push({ title: 'Việc nên làm hôm nay', lines: actions.length ? actions : ['Chưa thấy điểm nghẽn theo quy tắc. Giữ nhịp lịch hẹn và bán mới mỗi ngày.'] });

  return { asOf, title: `Bản tin sáng · số liệu chốt ${show(asOf)}`, sections };
}

export function morningBriefText(brief) {
  return [brief.title, ...brief.sections.map(s => s.title.toUpperCase() + '\n' + s.lines.map(l => '• ' + l).join('\n'))].join('\n\n');
}

// ---- Trưởng bầy, nhân viên, theo dõi nộp phạt ----
function projectedOf(p, input) {
  const days = input.elapsed + input.remaining;
  return p.goal > 0 && input.elapsed ? Math.round(p.online / input.elapsed * days / p.goal * 100) : null;
}
// Xếp hạng Online tháng trong toàn phòng (bằng số thì cùng hạng).
export function departmentRank(people, acc) {
  const me = people.find(p => same(p.acc, acc));
  return me ? { rank: people.filter(p => p.online > me.online).length + 1, total: people.length } : null;
}
// Giọng văn theo tình hình: vượt nhịp thì ghi nhận, sát nhịp thì động viên, chậm thì nhắc thẳng.
export function briefTone(projected) {
  if (projected === null) return 'neutral';
  return projected >= 100 ? 'praise' : projected >= 85 ? 'encourage' : projected >= 65 ? 'remind' : 'direct';
}
const debtOf = (late, acc) => late?.debtors.find(d => same(d.acc, acc)) || null;
const violationOf = (late, acc) => late?.violatorsYesterday.find(v => same(v.acc, acc)) || null;
const stateLabel = state => state === 'late' ? 'gửi trễ' : 'quá hạn chưa gửi';

const READING = {
  tot: d => `Bạn đang đạt nhịp: ${d.stats.onlineSum} Online trong ${WINDOW_DAYS} ngày làm việc gần nhất. Giữ lịch hẹn và bán mới đều mỗi ngày.`,
  dang_len: d => `Online ${WINDOW_DAYS} ngày gần nhất tăng từ ${d.before.onlineSum} lên ${d.stats.onlineSum}. Giữ đà này, chưa đạt nhịp cần nên đừng chậm lại.`,
  cham: d => `Hơi chậm so với nhịp cần (${d.stats.onlineSum}/${Math.round(d.want)} Online trong ${WINDOW_DAYS} ngày). Giữ chắc lịch hẹn và bán thêm mỗi ngày.`,
  ton_u: d => `Bạn vẫn bán được (${d.stats.soldSum} HĐ) nhưng chỉ ${d.stats.onlineSum} HĐ lên Online. Việc chính là đưa HĐ tồn lên Online, chưa cần dồn sức bán thêm.`,
  duoi_chuan_ban: d => `Bạn thâm niên 13+ tháng, chuẩn bán ${d.std.perDay} HĐ/ngày nhưng ${WINDOW_DAYS} ngày làm việc gần nhất chỉ đạt chuẩn ${d.daysMet}/${d.stats.days.length} ngày (bán ${d.stats.sold.join('·')}). Online hiện chưa hụt, nhưng bán ít hôm nay thì tuần sau sẽ thiếu Online.`,
  thieu_dau_vao: d => `Cả bán (${d.stats.soldSum}) và Online (${d.stats.onlineSum}) đều thấp so với nhịp cần. Việc chính là tạo thêm khách mới theo kênh gợi ý bên dưới.`,
};

function personalSections(input, acc, late, { own = true, deptChannels = null } = {}) {
  const p = input.people.find(x => same(x.acc, acc));
  if (!p) return [];
  const d = diagnosePerson(p, input), w = pendingWork(p, input), rank = departmentRank(input.people, acc), you = own ? 'Bạn' : p.acc;
  const projected = projectedOf(p, input), perDay = d.need === null ? null : Math.ceil(d.need);
  const result = [`Online tháng: ${p.online}${p.goal > 0 ? '/' + p.goal + ' (' + pct(p.online, p.goal) + '%) · dự kiến cuối tháng ' + projected + '%' : ' · chưa có cam kết tháng được duyệt'}`,
    `Xếp hạng Online trong phòng: ${rank.rank}/${rank.total}`,
    `${WINDOW_DAYS} ngày làm việc gần nhất (${windowLabel(input.asOf)}): bán ${stripText(d.stats.sold)} · Online ${stripText(d.stats.online)}${d.want ? ' (cần khoảng ' + Math.round(d.want) + ')' : ''}`];
  if (p.prev !== null && p.prev !== undefined) result.push(`So với cùng kỳ tháng trước: ${p.online - p.prev > 0 ? '+' : ''}${p.online - p.prev} HĐ`);
  if (perDay) result.push(`Cần ${perDay} Online/ngày trong ${input.remaining} ngày còn lại để đạt cam kết.`);
  const sections = [{ title: 'Kết quả', lines: result }];

  const reading = READING[d.status] ? [READING[d.status](d)] : [];
  if (d.highCancel) reading.push(`Tỷ lệ hủy ${d.cancelRate}% (${p.cancel}/${p.created} HĐ tạo trong tháng): xác nhận kỹ nhu cầu, người quyết định và ngày lắp trước khi lên HĐ.`);
  if (reading.length) sections.push({ title: 'Nhận định', lines: reading });
  if (needsDailyView(d)) sections.push({ title: `Từng ngày (${WINDOW_DAYS} ngày làm việc gần nhất)`, lines: dailyLines(d) });

  const todo = [];
  if (w.today.length) todo.push(`Trước 9h gọi khách và kỹ thuật cho ${w.today.length} HĐ hẹn hôm nay: ${w.today.map(w.describe).join(', ')}.`);
  if (w.stuck.length) todo.push(`Trước 12h chốt cứu hay hủy: ${w.stuck.slice(0, 5).map(w.stuckText).join('; ')}.`);
  if (w.noDate.length) todo.push(`Cập nhật ngày hẹn cho ${w.noDate.length} HĐ ở tab HĐ tồn: ${w.noDate.slice(0, 6).map(x => x.id).join(', ')}.`);
  const keep = d.cancelRate === null ? 1 : Math.max(0.5, 1 - d.cancelRate / 100);
  const needSold = d.need && ['thieu_dau_vao', 'cham', 'dang_len', 'duoi_chuan_ban'].includes(d.status) ? Math.max(1, Math.ceil(d.need / keep)) : 0;
  const soldTarget = Math.max(needSold, d.std ? d.std.perDay : 0);
  if (soldTarget) todo.push(`Bán mới tối thiểu ${soldTarget} HĐ hôm nay${d.std && soldTarget === d.std.perDay ? ' (chuẩn ' + d.std.label + ')' : ''}${['thieu_dau_vao', 'duoi_chuan_ban'].includes(d.status) ? '; ' + WINDOW_DAYS + ' ngày qua bán ' + d.stats.sold.join('·') : ''}.`);
  if (w.far.length) todo.push(`Gọi xin lắp sớm ${w.far.length} HĐ hẹn xa: ${w.far.slice(0, 5).map(x => x.id + ' (' + dm(x.expected) + ')').join(', ')}.`);
  if (todo.length) sections.push({ title: 'Việc cần làm hôm nay (theo thứ tự)', lines: todo });

  const advice = channelAdvice(p, deptChannels || channelStats(input.people.flatMap(x => x.deals || []), input.asOf), d.status, input.asOf);
  if (advice.length) sections.push({ title: 'Kênh bán của bạn', lines: advice });

  if (w.week.length || w.today.length) {
    const byDay = w.week.reduce((m, x) => ((m[x.expected] ||= []).push(x.id), m), {});
    const lines = Object.entries(byDay).map(([day, ids]) => dm(day) + ': ' + ids.join(', '));
    const add = w.week.length + w.today.length;
    lines.push(`Lên hết cùng HĐ hẹn hôm nay là +${add} Online → ${p.online + add}${p.goal > 0 ? '/' + p.goal : ''}.`);
    sections.push({ title: 'Lịch Online tuần này', lines });
  }

  const warn = [];
  if (p.aged >= 3) warn.push(`${p.aged} HĐ tồn từ 7 ngày trở lên.`);
  const v = violationOf(late, acc), debt = debtOf(late, acc);
  if (v) warn.push(`Báo cáo ngày ${show(input.asOf)}: ${stateLabel(v.state)} (tính 20.000đ).`);
  if (debt?.remaining > 0) warn.push(`Còn nợ phạt báo cáo trễ: ${money(debt.remaining)}.`);
  if (warn.length) sections.push({ title: 'Cảnh báo', lines: warn });

  const tone = d.status === 'ton_u' || d.status === 'thieu_dau_vao' ? 'direct' : d.status === 'duoi_chuan_ban' ? 'remind' : briefTone(projected);
  const msg = d.status === 'ton_u' ? `${you} có bán nhưng HĐ chưa lên Online. Hôm nay dồn sức giữ lịch hẹn và xử lý HĐ treo, báo trưởng bầy kết quả lúc 17h30.`
    : d.status === 'duoi_chuan_ban' ? `${you} cần giữ chuẩn ${d.std.perDay} HĐ bán mới mỗi ngày. Hôm nay đặt lịch tiếp cận từ sáng, báo trưởng bầy số HĐ lúc 17h30.`
    : d.status === 'thieu_dau_vao' ? `${you} đang thiếu khách mới. Hôm nay làm theo kênh gợi ý ở trên, báo trưởng bầy số khách đã tiếp cận lúc 17h30.`
    : { praise: `${you} đang vượt nhịp, đứng hạng ${rank.rank} phòng. Giữ phong độ và chia sẻ cách làm với bầy nhé!`,
      encourage: `${you} đang sát nhịp. Chỉ cần đều ${perDay || 1} Online/ngày là đạt, cố lên!`,
      remind: `${you} đang chậm hơn nhịp cần. Hôm nay ưu tiên kéo HĐ tồn lên Online trước khi đi bán mới.`,
      direct: `${you} đang chậm nhịp rõ (dự kiến ${projected}%). Cần làm ngay: chốt lịch toàn bộ HĐ tồn hôm nay và báo trưởng bầy kế hoạch tuần này.`,
      neutral: 'Chúc một ngày bán hàng hiệu quả!' }[tone];
  sections.push({ title: 'Lời nhắn', lines: [msg], tone });
  return own ? sections : sections.map(s => ({ ...s, title: s.title + ' · ' + p.acc }));
}

export function buildStaffBrief(input, acc, late = null) {
  return { asOf: input.asOf, title: `Bản tin sáng của ${acc} · số liệu chốt ${show(input.asOf)}`, sections: personalSections(input, acc, late) };
}

export function buildLeadBrief(input, acc, late = null) {
  const me = input.people.find(p => same(p.acc, acc));
  if (!me) return buildStaffBrief(input, acc, late);
  const team = me.team, members = input.people.filter(p => p.team === team);
  const goal = members.reduce((s, p) => s + (p.goal > 0 ? p.goal : 0), 0), online = total(members, 'online'), days = input.elapsed + input.remaining;
  const projected = goal > 0 && input.elapsed ? Math.round(online / input.elapsed * days / goal * 100) : null;
  const teams = [...new Set(input.people.map(p => p.team))].map(t => { const ms = input.people.filter(p => p.team === t), g = ms.reduce((s, p) => s + (p.goal > 0 ? p.goal : 0), 0), o = total(ms, 'online'); return { t, o, rate: g ? o / g : 0 }; })
    .sort((a, b) => b.rate - a.rate);
  const diags = members.map(p => diagnosePerson(p, input)).filter(d => d.status !== 'no_goal');
  const winOnline = diags.reduce((s, d) => s + d.stats.onlineSum, 0), winSold = diags.reduce((s, d) => s + d.stats.soldSum, 0), winNeed = diags.reduce((s, d) => s + (d.want || 0), 0);
  const trend = groupTrend(members, input.asOf), key = bottleneck(trend, { cancelRate: pct(total(members, 'cancel'), total(members, 'created')) });
  const sections = [{ title: `Bầy ${team}`, lines: [
    `Online tháng: ${online}${goal ? '/' + goal + ' (' + pct(online, goal) + '%) · dự kiến cuối tháng ' + projected + '%' : ''}`,
    `% cam kết theo bầy: ${teams.map(x => 'Bầy ' + x.t + ' ' + Math.round(x.rate * 100) + '%').join(' · ')}`,
    ...(goal && input.remaining ? [`Bầy cần ${Math.max(0, Math.ceil((goal - online) / input.remaining))} Online/ngày · ${WINDOW_DAYS} ngày làm việc gần nhất đạt ${winOnline} (cần khoảng ${Math.round(winNeed)}) · bán ${winSold}`] : []),
    trendText(trend),
    `HĐ tồn: ${total(members, 'pending')} · tồn từ 7 ngày: ${total(members, 'aged')}`] }];
  sections.push({ title: 'Chẩn đoán bầy', lines: [BOTTLENECK_TEXT[key]] });
  const { section: channels } = channelSection(members, input.asOf, 'Kênh bán của bầy');
  if (channels) sections.push(channels);

  sections.push({ title: `Thành viên · ${WINDOW_DAYS} ngày làm việc (${windowLabel(input.asOf)})`, lines: diags.sort((a, b) => a.ratio - b.ratio)
    .map(d => (d.escalate ? '⚑ ' : '') + personLine(d) + ' · ' + statusLabel(d.status)) });

  const watch = diags.filter(needsDailyView);
  if (watch.length) sections.push({ title: 'Từng ngày của thành viên cần kèm', lines: watch.map(d => d.acc + ': ' + dailyLines(d).join(' | ')) });

  const actions = [];
  members.forEach(p => { const w = pendingWork(p, input); if (w.today.length) actions.push(`Hẹn hôm nay · ${p.acc}: ${w.today.map(w.describe).join(', ')}`); });
  actions.push(...groupActions(diags, members, input, key, { lead: true }).filter(l => !l.startsWith('Đưa ')));
  const todayCount = members.reduce((s, p) => s + pendingWork(p, input).today.length, 0);
  if (todayCount) actions.push(`Đo 17h30: ≥${Math.ceil(todayCount * 0.8)}/${todayCount} HĐ hẹn hôm nay lên Online; HĐ trượt hẹn phải có lý do và ngày hẹn mới.`);
  diags.filter(d => d.status === 'thieu_dau_vao').slice(0, 3).forEach(d => {
    const tip = channelAdvice(members.find(p => p.acc === d.acc), channelStats(input.people.flatMap(p => p.deals || []), input.asOf), d.status, input.asOf).at(-1);
    if (tip) actions.push(`${d.acc} thiếu đầu vào → ${tip}`);
  });
  sections.push({ title: 'Việc của trưởng bầy hôm nay', lines: actions.slice(0, 18), tone: briefTone(projected) });

  if (late) {
    const lines = [];
    const v = members.map(p => ({ p, v: violationOf(late, p.acc) })).filter(x => x.v);
    lines.push(v.length ? `Báo cáo ngày ${show(input.asOf)}: ${v.map(x => x.p.acc + ' (' + stateLabel(x.v.state) + ')').join(', ')}` : `Báo cáo ngày ${show(input.asOf)}: cả bầy gửi đúng hạn.`);
    const debts = members.map(p => ({ p, d: debtOf(late, p.acc) })).filter(x => x.d?.remaining > 0);
    if (debts.length) lines.push('Còn nợ phạt: ' + debts.map(x => x.p.acc + ' ' + money(x.d.remaining)).join(', '));
    sections.push({ title: 'Báo cáo ngày của bầy', lines });
  }
  // Phần cá nhân của trưởng bầy gọn lại để bản tin không quá dài.
  const mine = personalSections(input, acc, late).filter(s => ['Kết quả', 'Nhận định', 'Việc cần làm hôm nay (theo thứ tự)', 'Kênh bán của bạn', 'Cảnh báo'].includes(s.title));
  sections.push(...mine.map(s => ({ ...s, title: s.title.includes('của bạn') ? s.title : s.title + ' (của bạn)' })));
  return { asOf: input.asOf, title: `Bản tin sáng Bầy ${team} · số liệu chốt ${show(input.asOf)}`, sections };
}

// Riêng acc theo dõi nộp phạt (HoaNTB6): toàn phòng còn nợ và vi phạm báo cáo ngày hôm qua.
export function lateFeeSection(late, asOf) {
  if (!late) return { title: 'Theo dõi nộp phạt toàn phòng', lines: ['Chưa tải được số liệu báo cáo ngày.'] };
  const debtors = late.debtors.filter(d => d.remaining > 0).sort((a, b) => b.remaining - a.remaining);
  return { title: 'Theo dõi nộp phạt toàn phòng', lines: [
    `Tháng này: ${late.count} lần vi phạm · đã nộp ${money(late.paid)} · còn ${money(late.remaining)}`,
    debtors.length ? 'Còn nợ: ' + debtors.map(d => `${d.acc} ${money(d.remaining)}`).join(', ') : 'Không còn ai nợ phạt.',
    late.violatorsYesterday.length ? `Vi phạm báo cáo ngày ${show(asOf)}: ` + late.violatorsYesterday.map(v => `${v.acc} (${stateLabel(v.state)})`).join(', ') : `Ngày ${show(asOf)}: không có ai vi phạm báo cáo.`] };
}
