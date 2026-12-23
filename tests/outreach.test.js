import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mergeContact, stripReactions, cleanCampaign, cleanContact, cleanCommission, outreachIngest } from '../api/_outreach.js';

const KEY = 'k'.repeat(40);
function fakeAdmin(existing = []) {
  const calls = [];
  const q = (table) => {
    const state = { table, filters: [] };
    const api = {
      select() { return api; }, neq() { return api; }, eq(c, v) { state.filters.push([c, v]); return api; }, in() { return api; },
      update(v) { calls.push(['update', table, v]); return api; },
      upsert(rows, o) { calls.push(['upsert', table, rows, o]); return Promise.resolve({ data: null, error: null }); },
      maybeSingle() { return Promise.resolve({ data: table === 'outreach_ingest_keys' && state.filters[0][1] === createHash('sha256').update(KEY).digest('hex') ? { id: 'x', actor_id: 'a', revoked_at: null } : null, error: null }); },
      then(res) { return res({ data: table === 'outreach_contacts' ? existing : table === 'outreach_campaigns' ? [{ id: 'cc-1', segment: 'customer' }] : [], error: null }); },
    };
    return api;
  };
  return { from: q, calls };
}
const resMock = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; return r; };

test('cleanContact normalizes phone and rejects landlines', () => {
  assert.equal(cleanContact({ ccId: 70300, phone: '+84905000777' }).phone, '0905000777');
  assert.throws(() => cleanContact({ ccId: 70300, phone: '02363123456' }));
  assert.equal(cleanContact({ ccId: 1, phone: '0905000777', mapsUrl: 'javascript:alert(1)' }).maps_url, '');
});

test('cleanCampaign requires segment and time', () => {
  const c = cleanCampaign({ ccId: 70300, segment: 'customer', startedAt: Date.parse('2026-12-16T15:45:00Z'), test: true, phonesCount: 1 });
  assert.equal(c.id, 'cc-70300'); assert.equal(c.is_test, true);
  assert.throws(() => cleanCampaign({ ccId: 1, segment: 'x', startedAt: Date.now() }));
});

test('ingest rejects wrong key', async () => {
  const res = resMock();
  await outreachIngest({ method: 'POST', headers: { 'x-outreach-key': 'z'.repeat(40) }, body: {} }, res, fakeAdmin());
  assert.equal(res.code, 401);
});

test('ingest keeps manager status and marks replies', async () => {
  const admin = fakeAdmin([{ campaign_id: 'cc-1', phone: '0905000777', status: 'won', first_reply_at: '2026-12-16T15:00:00.000Z', reply_count: 3 }]);
  const res = resMock();
  await outreachIngest({ method: 'POST', headers: { 'x-outreach-key': KEY }, body: {
    campaigns: [{ ccId: 1, segment: 'customer', startedAt: Date.now(), name: 'T' }],
    contacts: [{ ccId: 1, phone: '0905000777', lastReplyAt: Date.now(), replyText: 'ok' }, { ccId: 1, phone: '0912345678', lastReplyAt: Date.now() }, { ccId: 1, phone: '0987654321' }] } }, res, admin);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const rows = admin.calls.find(c => c[0] === 'upsert' && c[1] === 'outreach_contacts')[2];
  assert.deepEqual(rows.map(r => r.status), ['won', 'replied', 'sent']);
  assert.equal(rows[0].reply_count, 3);
  assert.equal(rows[0].first_reply_at, '2026-12-16T15:00:00.000Z');
});

test('ingest drafts AI replies only for new reply text and returns them', async () => {
  const existing = [{ id: 7, campaign_id: 'cc-1', phone: '0905000777', name: 'Cà phê A', reply_text: 'giá bao nhiêu', status: 'replied', ai_for: null },
    { id: 8, campaign_id: 'cc-1', phone: '0912345678', reply_text: 'ok', status: 'replied', ai_for: 'ok' }];
  const admin = fakeAdmin(existing);
  const res = resMock(); const seen = [];
  const deps = { packages: async () => [{ loai: 'Internet', goi: 'Internet Giga', gia_thang: 195000 }],
    ai: async (row, seg) => { seen.push([row.id, seg]); return { ai_intent: 'hoi_gia', ai_reply: 'Dạ gói Internet Giga 195.000đ/tháng…', ai_package: 'Internet Giga', ai_next: 'Xin địa chỉ khảo sát' }; } };
  await outreachIngest({ method: 'POST', headers: { 'x-outreach-key': KEY }, body: {
    campaigns: [{ ccId: 1, segment: 'customer', startedAt: Date.now(), name: 'T' }],
    contacts: [{ ccId: 1, phone: '0905000777', lastReplyAt: Date.now(), replyText: 'giá bao nhiêu' }, { ccId: 1, phone: '0912345678', lastReplyAt: Date.now(), replyText: 'ok' }] } }, res, admin, deps);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.deepEqual(seen.map(s => s[0]), [7]);
  assert.equal(res.body.suggestions.length, 1);
  assert.equal(res.body.suggestions[0].intent, 'Hỏi giá');
  const upd = admin.calls.find(c => c[0] === 'update' && c[1] === 'outreach_contacts');
  assert.equal(upd[2].ai_for, 'giá bao nhiêu');
});

test('compactPackages keeps internet/camera with real prices', async () => {
  const { compactPackages } = await import('../api/_outreachAI.js');
  const out = compactPackages([{ type_name: 'Internet', name: 'Giga', price: { price: 195000, min_price: 195000, max_price: 195000 }, tagline: 'x', card_description: 'a\nb' },
    { type_name: 'Smart Tivi', name: 'TV', price: { price: 5e6 } }, { type_name: 'Internet', name: 'NoPrice', price: {} }]);
  assert.deepEqual(out.map(p => p.goi), ['Giga']);
});

test('cleanCommission validates rows', () => {
  assert.deepEqual(cleanCommission([{ service: 'Internet Only', amount: 300000 }]), [{ service: 'Internet Only', amount: 300000, unit: 'Dịch vụ' }]);
  assert.throws(() => cleanCommission([{ service: '', amount: 1 }]));
  assert.throws(() => cleanCommission([{ service: 'x', amount: -5 }]));
});

test('thả cảm xúc không tính là phản hồi, không đè tin nhắn thật', () => {
  const T1 = '2026-12-19T02:00:00.000Z', T2 = '2026-12-19T05:00:00.000Z', base = { ccId: 1, phone: '0905000777', zaloAccount: 'A' };
  const inc = (replyText, at = T2, replyCount = 1) => cleanContact({ ...base, firstReplyAt: Date.parse(at), lastReplyAt: Date.parse(at), replyText, replyCount });
  assert.deepEqual(stripReactions('alo | [chat.reaction]'), { text: 'alo', reacted: true });
  assert.deepEqual(stripReactions('[sticker]'), { text: '[sticker]', reacted: false });
  const none = mergeContact(inc('[chat.reaction]'), undefined, T2);
  assert.deepEqual([none.status, none.last_reply_at, none.first_reply_at, none.reply_count, none.reply_text], ['sent', null, null, 0, '']);
  assert.equal('reacted' in none, false);   // không phải cột trong bảng
  // dòng cũ đã lỡ ghi lượt thả cảm xúc → tự trả về "đã gửi"
  assert.equal(mergeContact(inc('[chat.reaction]'), { status: 'replied', reply_text: '[chat.reaction]', reply_count: 1, first_reply_at: T2, last_reply_at: T2 }, T2).status, 'sent');
  // đã nhắn thật trước đó → giữ nguyên tin và giờ (không nhắc lại 5/10/15 phút)
  const real = { status: 'replied', reply_text: 'cho xin giá', reply_count: 2, first_reply_at: T1, last_reply_at: T1, zalo_account: 'A' };
  const k = mergeContact(inc('[chat.reaction]', T2, 3), real, T2);
  assert.deepEqual([k.status, k.reply_text, k.last_reply_at, k.reply_count], ['replied', 'cho xin giá', T1, 2]);
  assert.equal(mergeContact(inc('cho xin giá | [chat.reaction]'), real, T2).last_reply_at, T1);
  // tin nhắn mới thật vẫn tính như cũ; trạng thái TP đã đặt được giữ
  assert.deepEqual([mergeContact(inc('ok em'), real, T2).last_reply_at, mergeContact(inc('[chat.reaction]'), { ...real, status: 'won' }, T2).status], [T2, 'won']);
});
