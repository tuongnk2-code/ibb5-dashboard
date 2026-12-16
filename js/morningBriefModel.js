// Bản tin sáng: góp ý theo quy tắc cố định từ số liệu đã chốt hôm trước.
// Trưởng phòng nhận lúc 08:45; trưởng bầy và nhân viên nhận lúc 07:45.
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

export function buildMorningBrief(input, late = null) {
  const { asOf, target, online, online7, elapsed, remaining, people } = input;
  const days = elapsed + remaining, pace7 = Math.round(online7 / 7 * 10) / 10;
  const forecast = online + Math.round(online7 / 7 * remaining);
  const gap = target === null ? null : Math.max(0, target - online);
  // Cùng cách làm tròn với thẻ "Online trung bình ngày còn lại" ở Tổng quan.
  const need = gap === null || !remaining ? null : gap > 0 ? Math.max(1, Math.round(gap / remaining)) : 0;
  const sections = [];

  const overview = [`Online tháng: ${online}${target !== null ? '/' + target + ' (' + pct(online, target) + '%)' : ' · chưa có cam kết phòng'}`,
    `Ngày ${show(asOf)}: Bán mới ${input.soldDay} · Online ${input.onlineDay}`];
  if (need !== null) overview.push(`Cần ${need} HĐ/ngày trong ${remaining} ngày còn lại · TB 7 ngày gần nhất ${pace7} HĐ/ngày → ${pace7 >= need ? 'đang đủ nhịp' : 'thiếu khoảng ' + Math.round((need - pace7) * 10) / 10 + ' HĐ/ngày'}`);
  if (target !== null) overview.push(`Dự phóng cuối tháng: ${forecast} HĐ (${pct(forecast, target)}% KPI)${forecast < target ? ', thiếu ' + (target - forecast) + ' HĐ' : ''}`);
  overview.push(`HĐ tồn: ${input.pending} · tồn từ 7 ngày: ${input.aged}`);
  sections.push({ title: 'Toàn phòng', lines: overview });

  const rated = people.filter(p => p.goal > 0 && elapsed).map(p => ({ ...p, projected: Math.round(p.online / elapsed * days / p.goal * 100) }));
  const leaders = rated.filter(p => p.projected >= 95).sort((a, b) => b.projected - a.projected).slice(0, 4);
  if (leaders.length) sections.push({ title: 'Đang làm tốt', lines: leaders.map(p => `${p.acc}: ${p.online}/${p.goal} Online · dự kiến ${p.projected}%`) });

  const behind = rated.filter(p => p.projected < 65).sort((a, b) => a.projected - b.projected).slice(0, 5);
  if (behind.length) sections.push({ title: 'Cần kèm sát', lines: behind.map(p => {
    const notes = [];
    if (p.prev !== null && p.online < p.prev) notes.push('giảm ' + (p.prev - p.online) + ' so với cùng kỳ');
    if (p.aged >= 3) notes.push(p.aged + ' HĐ tồn quá 7 ngày');
    const left = p.goal - p.online, perDay = remaining ? Math.ceil(left / remaining) : null;
    if (perDay) notes.push('cần ' + perDay + ' Online/ngày để đạt');
    return `${p.acc}: ${p.online}/${p.goal} · dự kiến ${p.projected}%${notes.length ? ' · ' + notes.join(', ') : ''}`;
  }) });

  const warnings = [];
  people.filter(p => p.cancel >= 3 && pct(p.cancel, p.created) >= 20).sort((a, b) => b.cancel / b.created - a.cancel / a.created)
    .forEach(p => warnings.push(`${p.acc}: hủy ${p.cancel}/${p.created} HĐ tạo trong tháng (${pct(p.cancel, p.created)}%)`));
  people.filter(p => p.aged >= 5).sort((a, b) => b.aged - a.aged).forEach(p => warnings.push(`${p.acc}: ${p.aged} HĐ tồn quá 7 ngày`));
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

  const actions = [];
  if (need !== null && pace7 < need) actions.push(`Giao cam kết Online hôm nay tối thiểu ${need} HĐ cho toàn phòng; trưởng bầy chia theo người.`);
  if (input.aged || input.overdueAppointments) actions.push('Trưởng bầy rà HĐ tồn từ 7 ngày và HĐ quá ngày hẹn, chốt lịch Online hoặc hủy trong ngày.');
  if (input.expectedCancel.length) actions.push('Quyết định sớm các HĐ “Dự Kiến Hủy”: cứu được thì hẹn lại, không thì duyệt hủy để số tồn phản ánh đúng.');
  if (behind.length) actions.push(`Kèm 1-1 với ${behind.slice(0, 2).map(p => p.acc).join(' và ')}: mục tiêu theo tuần, kiểm tra kế hoạch Online từng HĐ.`);
  if (warnings.some(w => w.includes('hủy '))) actions.push('Xem lại cách chốt của nhân sự có tỷ lệ hủy cao: xác nhận nhu cầu, người quyết định, ngày lắp trước khi lên HĐ.');
  if (late?.missingYesterday.length) actions.push('Nhắc nhân sự chưa gửi báo cáo ngày hôm qua.');
  if (leaders.length) actions.push(`Ghi nhận ${leaders[0].acc} trước phòng và cho chia sẻ cách làm.`);
  sections.push({ title: 'Việc nên làm hôm nay', lines: actions.length ? actions : ['Chưa thấy cảnh báo theo quy tắc. Giữ nhịp và theo dõi HĐ tồn.'] });

  return { asOf, title: `Bản tin sáng · số liệu chốt ${show(asOf)}`, sections };
}

export function morningBriefText(brief) {
  return [brief.title, ...brief.sections.map(s => s.title.toUpperCase() + '\n' + s.lines.map(l => '• ' + l).join('\n'))].join('\n\n');
}

// ---- Trưởng bầy, nhân viên, theo dõi nộp phạt ----
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const nextDay = day => new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
const idList = (rows, max = 8) => rows.slice(0, max).map(x => x.id).join(', ') + (rows.length > max ? '…' : '');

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
function personFacts(p, input) {
  const today = nextDay(input.asOf), list = p.pendingList || [];
  return {
    projected: projectedOf(p, input),
    perDay: p.goal > 0 && input.remaining ? Math.max(0, Math.ceil((p.goal - p.online) / input.remaining)) : null,
    dueToday: list.filter(x => x.expected === today),
    overdue: list.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.expected) && x.expected < today),
    noDate: list.filter(x => !x.expected),
    expectedCancel: list.filter(x => x.result === 'Dự Kiến Hủy'),
    highCancel: p.cancel >= 3 && pct(p.cancel, p.created) >= 20,
  };
}
const debtOf = (late, acc) => late?.debtors.find(d => same(d.acc, acc)) || null;
const violationOf = (late, acc) => late?.violatorsYesterday.find(v => same(v.acc, acc)) || null;
const stateLabel = state => state === 'late' ? 'gửi trễ' : 'quá hạn chưa gửi';

function personalSections(input, acc, late, { own = true } = {}) {
  const p = input.people.find(x => same(x.acc, acc));
  if (!p) return [];
  const f = personFacts(p, input), rank = departmentRank(input.people, acc), you = own ? 'Bạn' : p.acc;
  const result = [`Online tháng: ${p.online}${p.goal > 0 ? '/' + p.goal + ' (' + pct(p.online, p.goal) + '%) · dự kiến cuối tháng ' + f.projected + '%' : ' · chưa có cam kết tháng được duyệt'}`,
    `Xếp hạng Online trong phòng: ${rank.rank}/${rank.total}`];
  if (p.prev !== null) result.push(`So với cùng kỳ tháng trước: ${p.online - p.prev > 0 ? '+' : ''}${p.online - p.prev} HĐ`);
  if (p.sold) result.push(`Bán mới trong tháng: ${p.sold} HĐ`);
  const todo = [];
  if (f.perDay) todo.push(`Cần ${f.perDay} Online/ngày trong ${input.remaining} ngày còn lại để đạt cam kết.`);
  if (f.dueToday.length) todo.push(`Hẹn Online hôm nay: ${f.dueToday.length} HĐ (${idList(f.dueToday)}). Gọi xác nhận khách và kỹ thuật từ sáng.`);
  if (f.overdue.length) todo.push(`Đã qua ngày hẹn mà chưa Online: ${f.overdue.length} HĐ (${idList(f.overdue)}). Chốt lại lịch hoặc báo hủy trong hôm nay.`);
  if (f.noDate.length) todo.push(`Chưa có ngày hẹn: ${f.noDate.length} HĐ (${idList(f.noDate)}). Cập nhật ngày hẹn ở tab HĐ tồn.`);
  if (f.expectedCancel.length) todo.push(`Đang “Dự Kiến Hủy”: ${idList(f.expectedCancel)}. Thử cứu lần cuối, không được thì cập nhật lý do hủy.`);
  const warn = [];
  if (f.highCancel) warn.push(`Tỷ lệ hủy cao: ${p.cancel}/${p.created} HĐ tạo trong tháng (${pct(p.cancel, p.created)}%). Xác nhận kỹ nhu cầu, người quyết định và ngày lắp trước khi lên HĐ.`);
  if (p.prev !== null && p.online < p.prev) warn.push(`Online đang thấp hơn cùng kỳ tháng trước ${p.prev - p.online} HĐ.`);
  if (p.aged >= 3) warn.push(`${p.aged} HĐ tồn từ 7 ngày trở lên.`);
  const v = violationOf(late, acc), d = debtOf(late, acc);
  if (v) warn.push(`Báo cáo ngày ${show(input.asOf)}: ${stateLabel(v.state)} (tính 20.000đ).`);
  if (d?.remaining > 0) warn.push(`Còn nợ phạt báo cáo trễ: ${money(d.remaining)}.`);
  const tone = briefTone(f.projected), msg = {
    praise: `${you} đang vượt nhịp, đứng hạng ${rank.rank} phòng. Giữ phong độ và chia sẻ cách làm với bầy nhé!`,
    encourage: `${you} đang sát nhịp. Chỉ cần đều ${f.perDay || 1} Online/ngày là đạt, cố lên!`,
    remind: `${you} đang chậm hơn nhịp cần. Hôm nay ưu tiên kéo HĐ tồn lên Online trước khi đi bán mới.`,
    direct: `${you} đang chậm nhịp rõ (dự kiến ${f.projected}%). Cần làm ngay: chốt lịch toàn bộ HĐ tồn hôm nay và báo trưởng bầy kế hoạch tuần này.`,
    neutral: 'Chúc một ngày bán hàng hiệu quả!',
  }[tone];
  const title = own ? '' : ' · ' + p.acc;
  return [{ title: 'Kết quả' + title, lines: result }, ...(todo.length ? [{ title: 'Việc cần làm hôm nay', lines: todo }] : []),
    ...(warn.length ? [{ title: 'Cảnh báo', lines: warn }] : []), { title: 'Lời nhắn', lines: [msg], tone }];
}

export function buildStaffBrief(input, acc, late = null) {
  return { asOf: input.asOf, title: `Bản tin sáng của ${acc} · số liệu chốt ${show(input.asOf)}`, sections: personalSections(input, acc, late) };
}

export function buildLeadBrief(input, acc, late = null) {
  const me = input.people.find(p => same(p.acc, acc));
  if (!me) return buildStaffBrief(input, acc, late);
  const team = me.team, members = input.people.filter(p => p.team === team), sum = k => members.reduce((s, p) => s + (p[k] || 0), 0);
  const goal = members.reduce((s, p) => s + (p.goal > 0 ? p.goal : 0), 0), online = sum('online'), days = input.elapsed + input.remaining;
  const projected = goal > 0 && input.elapsed ? Math.round(online / input.elapsed * days / goal * 100) : null;
  const teams = [...new Set(input.people.map(p => p.team))].map(t => ({ t, online: input.people.filter(p => p.team === t).reduce((s, p) => s + p.online, 0) })).sort((a, b) => b.online - a.online);
  const teamRank = teams.findIndex(x => x.t === team) + 1;
  const sections = [{ title: `Bầy ${team}`, lines: [
    `Online tháng: ${online}${goal ? '/' + goal + ' (' + pct(online, goal) + '%) · dự kiến cuối tháng ' + projected + '%' : ''}`,
    `Hạng bầy trong phòng: ${teamRank}/${teams.length}`,
    `HĐ tồn: ${sum('pending')} · tồn từ 7 ngày: ${sum('aged')}`,
    ...(goal && input.remaining ? [`Bầy cần ${Math.max(0, Math.ceil((goal - online) / input.remaining))} Online/ngày để đạt cam kết.`] : [])] }];
  const rows = members.map(p => ({ p, f: personFacts(p, input), rank: departmentRank(input.people, p.acc) })).sort((a, b) => (a.f.projected ?? 999) - (b.f.projected ?? 999));
  sections.push({ title: 'Thành viên (dự kiến thấp lên trước)', lines: rows.map(({ p, f, rank }) => {
    const flags = [];
    if (f.projected !== null && f.projected < 65) flags.push('cần kèm sát');
    if (p.prev !== null && p.online < p.prev) flags.push('giảm ' + (p.prev - p.online) + ' so cùng kỳ');
    if (p.aged >= 3) flags.push(p.aged + ' tồn từ 7 ngày');
    if (f.highCancel) flags.push('hủy ' + pct(p.cancel, p.created) + '%');
    return `${p.acc}: ${p.goal > 0 ? p.online + '/' + p.goal + ' · dự kiến ' + f.projected + '%' : p.online + ' Online · chưa có cam kết'} · hạng ${rank.rank}/${rank.total}${flags.length ? ' · ' + flags.join(', ') : ''}`;
  }) });
  const work = [];
  rows.forEach(({ p, f }) => {
    const parts = [];
    if (f.dueToday.length) parts.push('hẹn hôm nay ' + idList(f.dueToday, 5));
    if (f.overdue.length) parts.push('quá hẹn ' + idList(f.overdue, 5));
    if (f.expectedCancel.length) parts.push('dự kiến hủy ' + idList(f.expectedCancel, 5));
    if (parts.length) work.push(`${p.acc}: ${parts.join(' · ')}`);
  });
  if (work.length) sections.push({ title: 'HĐ cần xử lý hôm nay', lines: work });
  if (late) {
    const lines = [];
    const v = members.map(p => ({ p, v: violationOf(late, p.acc) })).filter(x => x.v);
    lines.push(v.length ? `Báo cáo ngày ${show(input.asOf)}: ${v.map(x => x.p.acc + ' (' + stateLabel(x.v.state) + ')').join(', ')}` : `Báo cáo ngày ${show(input.asOf)}: cả bầy gửi đúng hạn.`);
    const debts = members.map(p => ({ p, d: debtOf(late, p.acc) })).filter(x => x.d?.remaining > 0);
    if (debts.length) lines.push('Còn nợ phạt: ' + debts.map(x => x.p.acc + ' ' + money(x.d.remaining)).join(', '));
    sections.push({ title: 'Báo cáo ngày của bầy', lines });
  }
  const behind = rows.filter(x => x.f.projected !== null && x.f.projected < 65).map(x => x.p.acc);
  const actions = [];
  const plan = rows.filter(x => x.f.perDay).map(x => x.p.acc + ' ' + x.f.perDay);
  if (plan.length) actions.push('Giao cam kết Online hôm nay theo nhịp cần: ' + plan.join(', ') + '.');
  if (work.length) actions.push('Gọi xác nhận các HĐ hẹn hôm nay từ sáng; chốt lịch hoặc hủy các HĐ quá hẹn trong ngày.');
  if (behind.length) actions.push(`Kèm 1-1 với ${behind.join(', ')}: xem từng HĐ tồn và kế hoạch tuần.`);
  const tone = briefTone(projected);
  actions.push({ praise: 'Bầy đang vượt nhịp. Ghi nhận thành viên dẫn đầu trong buổi họp sáng.', encourage: 'Bầy đang sát nhịp, giữ đều mỗi ngày là đạt.', remind: 'Bầy đang chậm hơn nhịp cần. Ưu tiên kéo HĐ tồn lên Online trước khi bán mới.', direct: `Bầy đang chậm nhịp rõ (dự kiến ${projected}%). Cần họp nhanh đầu giờ, chốt kế hoạch Online từng người.`, neutral: 'Theo dõi sát HĐ tồn của bầy.' }[tone]);
  sections.push({ title: 'Việc của trưởng bầy hôm nay', lines: actions, tone });
  sections.push(...personalSections(input, acc, late).map(s => ({ ...s, title: s.title + ' (của bạn)' })));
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
