import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { extractContacts, mobileOf, importTopZaloFile } from '../api/_zaloMapsImport.js';

const book = rows => { const b = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), 'S1'); return XLSX.write(b, { type: 'buffer', bookType: 'xlsx' }); };

test('mobileOf restores the leading zero Excel drops', () => {
  assert.equal(mobileOf(905123456), '0905123456');
  assert.equal(mobileOf('+84 905 123 456'), '0905123456');
  assert.equal(mobileOf('02363123456'), '');
});

test('extractContacts reads phones anywhere and names from the name column', () => {
  const buf = book([['STT', 'Họ và tên', 'Số điện thoại', 'Ghi chú'], [1, 'Quán A', 905000111, ''], [2, 'Shop B', '0905 000 222; 0900000017', ''], [3, 'Cty C', '02363812345', ''], [4, 'Trùng', '0905000111', '']]);
  const { contacts, landline } = extractContacts(buf);
  assert.deepEqual(contacts.map(c => c.phone), ['0905000111', '0905000222', '0900000017']);
  assert.equal(contacts[0].name, 'Quán A');
  assert.equal(landline, 1);
  const csv = Buffer.from('ten,sdt\nAnh Ba,0912345678\n');
  assert.equal(extractContacts(csv).contacts[0].phone, '0912345678');
});

test('importTopZaloFile drops numbers another staff contacted and returns a cleaned file', async () => {
  const inserted = [], files = [];
  const admin = {
    rpc: async (_n, a) => ({ data: a.p_phones.map(p => ({ phone: p, allowed: p !== '0905000222', owner_id: p === '0905000222' ? 'p2' : 'p1' })), error: null }),
    from: table => ({
      insert: async v => { inserted.push([table, v]); return { data: null, error: null }; },
      select() { return this; }, eq() { return this; }, upsert: async () => ({ data: null, error: null }),
      maybeSingle: async () => ({ data: table === 'growth_settings' ? { value: { sheet_id: 'x'.repeat(30), gid: '0' } } : null, error: null }), in: async () => ({ data: [{ id: 'p2', full_name: 'Nguyễn B' }], error: null }),
    }),
  };
  const buf = book([['Tên', 'SĐT'], ['Quán A', '0905000111'], ['Shop B', '0905000222'], ['Khách chặn', '0905000333']]);
  global.fetch = async url => String(url).includes('docs.google.com') ? new Response('Stt,SDT\n1,905000333\n', { headers: { 'content-type': 'text/csv' } }) : new Response(buf);
  const deps = { token: 'x', tg: async () => ({ file_path: 'f.xlsx' }), tgFile: async (_a, _c, name) => { files.push(name); }, logEvent: async () => {} };
  const text = await importTopZaloFile(admin, { pid: 'p1', chatId: 1, doc: { file_id: 'a', file_name: 'KHTN Hai Chau.xlsx', file_size: buf.length }, caption: '' }, deps);
  assert.match(text, /1 số được nhận/);
  assert.match(text, /Nguyễn B: 1/);
  assert.match(text, /loại 1 số/);          // số trong trang tính chặn
  const camp = inserted.find(i => i[0] === 'outreach_campaigns')[1];
  assert.equal(camp.source, 'import'); assert.equal(camp.tool, 'top_zalo'); assert.equal(camp.phones_count, 1); assert.match(camp.id, /^tz-\d+$/);
  assert.deepEqual(inserted.find(i => i[0] === 'outreach_contacts')[1].map(c => c.phone), ['0905000111']);
  assert.deepEqual(files, ['KHTN Hai Chau_da-loc.xlsx']);
  assert.match(await importTopZaloFile(admin, { pid: 'p1', chatId: 1, doc: { file_name: 'a.pdf', file_size: 10 } }, deps), /Chỉ nhận file Excel/);
});

test('reply file: caption "phanhoi" records replies for the staff member\'s own contacts', async () => {
  const { importRepliesFile, isReplyCaption } = await import('../api/_zaloMapsImport.js');
  assert.equal(isReplyCaption('phanhoi'), true);
  assert.equal(isReplyCaption('Phản hồi hôm nay'), true);
  assert.equal(isReplyCaption('KHTN Hải Châu'), false);
  const updates = [];
  const q = (data) => { const o = { select() { return o; }, eq() { return o; }, in() { return o; }, order() { return Promise.resolve({ data, error: null }); }, then(ok) { return ok({ data, error: null }); } }; return o; };
  const admin = { from: t => t === 'outreach_campaigns' ? q([{ id: 'tz-1' }])
    : { ...q([{ id: 9, phone: '0905000111', status: 'sent', reply_count: 0, first_reply_at: null, campaign_id: 'tz-1' }]), update: v => { updates.push(v); return { eq: async () => ({ data: null, error: null }) }; } } };
  const buf = book([['Số điện thoại', 'Tên', 'Nội dung'], ['0905000111', 'Quán A', 'cho xin báo giá'], ['0905999999', 'Người lạ', 'ok']]);
  global.fetch = async () => new Response(buf);
  const text = await importRepliesFile(admin, { pid: 'p1', doc: { file_id: 'a', file_name: 'phanhoi.xlsx', file_size: buf.length } },
    { token: 'x', tg: async () => ({ file_path: 'f' }), logEvent: async () => {} });
  assert.match(text, /Đã ghi nhận 1 khách/);
  assert.match(text, /1 số không có/);
  assert.equal(updates[0].reply_text, 'cho xin báo giá');
  assert.equal(updates[0].status, 'replied');
  assert.equal(updates[0].handled_at, undefined);   // quy tắc khóa: ghi nhận phản hồi = bắt đầu tính giờ nhắc, chưa phải đã xử lý
  assert.ok(updates[0].last_reply_at);
});
