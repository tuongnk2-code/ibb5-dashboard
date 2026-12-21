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
