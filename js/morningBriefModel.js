// Bản tin sáng cho Trưởng phòng: góp ý theo quy tắc cố định từ số liệu đã chốt hôm trước.
export const MORNING_BRIEF_TIME = '08:45';

const vnParts = now => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type, p.value]));

// Trả về ngày cần gửi (YYYY-MM-DD giờ VN) khi đã tới 08:45 và hôm nay chưa gửi; ngược lại null.
export function morningBriefDue(now, lastSentDay) {
  const p = vnParts(now), day = p.year + '-' + p.month + '-' + p.day;
  return p.hour + ':' + p.minute >= MORNING_BRIEF_TIME && lastSentDay !== day ? day : null;
}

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
