import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMorningBrief, morningBriefDue, morningBriefText } from '../js/morningBriefModel.js';

test('due only from 08:45 Vietnam time and once per day', () => {
  assert.equal(morningBriefDue(new Date('2026-12-13T01:44:00Z'), null), null); // 08:44 VN
  assert.equal(morningBriefDue(new Date('2026-12-13T01:45:00Z'), null), '2026-12-13');
  assert.equal(morningBriefDue(new Date('2026-12-13T09:00:00Z'), '2026-12-13'), null);
  assert.equal(morningBriefDue(new Date('2026-12-13T09:00:00Z'), '2026-12-12'), '2026-12-13');
  assert.equal(morningBriefDue(new Date('2026-12-13T17:30:00Z'), '2026-12-13'), null); // 00:30 ngày 14 VN, chưa tới 08:45
});

const person = (acc, extra) => ({ acc, team: '1', tenure: '13+ tháng', goal: 30, sold: 10, online: 10, prev: 10, pending: 2, aged: 0, created: 10, cancel: 0, ...extra });
const input = {
  asOf: '2026-12-12', month: '2026-12', target: 500, online: 178, online7: 105, elapsed: 12, remaining: 19, onlineDay: 19, soldDay: 30,
  pending: 102, aged: 37, overdueAppointments: 4, expectedCancel: [{ id: 'DAAAR7192', staff: 'DNG.BachND7' }],
  people: [
    person('DNG.Hoantt', { goal: 45, online: 23 }),
    person('DNG.LanMH2', { online: 5, prev: 2, created: 13, cancel: 3, aged: 3 }),
    person('DNG.Tienna2', { goal: 40, online: 9, prev: 7, aged: 7 }),
    person('DNG.NoGoal', { goal: null, online: 1 }),
  ],
};

test('brief matches overview formulas and flags people by fixed rules', () => {
  const brief = buildMorningBrief(input, { count: 18, paid: 220000, remaining: 140000, missingYesterday: ['DNG.Vypv'], debtors: [{ acc: 'DNG.Vypv', paid: 0, remaining: 40000 }] });
  const text = morningBriefText(brief);
  assert.match(text, /Online tháng: 178\/500 \(36%\)/);
  assert.match(text, /Cần 17 HĐ\/ngày trong 19 ngày còn lại · TB 7 ngày gần nhất 15 HĐ\/ngày → thiếu khoảng 2 HĐ\/ngày/);
  assert.match(text, /Dự phóng cuối tháng: 463 HĐ \(93% KPI\), thiếu 37 HĐ/);
  assert.match(text, /ĐANG LÀM TỐT\n• DNG\.Hoantt: 23\/45 Online · dự kiến 132%/);
  assert.match(text, /DNG\.LanMH2: 5\/30 · dự kiến 43%/);
  assert.match(text, /DNG\.Tienna2: 9\/40 · dự kiến 58% · 7 HĐ tồn quá 7 ngày/);
  assert.match(text, /DNG\.LanMH2: hủy 3\/13 HĐ tạo trong tháng \(23%\)/);
  assert.match(text, /1 HĐ tồn đang “Dự Kiến Hủy”: DAAAR7192/);
  assert.match(text, /Chưa gửi báo cáo ngày 12\/12\/2026: DNG\.Vypv/);
  assert.match(text, /Còn nợ phạt: DNG\.Vypv 40\.000đ/);
  assert.doesNotMatch(text, /NoGoal/);
  assert.equal(brief.sections.at(-1).title, 'Việc nên làm hôm nay');
});

test('brief still works without department target or daily-report data', () => {
  const text = morningBriefText(buildMorningBrief({ ...input, target: null }, null));
  assert.match(text, /chưa có cam kết phòng/);
  assert.doesNotMatch(text, /BÁO CÁO NGÀY/);
});

import { buildLeadBrief, buildStaffBrief, lateFeeSection, briefTone, departmentRank, briefTimeFor } from '../js/morningBriefModel.js';
const team = (acc, t, extra) => person(acc, { team: t, ...extra });
const full = { ...input, people: [
  team('DNG.Hoantt', '2', { goal: 45, online: 23, pendingList: [{ id: 'H1', expected: '2026-12-13', result: '' }] }),
  team('DNG.Tienna2', '2', { goal: 40, online: 9, prev: 7, aged: 7, pendingList: [{ id: 'T1', expected: '2026-12-10', result: '' }, { id: 'T2', expected: '', result: 'Dự Kiến Hủy' }] }),
  team('DNG.HoaNTB6', '3', { goal: 45, online: 15, created: 28, cancel: 6, pendingList: [] }),
  team('DNG.LanMH2', '3', { online: 5, prev: 2, created: 13, cancel: 3, aged: 3, pendingList: [] }),
] };
const late = { count: 3, paid: 20000, remaining: 40000, debtors: [{ acc: 'DNG.Tienna2', paid: 0, remaining: 20000 }, { acc: 'DNG.LanMH2', paid: 20000, remaining: 20000 }],
  violatorsYesterday: [{ acc: 'DNG.Tienna2', state: 'overdue' }, { acc: 'DNG.LanMH2', state: 'late' }], missingYesterday: ['DNG.Tienna2'] };

test('send times, tone bands and department rank', () => {
  assert.equal(briefTimeFor('manager'), '08:45'); assert.equal(briefTimeFor('lead'), '07:45'); assert.equal(briefTimeFor('staff'), '07:45');
  assert.deepEqual(['praise', 'encourage', 'remind', 'direct', 'neutral'], [132, 90, 70, 40, null].map(briefTone));
  assert.deepEqual(departmentRank(full.people, 'dng.tienna2'), { rank: 3, total: 4 });
});

test('staff brief shows only own numbers, today work, warnings and a direct reminder when far behind', () => {
  const text = morningBriefText(buildStaffBrief(full, 'DNG.Tienna2', late));
  assert.match(text, /Online tháng: 9\/40 \(23%\) · dự kiến cuối tháng 58%/);
  assert.match(text, /Xếp hạng Online trong phòng: 3\/4/);
  assert.match(text, /Cần 2 Online\/ngày/);
  assert.match(text, /Đã qua ngày hẹn mà chưa Online: 1 HĐ \(T1\)/);
  assert.match(text, /Chưa có ngày hẹn: 1 HĐ \(T2\)/);
  assert.match(text, /Đang “Dự Kiến Hủy”: T2/);
  assert.match(text, /Báo cáo ngày 12\/12\/2026: quá hạn chưa gửi/);
  assert.match(text, /Còn nợ phạt báo cáo trễ: 20\.000đ/);
  assert.match(text, /đang chậm nhịp rõ \(dự kiến 58%\)/);
  for (const other of ['Hoantt', 'HoaNTB6', 'LanMH2']) assert.doesNotMatch(text, new RegExp(other));
});

test('staff ahead of pace gets praise', () => {
  const text = morningBriefText(buildStaffBrief(full, 'DNG.Hoantt', null));
  assert.match(text, /đang vượt nhịp, đứng hạng 1 phòng/);
  assert.match(text, /Hẹn Online hôm nay: 1 HĐ \(H1\)/);
});

test('lead brief covers own team only plus personal section', () => {
  const text = morningBriefText(buildLeadBrief(full, 'DNG.HoaNTB6', late));
  assert.match(text, /Bản tin sáng Bầy 3/);
  assert.match(text, /Online tháng: 20\/75/);
  assert.match(text, /Hạng bầy trong phòng: 2\/2/);
  assert.match(text, /DNG\.LanMH2: 5\/30 · dự kiến 43% · hạng 4\/4 · cần kèm sát/);
  assert.match(text, /Báo cáo ngày 12\/12\/2026: DNG\.LanMH2 \(gửi trễ\)/);
  assert.match(text, /KẾT QUẢ \(CỦA BẠN\)/);
  assert.doesNotMatch(text, /Tienna2|Hoantt/);
});

test('late-fee tracker section lists whole department debtors and yesterday violations', () => {
  const section = lateFeeSection(late, '2026-12-12');
  const text = section.lines.join('\n');
  assert.match(text, /Còn nợ: DNG\.Tienna2 20\.000đ, DNG\.LanMH2 20\.000đ/);
  assert.match(text, /Vi phạm báo cáo ngày 12\/12\/2026: DNG\.Tienna2 \(quá hạn chưa gửi\), DNG\.LanMH2 \(gửi trễ\)/);
  assert.match(lateFeeSection(null, '2026-12-12').lines[0], /Chưa tải được/);
});

import { briefNeedsRefresh, briefDataTime } from '../js/morningBriefModel.js';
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
