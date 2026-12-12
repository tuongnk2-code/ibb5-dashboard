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
