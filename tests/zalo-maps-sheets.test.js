import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheetUrl, csvUrl, parseCsv, sheetRows, fetchSheet, guiSheetNo, sheetCommand, sheetsText } from '../api/_zaloMapsSheets.js';
import { verLt, parseCommand } from '../api/_zaloMaps.js';

const ID = '1WBMOXCeo7Cdm8RtvcKqwamgBv0vVTLeAlZ_g_FI7I-4';

test('parseSheetUrl lấy mã trang tính và gid', () => {
  assert.deepEqual(parseSheetUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=958695459#gid=958695459`), { id: ID, gid: '958695459' });
  assert.deepEqual(parseSheetUrl(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`), { id: ID, gid: '0' });
  assert.equal(parseSheetUrl('https://example.com/x'), null);
  assert.equal(csvUrl({ sheet_id: ID, gid: '5' }), `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=5`);
});

test('parseCsv xử lý ngoặc kép, dấu phẩy và xuống dòng trong ô', () => {
  assert.deepEqual(parseCsv('a,"b, c","d ""e"""\r\n1,"x\ny",3'), [['a', 'b, c', 'd "e"'], ['1', 'x\ny', '3']]);
});

test('sheetRows dò cột theo tiêu đề, bỏ số bàn/không hợp lệ và số trùng', () => {
  const r = sheetRows(parseCsv('STT,Họ và tên,Số điện thoại,Địa chỉ\n1,Anh A,0905 123 456,12 Lê Duẩn\n2,Chị B,02363111222,x\n3,Anh C,+84905123456,y\n4,Chị D,84935111222,z'));
  assert.equal(r.phoneCol, 'Số điện thoại');
  assert.deepEqual(r.rows.map(x => x.phone), ['0905123456', '0935111222']);
  assert.equal(r.rows[0].name, 'Anh A');
  assert.equal(r.rows[0].address, '12 Lê Duẩn');
  assert.equal(r.noPhone, 1);
  assert.equal(r.dup, 1);
});

test('sheetRows không có tiêu đề: lấy cột có nhiều số di động nhất', () => {
  const r = sheetRows([['Quán A', '905111222'], ['Quán B', '0935222333'], ['', '']]);
  assert.deepEqual(r.rows.map(x => x.phone), ['0905111222', '0935222333']);
  assert.equal(r.phoneCol, 'cột 2');
});

test('fetchSheet báo rõ khi trang tính chưa mở quyền xem', async () => {
  const html = async () => ({ ok: true, status: 200, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => '<html>' });
  await assert.rejects(fetchSheet({ sheet_id: ID, gid: '0' }, html), /chưa mở quyền xem/);
  const csv = async url => { assert.match(url, /export\?format=csv&gid=0/); return { ok: true, status: 200, headers: { get: () => 'text/csv' }, text: async () => 'SĐT\n0905123456' }; };
  assert.equal((await fetchSheet({ sheet_id: ID, gid: '0' }, csv)).rows.length, 1);
});

test('guiSheetNo nhận tt, tt2, trang tinh 3', () => {
  assert.equal(guiSheetNo('tt khtn 3'), 1);
  assert.equal(guiSheetNo('tt2 doitac 5'), 2);
  assert.equal(guiSheetNo('trang tính 3 khtn 1'), 3);
  assert.equal(guiSheetNo('1 khtn 3'), 0);
  assert.equal(guiSheetNo('thu 3 0905123456'), 0);
});

test('verLt so sánh phiên bản GM Scanner', () => {
  assert.equal(verLt('3.8.1', '3.9.0'), true);
  assert.equal(verLt('3.9.0', '3.9.0'), false);
  assert.equal(verLt('3.10.0', '3.9.0'), false);
  assert.equal(verLt(null, '3.9.0'), true);
});

test('/trangtinh là lệnh máy chủ', () => {
  assert.deepEqual(parseCommand('/trangtinh xem 1'), { cmd: '/trangtinh', args: 'xem 1', known: true });
});

function fakeAdmin(rows = []) {
  let nextId = 1;
  const q = (state) => {
    const api = {
      select() { return api; }, order() { return api; },
      eq(k, v) { state.f.push(x => x[k] === v); return api; },
      insert(row) { rows.push({ id: nextId++, created_at: 'now', ...row }); return Promise.resolve({ data: null, error: null }); },
      delete() { state.del = true; return api; },
      then(res, rej) {
        const hit = rows.filter(x => state.f.every(f => f(x)));
        if (state.del) for (const h of hit) rows.splice(rows.indexOf(h), 1);
        return Promise.resolve({ data: state.del ? null : hit, error: null }).then(res, rej);
      },
    };
    return api;
  };
  return { rows, from: () => q({ f: [] }) };
}

test('sheetCommand thêm, kiểm tra, xóa trang tính', async () => {
  const admin = fakeAdmin();
  const csv = async () => ({ ok: true, status: 200, headers: { get: () => 'text/csv' }, text: async () => 'Tên,SĐT\nA,0905123456\nB,0935111222' });
  assert.match(await sheetCommand(admin, 'p1', '', csv), /chưa khai trang tính/);
  const added = await sheetCommand(admin, 'p1', `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7 KH cũ`, csv);
  assert.match(added, /Đã thêm tt1 · KH cũ/);
  assert.match(added, /2 số di động/);
  assert.equal(admin.rows[0].gid, '7');
  assert.match(await sheetCommand(admin, 'p1', `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`, csv), /đã có trong danh sách/);
  assert.match(await sheetCommand(admin, 'p1', 'xem 1', csv), /KH cũ: 2 số/);
  assert.match(await sheetCommand(admin, 'p2', '', csv), /chưa khai/);   // người khác không thấy
  assert.match(await sheetCommand(admin, 'p1', 'xoa 1', csv), /Đã xóa/);
  assert.equal(admin.rows.length, 0);
  assert.match(sheetsText([]), /Bất kỳ ai có đường liên kết/);
});

import { segmentOf, dateOf, parseSheetFilters, filterSheet, deviceText, checkText } from '../api/_zaloMapsSheets.js';
import { guiCodes } from '../api/_zaloMapsScripts.js';
import { COLUMNS } from '../scripts/make-data-template.mjs';

test('mẫu chung: hệ thống nhận đúng mọi cột của file mẫu', () => {
  const head = COLUMNS.map(c => c.h).join(',');
  const r = sheetRows(parseCsv(`${head}\n0905123456,Quán A,KH cũ,Chủ trọ - căn hộ,05/12/2026,Google Maps,12 Lê Duẩn,Hải Châu,Đà Nẵng,,\n0905000111,B,KHTN,Quán cà phê,20/12/2026,Khách giới thiệu,,,,,x`));
  assert.deepEqual(r.cols, { segment: true, group: true, date: true, source: true });
  assert.equal(r.phoneCol, 'SĐT');
  assert.equal(r.rows.length, 1);
  assert.equal(r.skipped, 1);
  assert.deepEqual({ ...r.rows[0] }, { phone: '0905123456', name: 'Quán A', address: '12 Lê Duẩn', ward: 'Hải Châu', segment: 'old', group: 'Chủ trọ - căn hộ', date: '2026-12-05', source: 'Google Maps' });
});

test('segmentOf, dateOf đọc kiểu gõ tay khác nhau', () => {
  assert.deepEqual(['KHTN', 'kh tiềm năng', 'Đối tác', 'DT', 'KH cũ', 'khách cũ', '', 'abc'].map(segmentOf), ['customer', 'customer', 'partner', 'partner', 'old', 'old', '', 'other']);
  assert.deepEqual(['21/12/2026', '1/2/26', '2026-12-05', '21/12/2026 10:30', '46000', 'x', '31/13/2026'].map(dateOf), ['2026-12-21', '2026-02-01', '2026-12-05', '2026-12-21', '2025-12-09', '', '']);
});

test('parseSheetFilters: đối tượng, nhóm, nguồn, khoảng ngày, tháng, qua năm', () => {
  assert.deepEqual(parseSheetFilters('tt2 KH cũ 3 nhom chu tro nguon maps tu 01/12 den 15/12', '2026-12-21'), { segment: 'old', group: 'chu tro', source: 'maps', from: '2026-12-01', to: '2026-12-15' });
  assert.deepEqual(parseSheetFilters('tt khtn 3 thang 11', '2026-12-21'), { segment: 'customer', from: '2026-11-01', to: '2026-11-31' });
  assert.deepEqual(parseSheetFilters('tt khtn 3 thang 12', '2027-01-05'), { segment: 'customer', from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(parseSheetFilters('tt doitac 5 ngay 28/12', '2027-01-05'), { segment: 'partner', from: '2026-12-28', to: '2026-12-28' });
  assert.equal(parseSheetFilters('tt khtn 3 tu 40/12').bad, 'tu 40/12');
});

test('filterSheet lọc đúng, dòng chưa ghi đối tượng tính là KHTN', () => {
  const r = { cols: { segment: true, group: true, date: true, source: true }, rows: [
    { phone: '0905000001', segment: 'old', group: 'Chủ trọ - căn hộ', date: '2026-12-05', source: 'Google Maps' },
    { phone: '0905000002', segment: 'old', group: 'Quán cà phê', date: '2026-12-05', source: 'Google Maps' },
    { phone: '0905000003', segment: '', group: 'Chủ trọ', date: '2026-11-20', source: '' },
    { phone: '0905000004', segment: 'old', group: 'Chủ trọ', date: '2026-12-20', source: '' },
  ] };
  assert.deepEqual(filterSheet(r, { segment: 'old', group: 'chu tro', from: '2026-12-01', to: '2026-12-15' }).rows.map(x => x.phone), ['0905000001']);
  assert.deepEqual(filterSheet(r, { segment: 'customer' }).rows.map(x => x.phone), ['0905000003']);
  assert.deepEqual(filterSheet(r, { source: 'google maps' }).rows.map(x => x.phone), ['0905000001', '0905000002']);
  const old = filterSheet({ cols: {}, rows: r.rows }, { segment: 'old', group: 'x' });
  assert.equal(old.rows.length, 4);                       // trang tính cũ không có cột → không lọc, báo rõ
  assert.match(old.notes.join(), /chưa có cột Đối tượng/);
});

test('deviceText bỏ phần lọc, khcu → khtn; guiCodes nhận khcu', () => {
  assert.equal(deviceText('tt2 KH cũ 3 nhom chu tro nguon maps tu 01/12 den 15/12 toida 200'), 'tt2 khtn 3 toida 200');
  assert.equal(deviceText('tt doitac 5 thang 12/2026'), 'tt doitac 5');
  assert.deepEqual(guiCodes('tt khcu 5 nhom quan 3'), [5]);
});

test('checkText nhắc khi trang tính chưa theo mẫu chung', () => {
  const r = sheetRows(parseCsv('SĐT\n0905123456'));
  assert.match(checkText({ name: 'Cũ' }, r), /Chưa theo mẫu chung/);
  const head = COLUMNS.map(c => c.h).join(',');
  const t = checkText({ name: 'Mới' }, sheetRows(parseCsv(`${head}\n0905123456,A,KH cũ,Quán cà phê,05/12/2026`)));
  assert.match(t, /Đối tượng: KH cũ 1/);
  assert.match(t, /Ngày nhập: 05\/12\/2026 → 05\/12\/2026/);
  assert.doesNotMatch(t, /Chưa theo mẫu/);
});
