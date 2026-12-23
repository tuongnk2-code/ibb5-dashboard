import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REPLY_RULES, parseTzRow, sameText, minutesOf } from '../js/zaloMapsRules.js';
import { planTz, isWatch, syncCampaignId } from '../api/_zaloMapsTopZalo.js';
import { syncState } from '../api/_zaloMaps.js';

test('Bộ quy tắc khóa: 5/10/15 phút, không sửa được lúc chạy, khớp hàm nhắc trên Supabase', () => {
  assert.deepEqual([REPLY_RULES.remind1, REPLY_RULES.remind2, REPLY_RULES.escalate], [5, 10, 15]);
  assert.ok(Object.isFrozen(REPLY_RULES));
  assert.throws(() => { 'use strict'; REPLY_RULES.escalate = 60; });
  const sql = readFileSync(new URL('../supabase/ai-zalo-maps-sla.sql', import.meta.url), 'utf8');
  assert.match(sql, new RegExp(`mins >= ${REPLY_RULES.escalate} then 3 when r.mins >= ${REPLY_RULES.remind2} then 2`));
  assert.match(sql, new RegExp(`interval '${REPLY_RULES.remind1} minutes'`));
});

test('Đọc dòng trò chuyện Top Zalo (như ảnh anh gửi)', () => {
  const now = new Date('2026-12-16T10:30:00Z');
  assert.deepEqual(parseTzRow(['Vũ Loan-0982597656', '48 phút', 'em xem ai làm khu vực nhà chị thì bảo đến chỉnh lại'], now),
    { phone: '0982597656', name: 'Vũ Loan', preview: 'em xem ai làm khu vực nhà chị thì bảo đến chỉnh lại', own: false, mins: 48, unread: 0 });
  const own = parseTzRow(['Quốc Thắng-0397187813', '18 phút', 'Bạn: Hình ảnh'], now);
  assert.equal(own.own, true); assert.equal(own.preview, 'Hình ảnh');
  assert.equal(parseTzRow(['Sự Nguyễn-0974010123', 'Chưa có tin nhắn'], now), null);
  assert.equal(parseTzRow(['CHỢ CHUNG CƯ H...', '18 phút', 'Nguyenthihue: Khách vừa chia'], now), null);   // nhóm: không có SĐT
  assert.equal(parseTzRow(['Mĩ Tuyền-0965355679', '35 phút', 'Bạn: Hình ảnh', 'Ngọc Linh-0989568011'], now).phone, '0965355679');
  assert.equal(minutesOf('16:33', new Date('2026-12-16T09:40:00Z')), 7);   // 16:40 giờ VN
  assert.ok(sameText('Khách vừa chia ...', 'Khách vừa chia sẻ ảnh'));
});

test('Thời gian bị tách rời và ký hiệu icon không bị ghi thành tin khách trả lời', () => {
  const p = (...r) => parseTzRow(['Quốc Thắng-0397187813', ...r]);
  for (const r of [['18', 'phút', 'Bạn: Hình ảnh'], ['\uec66', '5', 'giờ', 'Bạn: Hình ảnh'], ['giờ', 'Bạn:', 'Hình ảnh'], ['2', 'ngày', 'trước', '\uec66', 'Bạn: Hình ảnh']])
    assert.deepEqual([p(...r).own, p(...r).preview], [true, 'Hình ảnh'], r.join('|'));
  assert.equal(p('18', 'phút', 'Bạn: x').mins, 18); assert.equal(p('5', 'giờ', 'Bạn: x').mins, 300);
  assert.equal(p('Bạn: Chào chị', '\uec66', '(Xin lỗi nếu làm phiền)').own, true);
  assert.deepEqual(p('18', 'phút', 'cho hỏi giá', '3'), { phone: '0397187813', name: 'Quốc Thắng', preview: 'cho hỏi giá', own: false, mins: 18, unread: 3 });   // khách trả lời thật
  assert.equal(p('2', '18', 'phút', 'alo').unread, 2);
  assert.deepEqual([p('2', 'tuần', 'Bạn: x').mins, p('2 tháng', 'Bạn: x').own], [20160, true]);
  for (const r of [['5', 'giờ'], ['ngày'], ['\uec66'], ['5', 'giờ', '\uec66']]) assert.equal(p(...r), null, r.join('|'));   // không đọc được tin → không ghi gì
});

test('Quyết định đồng bộ / phản hồi / đã xử lý', () => {
  const now = Date.parse('2026-12-16T10:00:00Z');
  const items = [
    { phone: '0982597656', preview: 'em xem ai làm', own: false, mins: 3 },
    { phone: '0397187813', preview: 'Hình ảnh', own: true, mins: 1 },
    { phone: '0909000111', preview: 'cho hỏi giá', own: false, mins: 0 },
    { phone: '0965355679', preview: 'ok em', own: false, mins: 9 },
  ];
  const contacts = [
    { id: 1, phone: '0982597656', reply_text: null, last_reply_at: null },
    { id: 2, phone: '0397187813', reply_text: 'alo', last_reply_at: '2026-12-16T09:50:00Z', handled_at: null },
    { id: 4, phone: '0965355679', reply_text: 'ok em', last_reply_at: '2026-12-16T09:51:00Z' },
  ];
  const p = planTz(items, contacts, now);
  assert.deepEqual(p.missing.map(i => i.phone), ['0909000111']);           // chưa có trên dashboard → tự đồng bộ
  assert.equal(p.replies.length, 1);
  assert.equal(p.replies[0].at, '2026-12-16T09:57:00.000Z');               // tính từ lúc khách nhắn (3 phút trước)
  assert.deepEqual(p.handled.map(h => h.c.id), [2]);                        // đã nhắn lại → dừng nhắc
});

test('Đồng bộ bắt buộc: thiếu máy theo dõi / GM Scanner là báo chưa đồng bộ', () => {
  const fresh = new Date().toISOString(), old = new Date(Date.now() - 3600e3).toISOString();
  assert.equal(isWatch({ name: 'Theo dõi Top Zalo 17/12/2026' }), true);
  assert.deepEqual(syncState({ tool: 'top_zalo', last_seen: fresh }, null, []).miss, ['Chưa cài máy theo dõi Top Zalo']);
  assert.equal(syncState({ tool: 'top_zalo', last_seen: fresh }, { last_seen: fresh }, []).ok, true);
  assert.deepEqual(syncState({ tool: 'chot_care', last_seen: old }, null, [{ tool: 'chot_care', started_at: fresh }]).miss, ['GM Scanner mất kết nối']);
  assert.equal(syncState({ tool: 'chot_care', last_seen: old }, null, []).ok, true);
  assert.equal(syncState({ tool: 'chot_care', last_seen: old }, null, [{ tool: 'chot_care', started_at: new Date(Date.now() - 5 * 3600e3).toISOString() }]).ok, true);   // quá 4 giờ                 // không chạy chiến dịch → không bắt
});

test('Mã chiến dịch tự đồng bộ đúng định dạng bảng', () => {
  const id = syncCampaignId('3f2a9c10-1111-2222-3333-444455556666', Date.parse('2026-12-18T03:00:00Z'));
  assert.match(id, /^tz-[0-9]{1,15}$/);
  assert.ok(id.startsWith('tz-20261218'));
});

test('Khách chỉ đồng ý kết bạn không phải là phản hồi; tin thật vẫn được ghi', () => {
  const head = 'Khách Mẫu-0900000000', p = (...r) => parseTzRow([head, ...r]);
  const contact = [{ id: 7, phone: '0900000000', reply_text: null, last_reply_at: null }];
  for (const r of [['3 giờ', head + ' đã đồng ý kết bạn'], ['3', 'giờ', head + ' đã đồng'], [head + ' đã', '1'], [head + ' đã đồng ý...']]) {
    assert.equal(p(...r).system, true, r.join('|'));
    const plan = planTz([p(...r)], contact);
    assert.deepEqual([plan.replies.length, plan.handled.length, plan.missing.length], [0, 0, 0]);
    assert.equal(planTz([p(...r)], []).missing.length, 1);                    // khách mới vẫn được đồng bộ
  }
  assert.equal(parseTzRow([head + ' đã đồng ý kết bạn']).system, true);       // máy theo dõi đọc riêng dòng thông báo
  for (const msg of ['đã nhận được em nhé', 'đã đồng ý kết bạn', 'ok em', 'Lan-0900000000 đã', head + ' đã lắp mạng rồi', 'gọi chị số 0900000000']) {
    const it = p('5 phút', msg);
    assert.equal(it.system, undefined, msg);
    assert.equal(planTz([it], contact).replies.length, 1, msg);
  }
});
