import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMorningBrief, morningBriefDue, morningBriefText, buildLeadBrief, buildStaffBrief, lateFeeSection, briefTone, departmentRank, briefTimeFor, briefNeedsRefresh, briefDataTime } from '../js/morningBriefModel.js';
import { workingDays, diagnosePerson, channelStats, bottleneck, dailyLines } from '../js/briefInsightModel.js';

test('due only from 08:45 Vietnam time and once per day', () => {
  assert.equal(morningBriefDue(new Date('2026-12-13T01:44:00Z'), null), null); // 08:44 VN
  assert.equal(morningBriefDue(new Date('2026-12-13T01:45:00Z'), null), '2026-12-13');
  assert.equal(morningBriefDue(new Date('2026-12-13T09:00:00Z'), '2026-12-13'), null);
  assert.equal(morningBriefDue(new Date('2026-12-13T09:00:00Z'), '2026-12-12'), '2026-12-13');
  assert.equal(morningBriefDue(new Date('2026-12-13T17:30:00Z'), '2026-12-13'), null); // 00:30 ngày 14 VN, chưa tới 08:45
});

// Dữ liệu mẫu chốt 16/12/2026 (thứ Tư). 4 ngày làm việc gần nhất: 12, 14, 15, 16 (13/12 là Chủ nhật).
const days = map => Object.fromEntries(Object.entries(map).map(([d, [sold, online]]) => ['2026-12-' + d, { sold, online }]));
const deal = (channel, created, cancelled, online) => ({ channel, created, cancelled, online });
const deals = (channel, n, cancelled, online) => Array.from({ length: n }, (_, i) => deal(channel, '2026-11-20', i < cancelled, i >= cancelled && i < cancelled + online));
const person = (acc, extra) => ({ acc, team: '2', goal: 30, sold: 10, online: 10, prev: 10, pending: 0, aged: 0, created: 10, cancel: 0, days: {}, deals: [], pendingList: [], ...extra });
const people = [
  person('DNG.Hoantt', { goal: 45, online: 24, aged: 3, days: days({ '05': [1, 40], 12: [1, 1], 14: [0, 0], 15: [2, 0], 16: [3, 1] }),
    pendingList: [{ id: 'H1', expected: '2026-12-17', timeSlot: '15h30 - 17h30', result: '' }, { id: 'H2', expected: '2026-12-10', created: '2026-11-04', result: 'Dự Kiến Hủy' },
      { id: 'H3', expected: '2026-12-28', result: '' }, { id: 'H4', expected: '2026-12-19', result: '' }] }),
  person('DNG.Nhannt137', { goal: 40, online: 11, created: 21, cancel: 7, days: days({ 12: [1, 0], 14: [0, 1], 15: [0, 0], 16: [3, 0] }), deals: deals('FaceBook ADS', 10, 5, 3),
    pendingList: [{ id: 'N1', expected: '2026-12-17', timeSlot: '8h - 10h', result: '' }, { id: 'N2', expected: '', result: '' }] }),
  person('DNG.Namnh170', { goal: 40, online: 20, days: days({ 12: [4, 2], 14: [3, 3], 15: [1, 2], 16: [1, 2] }), deals: deals('Đại Lý', 10, 1, 8) }),
  person('DNG.Tienna2', { goal: 40, online: 15, days: days({ '09': [0, 1], 12: [3, 1], 14: [2, 0], 15: [2, 2], 16: [3, 3] }) }),
  person('DNG.LanMH2', { team: '3', goal: 30, online: 5, days: days({ 12: [2, 2], 14: [1, 1], 15: [1, 1], 16: [2, 2] }) }),
  person('DNG.NoGoal', { goal: null, online: 1 }),
];
const input = { asOf: '2026-12-16', month: '2026-12', target: 500, online: 222, online7: 88, elapsed: 16, remaining: 15, onlineDay: 9, soldDay: 12,
  pending: 95, aged: 20, overdueAppointments: 5, expectedCancel: [{ id: 'H2', staff: 'DNG.Hoantt' }], people };
const late = { count: 3, paid: 20000, remaining: 40000, debtors: [{ acc: 'DNG.Nhannt137', paid: 0, remaining: 20000 }],
  violatorsYesterday: [{ acc: 'DNG.Nhannt137', state: 'overdue' }], missingYesterday: ['DNG.Nhannt137'] };

test('working-day window skips Sundays and people are classified by their short-term bottleneck', () => {
  assert.deepEqual(workingDays('2026-12-16'), ['2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16']);
  const d = acc => diagnosePerson(people.find(p => p.acc === acc), input);
  assert.equal(d('DNG.Hoantt').status, 'ton_u');            // bán 6 nhưng Online 2/5.6
  assert.equal(d('DNG.Nhannt137').status, 'thieu_dau_vao'); // bán 4, Online 1/7.7
  assert.equal(d('DNG.Nhannt137').escalate, true);           // báo động 3 ngày làm việc liền
  assert.equal(d('DNG.Tienna2').status, 'dang_len');         // Online 1 → 6 nhưng chưa đủ nhịp
  assert.equal(d('DNG.Namnh170').status, 'tot');
  assert.equal(d('DNG.NoGoal').status, 'no_goal');
  assert.equal(bottleneck({ sold7: 134, soldPrev7: 106, online7: 88, onlinePrev7: 104 }), 'len_online');
  assert.equal(bottleneck({ sold7: 80, soldPrev7: 106, online7: 100, onlinePrev7: 104 }), 'dau_vao');
  const ch = channelStats(people.flatMap(p => p.deals), '2026-12-16');
  assert.deepEqual(ch.map(c => [c.channel, c.cancelRate, c.onlineRate, c.quality]), [['FaceBook ADS', 50, 30, 'rui_ro'], ['Đại Lý', 10, 80, 'tot']]);
});

test('manager brief names the bottleneck, channels, weak people and ranked actions', () => {
  const text = morningBriefText(buildMorningBrief(input, late));
  assert.match(text, /Online tháng: 222\/500 \(44%\)/);
  assert.match(text, /Cần 19 HĐ\/ngày trong 15 ngày còn lại/);
  assert.match(text, /7 ngày qua so với 7 ngày trước: bán 1 → 35 \(\+3400%\) · Online 41 → 24 \(-41%\)/);
  assert.match(text, /CHẨN ĐOÁN\n• Chỗ nghẽn là khâu đưa HĐ lên Online/);
  assert.match(text, /Đại Lý: 10 HĐ · hủy 10% · đã Online 80% · bán 7 ngày 0 → 0 → chất lượng tốt/);
  assert.match(text, /Nên dồn lực: Đại Lý/);
  assert.match(text, /FaceBook ADS hủy 50%: bắt buộc gọi xác nhận .* \(nhiều HĐ nhất: DNG\.Nhannt137 10\)/);
  assert.match(text, /NHÂN SỰ YẾU 4 NGÀY LÀM VIỆC \(12, 14, 15, 16\/12\)/);
  assert.match(text, /Có bán nhưng không lên Online → rà từng HĐ tồn:\n• ⚑ DNG\.Hoantt \(B2\) · bán 1·0·2·3 = 6 · Online 1·0·0·1 = 2 \(2\/6 cần, 36%\)/);
  assert.match(text, /thiếu đầu vào, giao chỉ tiêu tiếp cận theo kênh:\n• ⚑ DNG\.Nhannt137 \(B2\) · bán 1·0·0·3 = 4 · Online 0·1·0·0 = 1 \(1\/8 cần, 13%\) · hủy 33%/);
  assert.match(text, /DNG\.Tienna2: Online 4 ngày 1 → 6 \(đang lên\)/);
  assert.match(text, /DNG\.Namnh170: Online 4 ngày 9\/5 cần/);
  assert.match(text, /VIỆC NÊN LÀM HÔM NAY\n• Đưa 2 HĐ hẹn hôm nay lên Online: .*Đo cuối ngày: ≥2\/2/);
  assert.match(text, /Chốt cứu hay hủy trước 12h 1 HĐ treo \(quá hẹn, Dự Kiến Hủy hoặc đã báo Hủy\): DNG\.Hoantt 1 \(H2\)/);
  assert.match(text, /Rà từng HĐ tồn với DNG\.Hoantt/);
  assert.match(text, /Kéo sớm 1 HĐ hẹn sau 24\/12/);
  assert.match(text, /TP gặp trực tiếp DNG\.Hoantt, DNG\.Nhannt137/);
  assert.match(text, /Ghi nhận DNG\.LanMH2 trước phòng: Online 4 ngày tăng 0 → 6/);
  assert.match(text, /Chưa gửi báo cáo ngày 16\/12\/2026: DNG\.Nhannt137/);
  assert.doesNotMatch(text, /NoGoal/);
});

test('brief still works without department target, channel data or daily-report data', () => {
  const text = morningBriefText(buildMorningBrief({ ...input, target: null, people: people.map(p => ({ ...p, deals: [] })) }, null));
  assert.match(text, /chưa có cam kết phòng/);
  assert.doesNotMatch(text, /BÁO CÁO NGÀY|KÊNH BÁN/);
});

test('send times, tone bands and department rank', () => {
  assert.equal(briefTimeFor('manager'), '08:45'); assert.equal(briefTimeFor('lead'), '07:45'); assert.equal(briefTimeFor('staff'), '07:45');
  assert.deepEqual(['praise', 'encourage', 'remind', 'direct', 'neutral'], [132, 90, 70, 40, null].map(briefTone));
  assert.deepEqual(departmentRank(people, 'dng.tienna2'), { rank: 3, total: 6 });
});

test('staff with low sales gets a sales target and practical channel advice, only own data', () => {
  const text = morningBriefText(buildStaffBrief(input, 'DNG.Nhannt137', late));
  assert.match(text, /4 ngày làm việc gần nhất \(12, 14, 15, 16\/12\): bán 1·0·0·3 = 4 · Online 0·1·0·0 = 1 \(cần khoảng 8\)/);
  assert.match(text, /NHẬN ĐỊNH\n• Cả bán \(4\) và Online \(1\) đều thấp/);
  assert.match(text, /Tỷ lệ hủy 33% \(7\/21 HĐ tạo trong tháng\)/);
  assert.match(text, /Trước 9h gọi khách và kỹ thuật cho 1 HĐ hẹn hôm nay: N1 \(8h-10h\)/);
  assert.match(text, /Cập nhật ngày hẹn cho 1 HĐ ở tab HĐ tồn: N2/);
  assert.match(text, /Bán mới tối thiểu 3 HĐ hôm nay; 4 ngày qua bán 1·0·0·3/);
  assert.match(text, /KÊNH BÁN CỦA BẠN\n• FaceBook ADS: 10 HĐ thì hủy 5/);
  assert.match(text, /Thêm kênh Đại Lý \(cả phòng hủy 10%, 80% đã Online\): Mỗi ngày nhắn hoặc ghé 2–3 đối tác/);
  assert.match(text, /Báo cáo ngày 16\/12\/2026: quá hạn chưa gửi/);
  assert.match(text, /Bạn đang thiếu khách mới/);
  for (const other of ['Hoantt', 'Namnh170', 'LanMH2', 'Tienna2']) assert.doesNotMatch(text, new RegExp(other));
});

test('staff who sells but does not get Online is told to work the pending list first', () => {
  const text = morningBriefText(buildStaffBrief(input, 'DNG.Hoantt', null));
  assert.match(text, /Bạn vẫn bán được \(6 HĐ\) nhưng chỉ 2 HĐ lên Online/);
  assert.match(text, /Trước 12h chốt cứu hay hủy: H2 hẹn 10\/12, quá 7 ngày · tạo 43 ngày · Dự Kiến Hủy/);
  assert.match(text, /Gọi xin lắp sớm 1 HĐ hẹn xa: H3 \(28\/12\)/);
  assert.match(text, /LỊCH ONLINE TUẦN NÀY\n• 19\/12: H4\n• Lên hết cùng HĐ hẹn hôm nay là \+2 Online → 26\/45/);
  assert.doesNotMatch(text, /Bán mới tối thiểu/);
});

test('staff on pace gets praise', () => {
  const text = morningBriefText(buildStaffBrief(input, 'DNG.Namnh170', null));
  assert.match(text, /Bạn đang đạt nhịp: 9 Online/);
});

test('lead brief covers own team only, with today appointments, measures and channel tips', () => {
  const text = morningBriefText(buildLeadBrief(input, 'DNG.Namnh170', late));
  assert.match(text, /Bản tin sáng Bầy 2/);
  assert.match(text, /% cam kết theo bầy: Bầy 2 43% · Bầy 3 17%/);
  assert.match(text, /THÀNH VIÊN · 4 NGÀY LÀM VIỆC/);
  assert.match(text, /DNG\.Nhannt137 · bán 1·0·0·3 = 4 .* · Thiếu đầu vào/);
  assert.match(text, /Hẹn hôm nay · DNG\.Hoantt: H1 \(15h30-17h30\)/);
  assert.match(text, /Đo 17h30: ≥2\/2 HĐ hẹn hôm nay lên Online/);
  assert.match(text, /DNG\.Nhannt137 thiếu đầu vào → Thêm kênh Đại Lý/);
  assert.match(text, /Báo cáo ngày 16\/12\/2026: DNG\.Nhannt137 \(quá hạn chưa gửi\)/);
  assert.match(text, /KẾT QUẢ \(CỦA BẠN\)/);
  assert.doesNotMatch(text, /LanMH2|NoGoal/);
});

test('late-fee tracker section lists whole department debtors and yesterday violations', () => {
  const section = lateFeeSection({ count: 3, paid: 20000, remaining: 40000, debtors: [{ acc: 'DNG.Tienna2', paid: 0, remaining: 20000 }, { acc: 'DNG.LanMH2', paid: 20000, remaining: 20000 }],
    violatorsYesterday: [{ acc: 'DNG.Tienna2', state: 'overdue' }, { acc: 'DNG.LanMH2', state: 'late' }] }, '2026-12-12');
  const text = section.lines.join('\n');
  assert.match(text, /Còn nợ: DNG\.Tienna2 20\.000đ, DNG\.LanMH2 20\.000đ/);
  assert.match(text, /Vi phạm báo cáo ngày 12\/12\/2026: DNG\.Tienna2 \(quá hạn chưa gửi\), DNG\.LanMH2 \(gửi trễ\)/);
  assert.match(lateFeeSection(null, '2026-12-12').lines[0], /Chưa tải được/);
});

test('brief is rebuilt when newer contract data arrives the same morning', () => {
  const record = { day: '2026-12-16', dataAt: '2026-12-16T00:29:49Z' };
  const at = s => new Date(s);
  assert.equal(briefNeedsRefresh(record, '2026-12-16T00:29:49Z', at('2026-12-16T02:00:00Z')), false); // same data
  assert.equal(briefNeedsRefresh(record, '2026-12-16T01:40:00Z', at('2026-12-16T02:00:00Z')), true); // new import 08:40, now 09:00
  assert.equal(briefNeedsRefresh(record, '2026-12-16T05:10:00Z', at('2026-12-16T05:10:00Z')), false); // after 12:00 VN
  assert.equal(briefNeedsRefresh({ ...record, day: '2026-12-15' }, '2026-12-16T01:40:00Z', at('2026-12-16T02:00:00Z')), false); // other day
  assert.equal(briefNeedsRefresh({ day: '2026-12-16' }, '2026-12-16T01:40:00Z', at('2026-12-16T02:00:00Z')), false); // old record without stamp
  assert.equal(briefNeedsRefresh(record, '', at('2026-12-16T02:00:00Z')), false);
  assert.equal(briefDataTime('2026-12-16T00:29:49Z'), '07:29 16/12');
});

test('senior staff (13+ months) are held to 2 sales per working day and get a day-by-day view', () => {
  const senior = person('DNG.ManLM3', { team: '3', tenure: '13+ tháng', goal: 30, online: 14, days: days({ 12: [1, 2], 14: [0, 2], 15: [1, 1], 16: [0, 2] }) });
  const d = diagnosePerson(senior, input);
  assert.equal(d.status, 'duoi_chuan_ban'); // Online đủ nhịp nhưng bán 1·0·1·0
  assert.equal(d.daysMet, 0);
  assert.deepEqual(dailyLines(d), ['12/12 (T7): bán 1/2 ✗ · Online 2/1 ✓', '14/12 (T2): bán 0/2 ✗ · Online 2/1 ✓', '15/12 (T3): bán 1/2 ✗ · Online 1/1 ✓', '16/12 (T4): bán 0/2 ✗ · Online 2/1 ✓']);
  assert.equal(diagnosePerson({ ...senior, days: days({ 12: [2, 2], 14: [2, 2], 15: [1, 1], 16: [2, 2] }) }, input).status, 'tot');
  assert.equal(diagnosePerson({ ...senior, tenure: '5 tháng' }, input).status, 'tot'); // chưa có chuẩn bán cố định
  const all = { ...input, people: [...people, senior] };
  const staff = morningBriefText(buildStaffBrief(all, 'DNG.ManLM3', null));
  assert.match(staff, /chuẩn bán 2 HĐ\/ngày nhưng 4 ngày làm việc gần nhất chỉ đạt chuẩn 0\/4 ngày \(bán 1·0·1·0\)/);
  assert.match(staff, /TỪNG NGÀY \(4 NGÀY LÀM VIỆC GẦN NHẤT\)\n• 12\/12 \(T7\): bán 1\/2 ✗/);
  assert.match(staff, /Bán mới tối thiểu 2 HĐ hôm nay \(chuẩn thâm niên 13\+ tháng\)/);
  const tp = morningBriefText(buildMorningBrief(all, null));
  assert.match(tp, /Thâm niên 13\+ tháng bán dưới chuẩn 2 HĐ\/ngày[^\n]*\n• DNG\.ManLM3 \(B3\) · bán 1·0·1·0 = 2 .*đạt chuẩn bán 2\/ngày: 0\/4 ngày/);
  assert.match(tp, /Giao chỉ tiêu bán tối thiểu 2 HĐ mỗi ngày và kiểm tra cuối ngày cho DNG\.ManLM3 \(đạt chuẩn 0\/4 ngày\)/);
});
