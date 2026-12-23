import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanScript, tallyScripts, scriptsText, scriptDetail, scriptsForDevice } from '../api/_zaloMapsScripts.js';
import { cleanCampaign } from '../api/_outreach.js';

const S = [
  { code: 1, name: 'Chào quán cà phê', audience: 'customer', channels: ['chot_care', 'top_zalo'], contents: ['Chào anh/chị', 'Dạ em chào'], active: true, note: '' },
  { code: 2, name: 'Mời đối tác', audience: 'partner', channels: ['top_zalo'], contents: ['Mời hợp tác'], active: true, note: 'gửi kèm bảng hoa hồng' },
  { code: 3, name: 'Cũ', audience: 'customer', channels: ['chot_care'], contents: ['x'], active: false, note: '' },
];

test('cleanScript keeps 1–3 non-empty contents, valid channels and audience', () => {
  const r = cleanScript({ name: '  Chào  ', audience: 'old', channels: ['top_zalo', 'zalo_ca_nhan', 'top_zalo'], contents: ['', ' Nội dung A\r\ndòng 2 ', 'B', 'C', 'D'], note: 'n' });
  assert.deepEqual(r, { name: 'Chào', audience: 'old', channels: ['top_zalo'], contents: ['Nội dung A\ndòng 2', 'B', 'C'], images: [], active: true, note: 'n' });
  assert.equal(cleanScript({ name: 'a', audience: 'xyz', channels: ['chot_care'], contents: ['x'] }).audience, 'customer');
  assert.throws(() => cleanScript({ name: '', channels: ['chot_care'], contents: ['x'] }), /tên/);
  assert.throws(() => cleanScript({ name: 'a', channels: [], contents: ['x'] }), /kênh/);
  assert.throws(() => cleanScript({ name: 'a', channels: ['chot_care'], contents: ['  '] }), /nội dung/);
  assert.throws(() => cleanScript({ name: 'a', channels: ['chot_care'], contents: ['x'.repeat(2001)] }), /2000/);
});

test('tallyScripts counts campaigns, contacts and replies per script', () => {
  const t = tallyScripts([{ id: 'cc-1', script_code: 1 }, { id: 'tz-2', script_code: 1 }, { id: 'cc-3', script_code: 2 }],
    [{ campaign_id: 'cc-1', status: 'sent' }, { campaign_id: 'cc-1', status: 'replied' }, { campaign_id: 'tz-2', status: 'won' }, { campaign_id: 'cc-9', status: 'won' }]);
  assert.deepEqual(t[1], { camps: 2, contacts: 3, replied: 2, agreed: 1, won: 1 });
  assert.deepEqual(t[2], { camps: 1, contacts: 0, replied: 0, agreed: 0, won: 0 });
});

test('Telegram list shows only active scripts for the user tool', () => {
  const cc = scriptsText(S, 'chot_care');
  assert.match(cc, /1 · Chào quán cà phê \(2 bản thay phiên\)/);
  assert.doesNotMatch(cc, /Mời đối tác|Cũ/);
  const tz = scriptsText(S, 'top_zalo');
  assert.match(tz, /2 · Mời đối tác/);
  assert.match(scriptsText([], 'top_zalo'), /chưa có kịch bản/);
  assert.match(scriptDetail(S[1], 'chot_care'), /không dùng cho Chốt Care/);
  assert.match(scriptDetail(S[0], 'chot_care'), /Nội dung 2 —\nDạ em chào/);
  assert.match(scriptDetail(undefined), /Không có kịch bản/);
  assert.deepEqual(scriptsForDevice(S, 'chot_care').map(s => s.code), [1]);
});

test('cleanCampaign stores the script code from GM Scanner', () => {
  const base = { ccId: 5, segment: 'customer', startedAt: Date.now() };
  assert.equal(cleanCampaign({ ...base, scriptCode: 7 }).script_code, 7);
  assert.equal(cleanCampaign({ ...base, scriptCode: '7' }).script_code, null);
  assert.equal(cleanCampaign(base).script_code, null);
});

test('scriptsApi: staff read active scripts only, only the manager can save', async () => {
  const { scriptsApi } = await import('../api/_zaloMapsScripts.js');
  const calls = [];
  const q = (data) => { const b = { select: () => b, order: () => b, maybeSingle: () => b, neq: () => b, eq: (k, v) => { calls.push([k, v]); return b; }, not: () => b, contains: () => b, in: () => b, range: () => b, limit: () => b, then: r => r({ data, error: null }) }; return b; };
  const admin = { from: t => q(t === 'zm_scripts' ? S : []) };
  const res = () => { const r = { code: 0, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
  const a = res(); await scriptsApi({ method: 'GET' }, a, admin, { role: 'staff' });
  assert.equal(a.code, 200); assert.equal(a.body.isManager, false); assert.ok(calls.some(([k, v]) => k === 'active' && v === true));
  const b = res(); await scriptsApi({ method: 'POST', body: { script: { name: 'x' } } }, b, admin, { role: 'team_lead' });
  assert.equal(b.code, 403);
  const c = res(); await scriptsApi({ method: 'POST', body: { script: { name: '' } } }, c, admin, { role: 'manager', id: 'm' });
  assert.equal(c.code, 400);
});

test('cleanImages accepts at most 2 stored images with safe paths', async () => {
  const { cleanImages } = await import('../api/_zaloMapsScripts.js');
  const p = i => `scripts/0000000${i}-1111-2222-3333-444444444444.png`;
  assert.deepEqual(cleanImages([{ path: p(1), name: 'Bảng giá' }, { path: p(1) }, { path: '../x.png' }, { path: 'https://evil/x.png' }]), [{ path: p(1), name: 'Bảng giá' }]);
  assert.throws(() => cleanImages([{ path: p(1) }, { path: p(2) }, { path: p(3) }]), /tối đa 2 ảnh/);
  assert.deepEqual(cleanImages(undefined), []);
});

test('fill-in fields: each sale gets their own name and phone, missing phone blocks the run', async () => {
  const { fillText, missingVars, guiCodes, scriptsForDevice, scriptDetail, shortName, mobileOf } = await import('../api/_zaloMapsScripts.js');
  const sc = { code: 9, name: 'Có SĐT', audience: 'customer', channels: ['chot_care'], active: true, contents: ['Em là {ten_sale}, gọi em {sdt_sale} nhé', 'Bản 2 {ten_sale}'], images: [] };
  const me = { name: 'Tường', phone: '0905123456' };
  assert.equal(fillText(sc.contents[0], me), 'Em là Tường, gọi em 0905123456 nhé');
  assert.deepEqual(missingVars(sc, me), []);
  assert.deepEqual(missingVars(sc, { name: 'Tường', phone: '' }), ['{sdt_sale}']);
  assert.deepEqual(missingVars({ contents: ['Không có ô tự điền'] }, {}), []);
  assert.deepEqual(scriptsForDevice([sc], 'chot_care', me)[0].contents, ['Em là Tường, gọi em 0905123456 nhé', 'Bản 2 Tường']);
  assert.match(scriptDetail(sc, 'chot_care', { name: 'Bách', phone: '' }), /Em là Bách, gọi em \{sdt_sale\}[\s\S]*cần SĐT liên hệ/);
  assert.deepEqual(guiCodes('1 doitac 5 khtn 3'), [5, 3]);
  assert.deepEqual(guiCodes('thu 3 0905000777'), [3]);
  assert.deepEqual(guiCodes('1 khtn'), []);
  assert.equal(shortName('Nguyễn Khánh Tường'), 'Tường');
  assert.equal(mobileOf('+84 905 123 456'), '0905123456');
});

test('/sdt saves the phone and keeps a chosen display name', async () => {
  const { saleCommand } = await import('../api/_zaloMapsScripts.js');
  let row = null;
  const q = (t) => { const b = { select: () => b, eq: () => b, maybeSingle: () => b, upsert: r => { row = r; return b; }, then: r => r({ data: t === 'profiles' ? { full_name: 'Nguyễn Đình Bách' } : t === 'zm_sale_contacts' ? row && { display_name: row.display_name, phone: row.phone } : null, error: null }) }; return b; };
  const admin = { from: q };
  assert.match(await saleCommand(admin, 'p', ''), /chưa khai SĐT/);
  assert.match(await saleCommand(admin, 'p', '0905 111 222'), /Bách – 0905111222/);
  assert.match(await saleCommand(admin, 'p', '0905111333 Anh Bách'), /Anh Bách – 0905111333/);
  assert.match(await saleCommand(admin, 'p', '12345'), /không đúng/);
});
