import test from 'node:test';
import assert from 'node:assert/strict';
import { scanRow, rangeOf } from '../api/_zaloMaps.js';
import { office3d } from '../js/zaloMapsOffice3d.js';
import { totalsOf, noteOf } from '../js/zaloMapsReports.js';

test('scanRow keeps only Vietnamese coordinates, rounds them and caps fields', () => {
  const r = scanRow({ jobId: 123, keywords: 'tạp hóa', points: [[16.071234, 108.2201], [48.8, 2.3], ['x', 1], [10.5, 106.7]], places: '19', phones: 12, startedAt: 1765950000000 });
  assert.equal(r.job_id, '123');
  assert.deepEqual(r.points, [[16.0712, 108.2201], [10.5, 106.7]]);
  assert.equal(r.places, 19);
  assert.ok(r.started_at.startsWith('2025') || r.started_at.startsWith('2026'));
  assert.equal(scanRow({}), null);
});

test('rangeOf uses Vietnam day bounds, swaps reversed dates and caps at 366 days', () => {
  const r = rangeOf({ from: '2026-12-17', to: '2026-12-01' });
  assert.equal(r.from, '2026-12-01');
  assert.equal(r.start, '2026-11-30T17:00:00.000Z');
  assert.equal(r.end, '2026-12-17T17:00:00.000Z');
  const big = rangeOf({ from: '2024-01-01', to: '2026-12-31' });
  assert.ok(Date.parse(big.end) - Date.parse(big.start) <= 366 * 86400e3);
  assert.match(rangeOf({ from: 'bad' }).from, /^\d{4}-\d{2}-\d{2}$/);
});

test('office3d draws one desk per person with acc labels, boss desk and alarms', () => {
  const desks = [
    { id: 'a', acc: 'DNG.BachND7', name: 'Bách', role: 'staff', today: { campaigns: 2 }, late: 1 },
    { id: 'b', acc: 'DNG.HoaNTB6', name: 'Hòa', role: 'lead', today: {}, waiting: 2 },
    { id: 'm', acc: 'TP', name: 'Trưởng phòng', role: 'manager', today: {} },
  ];
  const svg = office3d(desks, d => ({ cls: d.id === 'a' ? 'scan' : 'idle', label: 'x' }));
  assert.equal((svg.match(/role="button"/g) || []).length, 3);
  assert.match(svg, /DNG\.BachND7/);
  assert.match(svg, /zm3-alarm/);
  assert.match(svg, /⏳ 2 chờ/);
  assert.match(svg, /zm3-ring/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('totals and notes', () => {
  const rows = [{ acc: 'A', sent: 100, replies: 5, handled: 4, late: 1, scans: 1 }, { acc: 'B', sent: 0, replies: 0, scans: 0, campaigns: 0 }];
  const t = totalsOf(rows);
  assert.equal(t.sent, 100); assert.equal(t.rate, 5);
  assert.match(noteOf(rows[0]), /1 phản hồi chưa xử lý · 1 lần trễ/);
  assert.equal(noteOf(rows[1]), 'Chưa hoạt động trong kỳ');
});

test('linksOf shows only what is really happening', async () => {
  const { linksOf } = await import('../js/zaloMapsOffice3d.js');
  assert.deepEqual(linksOf({ device: { online: true, status: { status: 'running' }, tool: 'chot_care' } }).map(l => l.hub), ['maps']);
  assert.deepEqual(linksOf({ flow: { source: 'import', tool: 'top_zalo', phones: 50, sent: null } }).map(l => l.hub), ['import', 'topzalo']);
  assert.deepEqual(linksOf({ flow: { source: 'maps', tool: 'chot_care', phones: 50, sent: 50 } }), []);   // gửi xong: không còn liên kết
  assert.deepEqual(linksOf({ late: 1, device: { tool: 'top_zalo' } }), [{ hub: 'reply', from: 'topzalo', late: true, n: 1 }]);
  assert.deepEqual(linksOf({ device: { online: false, status: { status: 'running' } } }), []);
});

test('sendingActive: chiến dịch đứng yên không tính đang gửi', async () => {
  const { sendingActive } = await import('../api/_zaloMaps.js');
  const now = Date.parse('2026-12-17T09:00:00Z');
  const c = (min, o = {}) => ({ phones_count: 1, sent_success: 0, sent_failed: 0, started_at: new Date(now - min * 60e3).toISOString(), ...o });
  assert.equal(sendingActive(c(10), now), true);
  assert.equal(sendingActive(c(180), now), false);
  assert.equal(sendingActive(c(180, { phones_count: 998, sent_success: 539 }), now), true);
  assert.equal(sendingActive(c(600, { phones_count: 998, sent_success: 539 }), now), false);
  assert.equal(sendingActive(c(5, { sent_success: 1 }), now), false);
});

test('Trưởng phòng chỉ nối khi giao việc cho nhân sự', async () => {
  const { assignLinks } = await import('../api/_zaloMaps.js');
  const { linksOf } = await import('../js/zaloMapsOffice3d.js');
  const now = Date.parse('2026-12-17T09:00:00Z');
  const tasks = [{ id: 't1', created_by: 'tp', due_date: '2026-12-16', due_time: null }, { id: 't2', created_by: 'tp', due_date: null }];
  const asg = [{ task_id: 't1', assignee_id: 'hoa' }, { task_id: 't2', assignee_id: 'hoa' }, { task_id: 't2', assignee_id: 'bach' }, { task_id: 't2', assignee_id: 'ngoai' }];
  assert.deepEqual(assignLinks(tasks, asg, ['tp', 'hoa', 'bach'], now), [{ id: 'hoa', n: 2, late: true }, { id: 'bach', n: 1, late: false }]);
  // TP có chiến dịch đang gửi nhưng không giao việc → không có đường nào gắn với TP
  assert.deepEqual(linksOf({ role: 'manager', flow: { source: 'import', tool: 'chot_care', phones: 5, sent: 0 }, device: { online: true, status: { status: 'running' } } }), []);
  assert.deepEqual(linksOf({ role: 'manager', assigns: [{ id: 'hoa', n: 1, late: false }] }), [{ hub: 'assign', to: 'hoa', n: 1, late: false }]);
});

test('maskPhone chỉ để lộ 3 số cuối', async () => {
  const { maskPhone } = await import('../api/_zaloMaps.js');
  assert.equal(maskPhone('0905123456'), '•••••••456');
  assert.equal(maskPhone(''), '');
});

test('Địa bàn khai thác: ghép phiên quét, kết quả chiến dịch, phát hiện trùng tuyến', async () => {
  const { sessionsFromCommands, territoryOf, parseScanText, areaKey } = await import('../api/_zaloMaps.js');
  assert.deepEqual(parseScanText('quán cafe, huỳnh văn nghệ, đà nẵng'), { keywords: 'quán cafe', place: 'huỳnh văn nghệ', province: 'đà nẵng' });
  assert.equal(areaKey('đường Huỳnh Văn Nghệ'), areaKey('huỳnh văn nghệ'));
  const cmd = (p, type, at, text) => ({ profile_id: p, type, created_at: at, args: text ? { text } : {} });
  const cmds = [
    cmd('bach', 'plan', '2026-12-17T06:42:41Z', 'quán tạp hoá, đường huỳnh văn nghệ, đà đãng'), cmd('bach', 'confirm', '2026-12-17T06:42:47Z'),
    cmd('hoa', 'plan', '2026-12-17T07:14:22Z', 'quán cafe, huỳnh văn nghệ, đà nẵng'), cmd('hoa', 'confirm', '2026-12-17T07:15:36Z'),
    cmd('hoa', 'plan', '2026-12-17T08:45:59Z', 'quán cafe, đường huỳnh văn nghệ, đà nẵng'), cmd('hoa', 'confirm', '2026-12-17T08:46:07Z'),
  ];
  const events = [{ profile_id: 'bach', kind: 'done', text: 'Quét xong 19 địa điểm', created_at: '2026-12-17T06:44:15Z' },
    { profile_id: 'hoa', kind: 'done', text: 'Quét xong 115 địa điểm', created_at: '2026-12-17T08:50:40Z' }];
  const s = sessionsFromCommands(cmds, events);
  assert.equal(s.length, 2);                               // lần chạy lại không kết quả của Hòa được bỏ
  const camps = [{ id: 'cc-70274', owner_id: 'bach', source: 'maps', phones_count: 4, sent_success: 2, started_at: '2026-12-17T06:51:50Z' }];
  const contacts = [{ campaign_id: 'cc-70274', status: 'replied', ward: 'Phường Ngũ Hành Sơn' }, { campaign_id: 'cc-70274', status: 'sent', ward: 'Phường Ngũ Hành Sơn' }];
  const areas = territoryOf(s, camps, contacts, id => id.toUpperCase());
  assert.equal(areas.length, 1);
  assert.equal(areas[0].overlap, true);
  assert.equal(areas[0].places, 134);
  assert.equal(areas[0].sent, 2);
  assert.equal(areas[0].replies, 1);
  assert.equal(areas[0].province, 'Đà Nẵng');
  assert.deepEqual(areas[0].staff.map(x => x.acc).sort(), ['BACH', 'HOA']);
});

test('Đếm data trùng: giữa nhân sự và tự quét lại', async () => {
  const { dupStats, markSessionDup, scanRow } = await import('../api/_zaloMaps.js');
  const k = i => String(i).padStart(12, 'a');
  const s1 = { profile_id: 'bach', points: [[16, 108, k(1), k(91)], [null, null, k(2), ''], [16, 108, k(3), '']] };
  const s2 = { profile_id: 'hoa', points: [[16, 108, k(1), k(91)], [16, 108, k(4), '']] };
  const s3 = { profile_id: 'hoa', points: [[16, 108, k(4), '']] };
  const old = { profile_id: 'x', points: [] };
  const d = dupStats([s1, s2, s3, old]);
  assert.deepEqual(d, { measured: 3, sessions: 4, total: 6, unique: 4, dup: 2, cross: 1, self: 1, crossPhones: 1 });
  markSessionDup([s1, s2, s3]);
  assert.equal(s1.dupOthers, 1); assert.equal(s3.dupOthers, 0);
  // scanRow giữ mã cả khi điểm không có toạ độ, bỏ mã sai định dạng
  const r = scanRow({ jobId: '1', points: [[null, null, k(5), ''], [16.1, 108.2, 'xyz', ''], [16.1, 108.2]] });
  assert.deepEqual(r.points, [[null, null, k(5), ''], [16.1, 108.2], [16.1, 108.2]]);
});

test('Phạm vi xem theo bầy có trong ô chọn', async () => {
  const { rangeBar } = await import('../js/zaloMapsReports.js');
  const html = rangeBar({ from: '2026-12-17', to: '2026-12-17', who: 'team:2' }, [{ id: 'a', acc: 'DNG.Hoantt', team: 2 }, { id: 'b', acc: 'DNG.BachND7', team: 1 }]);
  assert.match(html, /value="team:2" selected/);
  assert.match(html, /Bầy 1 \(1 người\)/);
  assert.match(html, /Cả phòng/);
});

test('Thống kê gom theo cấu trúc bầy của dashboard', async () => {
  const { groupByTeam, statsTable } = await import('../js/zaloMapsReports.js');
  const { byTeamOrder } = await import('../api/_zaloMaps.js');
  const people = [{ acc: 'DNG.BachND7' }, { acc: 'TP' }, { acc: 'DNG.Vypv' }, { acc: 'DNG.Hoantt' }].sort(byTeamOrder);
  assert.deepEqual(people.map(p => p.acc), ['DNG.Vypv', 'DNG.Hoantt', 'DNG.BachND7', 'TP']);
  const z = { scans: 0, places: 0, placePhones: 0, campaigns: 0, campMaps: 0, campImport: 0, phones: 0, sent: 0, failed: 0, replies: 0, rate: 0, handled: 0, positive: 0, won: 0, late: 0 };
  const rows = [{ ...z, acc: 'DNG.HoaNTB6', team: 3, sent: 5 }, { ...z, acc: 'DNG.BachND7', team: 3, sent: 2 }, { ...z, acc: 'DNG.Vypv', team: 1 }, { ...z, acc: 'TP', team: null }];
  assert.deepEqual(groupByTeam(rows).map(g => g.team), [1, 3, null]);
  const html = statsTable({ rows, range: { from: '2026-12-17', to: '2026-12-17' } });
  assert.match(html, /TỔNG BẦY 3/);
  assert.match(html, /TỔNG PHÒNG/);
  assert.ok(html.indexOf('Bầy 1') < html.indexOf('Bầy 3'));
});

test('uSeats: 3 bầy xếp chữ U, không trùng chỗ, không sót người', async () => {
  const { uSeats } = await import('../js/zaloMapsOffice3d.js');
  const { STAFF_ROSTER } = await import('../js/staffRoster.js');
  const staff = STAFF_ROSTER.map(p => ({ id: p.acc, acc: p.acc, team: p.team }));
  const { seats, zones } = uSeats(staff), of = t => seats.filter(s => s.d.team === t);
  assert.equal(new Set(seats.map(s => s.d.id)).size, staff.length);
  for (const z of zones) assert.equal(z.n, staff.filter(s => s.team === z.team).length);
  assert.ok(of(1).every(s => s.x < Math.min(...of(2).map(b => b.x))));
  assert.ok(of(3).every(s => s.x > Math.max(...of(2).map(b => b.x))));
  assert.ok(of(2).every(s => s.z < Math.min(...[...of(1), ...of(3)].map(b => b.z))));
  for (const a of seats) for (const b of seats) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 2);
  assert.equal(uSeats(staff.filter(s => s.team === 3)).seats.length, of(3).length);   // trưởng bầy chỉ thấy bầy mình
  assert.equal(uSeats([{ id: 'x', team: null }]).seats.length, 1);
});

test('office3d (bản dự phòng) không lỗi khi Trưởng phòng đang giao việc', () => {
  const svg = office3d([{ id: 'a', acc: 'A', team: 1, role: 'staff', today: {} }, { id: 'm', acc: 'TP', role: 'manager', today: {}, assigns: [{ id: 'a', n: 1 }] }], () => ({ cls: 'idle', label: 'x' }));
  assert.match(svg, /zm3-link/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('Thanh lọc: chỉ một mốc thời gian sáng, đúng mốc đang áp dụng', async () => {
  const { rangeBar, applyRange } = await import('../js/zaloMapsReports.js');
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10), month = today.slice(0, 7);
  const el = (data, attr, value) => ({ dataset: data, value, matches: s => s === attr });
  const lit = s => [...rangeBar(s, []).matchAll(/data-zr(?:="(\w+)"|-(\w+)) class="on"/g)].map(m => m[1] || m[2]);
  const s = { from: today, to: today, who: '' };
  assert.deepEqual(lit(s), ['today']);
  for (const k of ['7', 'month', 'today']) { applyRange(s, el({ zr: k })); assert.deepEqual(lit(s), [k]); }
  applyRange(s, el({}, '[data-zr-month]', month)); assert.deepEqual(lit(s), ['month']);   // ô chọn tháng (data-zr-month)
  assert.match(rangeBar(s, []), /data-zr="month" aria-pressed="false"/);
  applyRange(s, el({}, '[data-zr-from]', '2026-12-01')); assert.deepEqual(lit(s), ['from', 'to']);
});

test('Đèn nhân vật: sáng khi hoạt động / được giao việc / nhận data, còn lại tắt', async () => {
  const { workLight, workOf, linksOf } = await import('../js/zaloMapsOffice3d.js');
  const desks = [{ id: 'm', role: 'manager', assigns: [{ id: 'a', n: 2 }] }, { id: 'a' }, { id: 'b' }, { id: 'c' }];
  const w = workOf(desks, { assignedTo: [{ id: 'b', n: 5 }] }), L = d => workLight(d, w.get(d.id));
  assert.deepEqual(L({ id: 'a' }).why, ['2 việc TP giao']);
  // Trưởng bầy giao việc: cũng có đường nối, ghi rõ ai giao; TB vẫn giữ các đường chạy chiến dịch của mình
  const tb = { id: 't', role: 'lead', assigns: [{ id: 'a', n: 1, late: true }, { id: 'b', n: 1, late: false }], device: { online: true, status: { status: 'running' } } };
  assert.deepEqual(linksOf(tb).map(l => [l.hub, l.to]), [['assign', 'a'], ['assign', 'b'], ['maps', undefined]]);
  const w2 = workOf([...desks, tb]);
  assert.deepEqual(w2.get('a'), { task: 3, data: 0, late: true, by: 'TP + TB' });
  assert.deepEqual(workLight({ id: 'b' }, w2.get('b')).why, ['1 việc TB giao']);
  assert.deepEqual(L({ id: 'b' }).why, ['5 data được phân hôm nay']);
  assert.equal(L({ id: 'c', today: { campaigns: 0 }, device: { online: false } }), null);
  assert.ok(L({ id: 'c', device: { online: true } }));
  assert.ok(L({ id: 'c', today: { campaigns: 1 }, device: { online: false } }));
  assert.ok(L({ id: 'c', waiting: 1 }));
});

test('Nhân sự tự nạp data chạy Top Zalo: 95/95 vẫn là đang chạy khi còn khách mới về', async () => {
  const { selfRunning } = await import('../api/_zaloMaps.js'), { linksOf } = await import('../js/zaloMapsOffice3d.js');
  const now = Date.parse('2026-12-24T08:42:00Z'), t = m => new Date(now - m * 60e3).toISOString(), c = (m, by = 'Máy theo dõi Top Zalo') => ({ created_by: by, updated_at: t(m) });
  assert.equal(selfRunning(c(12), null, now), true); assert.equal(selfRunning(c(25), null, now), false); assert.equal(selfRunning(c(1, 'DNG.A'), null, now), false);
  assert.equal(selfRunning(c(40), { bot_seen: t(0), bot_status: { running: true } }, now), true);
  assert.equal(selfRunning(c(12), { bot_seen: t(0), bot_status: { running: false } }, now), false);
  assert.equal(selfRunning(c(12), { bot_seen: t(0), bot_status: { found: true } }, now), true);        // trợ lý không thấy nút Chạy gửi: theo nhịp khách về
  assert.equal(selfRunning(c(40), { bot_seen: t(9), bot_status: { running: true } }, now), false);     // trợ lý mất kết nối: không tin trạng thái cũ
  const f = { source: 'import', tool: 'top_zalo', phones: 95, sent: 95 };
  assert.deepEqual(linksOf({ role: 'staff', flow: { ...f, active: true, live: true } }).map(l => l.hub), ['import', 'topzalo']);
  assert.deepEqual(linksOf({ role: 'staff', flow: { ...f, active: false, live: false } }), []);
});
