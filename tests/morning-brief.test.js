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
  assert.match(text, /Đại Lý: 8 HĐ Online \(tạo 10, hủy 10%\) · Online 7 ngày 0 → 0 → chất lượng tốt/);
  assert.match(text, /Nên dồn lực: Đại Lý/);
  assert.match(text, /FaceBook ADS hủy 50%: bắt buộc gọi xác nhận .* \(nhiều HĐ nhất: DNG\.Nhannt137 10\)/);
  assert.match(text, /KÈM TỪNG NGƯỜI · 4 NGÀY LÀM VIỆC \(12, 14, 15, 16\/12\)/);
  assert.match(text, /• ⚑ DNG\.Hoantt \(B2\) · bán 1·0·2·3 · Online 1·0·0·1 \(2\/6 cần\) → bán được nhưng không lên Online → TP: ngồi cùng rà 1 HĐ treo\/quá hẹn\/chưa hẹn \(H2\) trước 10h.*giữ 1 HĐ hẹn hôm nay \(H1\).*gặp 1-1 chốt kế hoạch tuần có số/);
  assert.match(text, /• ⚑ DNG\.Nhannt137 \(B2\) · bán 1·0·0·3 · Online 0·1·0·0 \(1\/8 cần\) → bán không đều \(1·0·0·3\); phụ thuộc 1 kênh FaceBook ADS \(100% HĐ\); hủy 33%, nhiều nhất ở FaceBook ADS → TP: giao 1 HĐ\/ngày, kiểm tra 12h và 17h30; mở kênh Đại Lý/);
  assert.match(text, /DNG\.Tienna2: Online 4 ngày 1 → 6 \(đang lên\)/);
  assert.match(text, /DNG\.Namnh170: Online 4 ngày 9\/5 cần/);
  assert.match(text, /VIỆC NÊN LÀM HÔM NAY\n• Đưa 2 HĐ hẹn hôm nay lên Online: .*Đo cuối ngày: ≥2\/2/);
  assert.match(text, /Chốt cứu hay hủy trước 12h 1 HĐ treo \(quá hẹn, Dự Kiến Hủy hoặc đã báo Hủy\): DNG\.Hoantt 1 \(H2\)/);
  assert.match(text, /Kéo sớm 1 HĐ hẹn sau 24\/12/);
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
  assert.match(text, /⚑ DNG\.Nhannt137 · .*→ TB: .*mở kênh Đại Lý, giao số tiếp cận cụ thể.*báo TP để gặp 1-1/);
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

test('daily sales target: tenure floor (13+ → 2, under 13 → 1) raised by own history, with a day-by-day view', () => {
  const senior = person('DNG.ManLM3', { team: '3', tenure: '13+ tháng', goal: 30, online: 14, days: days({ 12: [1, 2], 14: [0, 2], 15: [1, 1], 16: [0, 2] }) });
  const d = diagnosePerson(senior, input);
  assert.equal(d.status, 'duoi_chuan_ban'); // Online đủ nhịp nhưng bán 1·0·1·0
  assert.equal(d.std.perDay, 2);
  assert.equal(d.daysMet, 0);
  assert.deepEqual(dailyLines(d), ['12/12 (T7): bán 1/2 ✗ · Online 2/1 ✓', '14/12 (T2): bán 0/2 ✗ · Online 2/1 ✓', '15/12 (T3): bán 1/2 ✗ · Online 1/1 ✓', '16/12 (T4): bán 0/2 ✗ · Online 2/1 ✓']);
  assert.equal(diagnosePerson({ ...senior, days: days({ 12: [2, 2], 14: [2, 2], 15: [1, 1], 16: [2, 2] }) }, input).status, 'tot');
  // Dưới 13 tháng: mục tiêu 1 HĐ/ngày.
  assert.equal(diagnosePerson({ ...senior, tenure: '5 tháng' }, input).std.perDay, 1);
  assert.equal(diagnosePerson({ ...senior, tenure: '5 tháng' }, input).status, 'duoi_chuan_ban');
  assert.equal(diagnosePerson({ ...senior, tenure: '5 tháng', days: days({ 12: [1, 2], 14: [1, 2], 15: [1, 1], 16: [0, 2] }) }, input).status, 'tot');
  // Lịch sử TB 2 HĐ/ngày → mục tiêu 3: bán 2·2·2·2 vẫn chưa đạt, và đang tụt so với chính mình nếu chỉ 1·0·1·0.
  const hist = {};
  for (let d0 = new Date(Date.UTC(2026, 9, 1)); d0 <= new Date(Date.UTC(2026, 11, 11)); d0.setUTCDate(d0.getUTCDate() + 1)) if (d0.getUTCDay()) hist[d0.toISOString().slice(0, 10)] = { sold: 2, online: 2 };
  const strong = { ...senior, days: { ...hist, ...days({ 12: [2, 2], 14: [2, 2], 15: [2, 1], 16: [2, 2] }) } };
  const h = { ...input, historyFrom: '2026-10-01' };
  const ds = diagnosePerson(strong, h);
  assert.equal(ds.std.perDay, 3);
  assert.equal(ds.histAvg, 2);
  assert.equal(ds.status, 'duoi_chuan_ban');
  const dropping = diagnosePerson({ ...senior, days: { ...hist, ...senior.days } }, h);
  assert.equal(dropping.trend, 'tut');
  const all = { ...h, people: [...people, { ...senior, days: { ...hist, ...senior.days } }] };
  const staff = morningBriefText(buildStaffBrief(all, 'DNG.ManLM3', null));
  assert.match(staff, /Mục tiêu của bạn là 3 HĐ bán mới mỗi ngày \(lịch sử của bạn TB 2 HĐ\/ngày\) nhưng 4 ngày làm việc gần nhất chỉ đạt 0\/4 ngày \(bán 1·0·1·0\)/);
  assert.match(staff, /Bán TB\/ngày: T10 2 · T11 2 · 10 ngày trước 2 · 4 ngày gần nhất 0.5 → đang tụt so với chính mình/);
  assert.match(staff, /TỪNG NGÀY \(4 NGÀY LÀM VIỆC GẦN NHẤT\)\n• 12\/12 \(T7\): bán 1\/3 ✗/);
  assert.match(staff, /Bán mới tối thiểu 3 HĐ hôm nay \(mục tiêu ngày, lịch sử của bạn TB 2 HĐ\/ngày\)/);
  const tp = morningBriefText(buildMorningBrief(all, null));
  assert.match(tp, /• DNG\.ManLM3 \(B3\) · bán 1·0·1·0 \(mục tiêu 3\/ngày, đạt 0\/4\) · Online 2·2·1·2 .*→ bán mới tụt \(TB 2 → 0\.5\/ngày\) → TP: hỏi 1-1 nguyên nhân/);
  const chronic = { ...senior, tenure: '5 tháng', days: { ...Object.fromEntries(Object.entries(hist).map(([k]) => [k, { sold: k.endsWith('5') ? 1 : 0, online: 0 }])), ...senior.days } };
  const dc = diagnosePerson(chronic, h);
  assert.equal(dc.chronicLow, true);
  assert.match(morningBriefText(buildMorningBrief({ ...h, people: [...people, chronic] }, null)), /DNG\.ManLM3 \(B3\) .*bán thấp kéo dài \(TB 0\.\d\/ngày, chuẩn 1\) → TP: kèm sát: đi cùng 1 buổi hoặc nghe 3 cuộc gọi/);
});

test('channel section ranks by Online minus cancellations and trends by Online date', () => {
  const d = (channel, created, cancelled, onlineDate) => ({ channel, created, cancelled, online: !cancelled && !!onlineDate, onlineDate: cancelled ? '' : onlineDate });
  const list = [
    ...Array.from({ length: 10 }, (_, i) => d('Top Zalo', '2026-11-20', i < 6, i >= 6 ? '2026-12-14' : '')),          // 4 Online, 6 hủy
    ...Array.from({ length: 9 }, (_, i) => d('Đại Lý', '2026-11-20', i < 1, i >= 1 && i < 7 ? (i < 4 ? '2026-12-05' : '2026-12-15') : '')), // 6 Online
  ];
  const ch = channelStats(list, '2026-12-16');
  const dl = ch.find(c => c.channel === 'Đại Lý'), tz = ch.find(c => c.channel === 'Top Zalo');
  assert.deepEqual([dl.onlineN, dl.onlPrev7, dl.onl7], [6, 3, 3]);
  assert.deepEqual([tz.onlineN, tz.onlPrev7, tz.onl7], [4, 0, 4]);
  const text = morningBriefText(buildMorningBrief({ ...input, people: [{ ...input.people[0], deals: list }] }, late));
  assert.ok(text.indexOf('Đại Lý: 6 HĐ Online (tạo 9, hủy 11%) · Online 7 ngày 3 → 3') < text.indexOf('Top Zalo: 4 HĐ Online (tạo 10, hủy 60%) · Online 7 ngày 0 → 4'));
  assert.match(text, /XẾP THEO SỐ ONLINE ĐÃ TRỪ HỦY/);
});
