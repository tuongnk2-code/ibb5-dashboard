import test from 'node:test';
import assert from 'node:assert/strict';
import { tzFillArgs, botOnline, tzBotLine, tzJob, tzBotCommand, TZ_MAX_PHONES } from '../api/_zaloMapsTzBot.js';
import { parseCommand, HELP, lastTool } from '../api/_zaloMaps.js';

const IMG = 'https://qqmhcjoqubimhmggbtme.supabase.co/storage/v1/object/sign/zm-script-images/a/b.jpg?token=x';

test('tzFillArgs: chuẩn hoá số, bỏ trùng, giới hạn', () => {
  const { args } = tzFillArgs({ phones: ['0905 111 222', '+84905111222', '84912345678', '123', null], content: 'Xin chào\r\nDòng 2', images: [{ name: 'a/b.jpg', url: IMG }, { name: 'x', url: 'https://evil.com/x.jpg' }], label: 'KHTN', scriptCode: '3', campaignId: 'tz-1' });
  assert.deepEqual(args.phones, ['0905111222', '0912345678']);
  assert.equal(args.content, 'Xin chào\nDòng 2');
  assert.deepEqual(args.images, [{ name: 'a_b.jpg', url: IMG }]);
  assert.equal(args.scriptCode, 3);
  assert.equal(tzFillArgs({ phones: ['abc'] }).error, 'Không có số điện thoại hợp lệ.');
  const many = Array.from({ length: TZ_MAX_PHONES + 50 }, (_, i) => '09' + String(10000000 + i));
  assert.equal(tzFillArgs({ phones: many }).args.phones.length, TZ_MAX_PHONES);
});

test('botOnline / tzBotLine', () => {
  const now = new Date().toISOString();
  assert.equal(botOnline({ bot_seen: now }), true);
  assert.equal(botOnline({ bot_seen: new Date(Date.now() - 5 * 60e3).toISOString() }), false);
  assert.match(tzBotLine(null), /chưa cài/);
  assert.match(tzBotLine({ bot_seen: now, bot_version: '1.0.0', bot_status: { found: true, running: true, sent: 'Đã gửi: 5' } }), /đang kết nối.*bản 1\.0\.0.*đang chạy gửi \(Đã gửi: 5\)/);
  assert.match(tzBotLine({ bot_seen: now, bot_status: { found: false } }), /không thấy cửa sổ Top Zalo/);
});

// Supabase giả: ghi lại lệnh được chèn
function fakeAdmin(bot) {
  const inserted = [];
  const q = (rows) => { const o = { select: () => o, eq: () => o, is: () => o, like: () => o, not: () => o, order: () => o, limit: () => Promise.resolve({ data: rows, error: null }), insert: (r) => { inserted.push(r); return Promise.resolve({ data: null, error: null }); } }; return o; };
  return { inserted, from: () => q(bot ? [bot] : []) };
}
const checked = r => { if (r.error) throw r.error; return r.data; };

test('tzJob: chỉ xếp lệnh khi trợ lý đang kết nối', async () => {
  const off = fakeAdmin(null);
  assert.deepEqual(await tzJob(off, { profile_id: 'p' }, { phones: ['0905111222'] }, { checked, chatOf: async () => 1 }), { ok: true, queued: false, reason: 'Chưa cài Trợ lý Top Zalo' });
  const on = fakeAdmin({ id: 'd', bot_seen: new Date().toISOString() });
  const r = await tzJob(on, { profile_id: 'p' }, { phones: ['0905111222'], content: 'hi' }, { checked, chatOf: async () => 77 });
  assert.deepEqual(r, { ok: true, queued: true });
  assert.equal(on.inserted[0].type, 'tz_fill');
  assert.equal(on.inserted[0].chat_id, 77);
  assert.deepEqual(on.inserted[0].args.phones, ['0905111222']);
});

test('tzBotCommand: /chaytz, /dungtz', async () => {
  const on = fakeAdmin({ id: 'd', bot_seen: new Date().toISOString() });
  assert.match(await tzBotCommand(on, 'p', 5, '/chaytz', { checked }), /Chạy gửi/);
  assert.match(await tzBotCommand(on, 'p', 5, '/dungtz', { checked }), /Dừng gửi/);
  assert.deepEqual(on.inserted.map(r => r.type), ['tz_run', 'tz_stop']);
  const off = fakeAdmin(null);
  assert.match(await tzBotCommand(off, 'p', 5, '/chaytz', { checked }), /chưa cài/);
  assert.equal(off.inserted.length, 0);
});

test('lệnh Telegram /chaytz, /dungtz được nhận', () => {
  assert.equal(parseCommand('/chaytz').known, true);
  assert.equal(parseCommand('/dungtz').known, true);
  assert.match(HELP, /\/chaytz/);
});

test('máy mới giữ công cụ gửi của máy GM Scanner dùng gần nhất', async () => {
  const devices = [
    { profile_id: 'p', name: 'GM Scanner 1', tool: 'chot_care', last_seen: '2026-12-20T00:00:00Z' },
    { profile_id: 'p', name: 'GM Scanner 2', tool: 'top_zalo', last_seen: '2026-12-22T00:00:00Z', revoked_at: '2026-12-23T00:00:00Z' },
    { profile_id: 'p', name: 'GM Scanner chưa dùng', tool: 'chot_care', last_seen: null },
    { profile_id: 'q', name: 'GM Scanner', tool: 'chot_care', last_seen: '2026-12-23T00:00:00Z' },
    { profile_id: 'q', name: 'Theo dõi Top Zalo 22/12', tool: 'top_zalo', last_seen: '2026-12-24T00:00:00Z' }
  ];
  const admin = { from: () => { let r = devices; const o = {
    select: () => o, eq: (k, v) => { r = r.filter(x => x[k] === v); return o; },
    not: (k, op, v) => { r = r.filter(x => !x[k].startsWith(v.replace('%', ''))); return o; },
    order: (k, { ascending, nullsFirst }) => { assert.equal(ascending, false); assert.equal(nullsFirst, false); r = [...r].sort((a, b) => String(b[k] || '').localeCompare(String(a[k] || ''))); return o; },
    limit: n => Promise.resolve({ data: r.slice(0, n), error: null }) }; return o; } };
  assert.equal(await lastTool(admin, 'p'), 'top_zalo');    // máy dùng gần nhất, dù đã gỡ
  assert.equal(await lastTool(admin, 'q'), 'chot_care');   // không tính máy theo dõi
  assert.equal(await lastTool(admin, 'moi'), 'chot_care'); // chưa có máy nào
});

test('/dientz chỉ điền lại danh sách chưa điền được, còn mới, đã qua danh sách chặn', async () => {
  const run = async (last, gate) => {
    const inserted = [], bot = { id: 'd', bot_seen: new Date().toISOString() };
    const admin = { from: t => { const o = { insert: r => { inserted.push(r); return Promise.resolve({ data: null, error: null }); }, limit: () => Promise.resolve({ data: t === 'zm_devices' ? [bot] : last ? [last] : [], error: null }) };
      for (const k of ['select', 'eq', 'is', 'like', 'not', 'order']) o[k] = () => o; return o; } };
    const text = await tzBotCommand(admin, 'p', 1, '/dientz', { checked: r => r.data, gate });
    return { text, inserted };
  };
  const now = new Date().toISOString(), args = { phones: ['0905000001', '0905000002'], content: 'x', images: [] };
  const okGate = async () => ({ phones: new Set(['0905000002']) });
  const r = await run({ status: 'done', result: { ok: false }, args: { ...args }, created_at: now }, okGate);
  assert.deepEqual(r.inserted.map(x => [x.type, x.args.phones]), [['tz_fill', ['0905000001']]]);
  for (const [last, re] of [
    [null, /Chưa có danh sách/],
    [{ status: 'claimed', args, created_at: now }, /đang xử lý/],
    [{ status: 'done', result: { ok: true }, args, created_at: now }, /đã điền xong/],
    [{ status: 'done', result: { ok: false }, args: {}, created_at: now }, /quá 30 phút/],
    [{ status: 'done', result: { ok: false }, args, created_at: new Date(Date.now() - 31 * 60_000).toISOString() }, /quá 30 phút/]
  ]) { const x = await run(last, okGate); assert.match(x.text, re); assert.equal(x.inserted.length, 0); }
  const bad = await run({ status: 'done', result: { ok: false }, args: { ...args }, created_at: now }, async () => ({ error: 'lỗi', phones: new Set() }));
  assert.equal(bad.inserted.length, 0);
  assert.equal(parseCommand('/dientz').known, true);
});
