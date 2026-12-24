// Chạy đúng mã GM Scanner đang phát cho nhân sự (public/gm-update/latest) với Chrome, Chốt Care và dashboard giả:
// 4 luồng = (Chốt Care | Top Zalo) × (quét Maps | trang tính), đều lấy nội dung từ Kho kịch bản.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';

const DIR = new URL('../public/gm-update/latest/', import.meta.url);
const store = {}, cc = { created: [], started: [] };
globalThis.chrome = {
  storage: { local: { get: async k => structuredClone(typeof k === 'string' ? { [k]: store[k] } : store), set: async o => { Object.assign(store, structuredClone(o)); } } },
  tabs: { query: async () => [{ id: 1 }] }, alarms: { get: async () => null, create() {} },
  scripting: { executeScript: async ({ func, args }) => [{ result: await func(...args) }] },
};
globalThis.localStorage = { getItem: () => JSON.stringify({ value: 'tok' }) };
const json = (v, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => v, text: async () => JSON.stringify(v), blob: async () => new Blob(['x']) });
globalThis.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.startsWith('https://kho/')) return json({});
  if (u === '/api/upload/file') return json({ file: 'anh-da-tai.jpg' });
  if (u.includes('create-or-edit')) { const b = JSON.parse(o.body); cc.created.push({ id: 900 + cc.created.length, ...b }); return json({}); }
  const base = { id: 5, name: 'CẤU HÌNH', accounts: [11], delay_time: 60, number_count: 1, from_time: '08:00:00', to_time: '18:00:00', type: 'message' };
  const m = u.match(/id_category=(\d+)/);
  if (m) return json(+m[1] === 5 ? base : cc.created.find(c => c.id === +m[1]) || {});
  if (/phone-number\/category$/.test(u)) return json([base, { id: 77, name: 'Khác', accounts: [] }, ...cc.created.map(c => ({ ...c, phone_numbers_count: c.phone_numbers.length }))]);
  if (o.method) { cc.started.push([u, o.body]); return json({}); }
  return json({});
};

const { db } = await import(new URL('db.js', DIR));
const O = await import(new URL('outreach.js', DIR));
const place = (n, phone) => ({ key: 'job1|' + n, id: 'p' + n, jobId: 'job1', name: 'Quán ' + n, phone, category: 'Quán cà phê', segment: 'customer', model: 'Quán cà phê', offer: 'Internet', address: 'Đường ' + n, ward: 'P1', province: 'ĐN', inArea: true });
const places = [place(1, '0900000101'), place(2, '0900000102'), place(3, '02363000000')];
for (const k of Object.keys(db)) db[k] = async () => { throw Error('chưa giả lập db.' + k); };
db.get = async (s, k) => structuredClone(places.find(p => p.key === k) || null);
db.put = async () => {};
db.byIndex = async () => structuredClone(places);

const KHO = [{ code: 1, name: 'Khuyến mãi', audience: 'customer', contents: ['Bản một', 'Bản hai'], images: [{ name: 'a.jpg', url: 'https://kho/a.jpg' }] }];
const JOB = [{ id: 'job1', config: { area: [{ s: 'Phường 1' }], keywords: [{ label: 'cà phê' }] } }];
const SHEET = { no: 1, name: 'Trang tính 1', noPhone: 0, rows: [{ phone: '0900000201', name: 'Khách Mẫu', address: '1 Đường Mẫu', ward: 'Phường Mẫu' }, { phone: '0900000202', name: 'Đã có người nhắn' }] };

for (const tool of ['chot_care', 'top_zalo']) for (const src of ['maps', 'import']) {
  test(`Luồng ${tool} × ${src}: /gui → /xacnhan → đồng bộ dashboard`, async () => {
    for (const k of Object.keys(store)) delete store[k];
    cc.created.length = cc.started.length = 0;
    const calls = [], pushed = [];
    O.setOutreachDevice({ tool, connected: true, role: 'staff', api: async (op, b) => {
      calls.push([op, b]);
      if (op === 'reserve') { const allowed = b.phones.filter(p => p !== '0900000202'); return { allowed, blocked: b.phones.length - allowed.length, byOwner: {} }; }
      return op === 'tzjob' ? { ok: true, queued: true } : { ok: true };
    } });
    O.setOutreachSync(async b => { pushed.push(structuredClone(b)); return { ok: true }; });
    const plan = await O.planOutreach(src === 'maps' ? '1 khtn 1' : 'tt khtn 1', JOB, KHO, src === 'maps' ? null : SHEET);
    assert.equal(plan.ok, true, plan.text);
    assert.equal(cc.created.length + calls.filter(c => c[0] === 'tzjob').length, 0);        // chưa /xacnhan thì chưa tạo gì
    const done = await O.confirmOutreach();
    assert.equal(done.ok, true, done.text);
    const phones = src === 'maps' ? ['0900000101', '0900000102'] : ['0900000201'];          // bỏ số bàn, số người khác đã nhắn
    if (tool === 'chot_care') {
      assert.equal(cc.created.length, 1);
      const c = cc.created[0];
      assert.deepEqual([c.phone_numbers, c.contents, c.images, c.id_accounts, c.from_time], [phones, ['Bản một', 'Bản hai'], ['anh-da-tai.jpg'], [11], '08:00:00']);
      assert.equal(cc.started.length > 0, true);
    } else {
      const j = calls.find(c => c[0] === 'tzjob')[1];
      assert.deepEqual([j.phones, j.content, j.images.length, j.scriptCode], [phones, 'Bản một', 1, 1]);
      assert.equal(cc.created.length, 0);
    }
    await new Promise(r => setTimeout(r, 30));
    pushed.length = 0; await O.syncDashboard(true);
    const p = pushed.find(x => x.campaigns?.length);
    assert.deepEqual([p.campaigns[0].source, p.campaigns[0].tool, p.campaigns[0].scriptCode], [src, tool, 1]);
    assert.deepEqual(p.contacts.map(c => c.phone), phones);
    assert.equal(p.contacts[0].name, src === 'maps' ? 'Quán 1' : 'Khách Mẫu');
    assert.equal(p.contacts[0].address, src === 'maps' ? 'Đường 1' : '1 Đường Mẫu');
    assert.equal((await O.confirmOutreach()).ok, false);                                     // /xacnhan lần 2 không gửi lại
  });
}

test('Bộ cài tải từ dashboard cùng phiên bản và đủ file như gói cập nhật', async () => {
  const info = JSON.parse(readFileSync(new URL('update.json', DIR), 'utf8'));
  const zip = await JSZip.loadAsync(readFileSync(new URL('../public/downloads/QuetGoogleMaps.zip', import.meta.url)));
  assert.equal(JSON.parse(await zip.file('GMScanner/manifest.json').async('string')).version, info.version);
  assert.deepEqual(Object.values(zip.files).filter(f => !f.dir).map(f => f.name).sort(), ['1-BAM-VAO-DAY-DE-CAI-DAT.bat', ...info.files.map(f => 'GMScanner/' + f.path)].sort());
});

test('Bộ cài mở ra chỉ có một file để bấm, file đó gọi đúng file có thật trong gói', async () => {
  for (const name of ['QuetGoogleMaps', 'TheoDoiTopZalo']) {
    const zip = await JSZip.loadAsync(readFileSync(new URL(`../public/downloads/${name}.zip`, import.meta.url))), all = Object.keys(zip.files);
    assert.deepEqual(all.filter(n => !n.includes('/')), ['1-BAM-VAO-DAY-DE-CAI-DAT.bat'], name);
    const bat = await zip.file('1-BAM-VAO-DAY-DE-CAI-DAT.bat').async('string'), refs = [...bat.matchAll(/%~dp0([^"]+)"/g)].map(m => m[1].replace(/\\/g, '/'));
    assert.equal(refs.length, 2); for (const r of refs) assert.ok(zip.file(r), r);
    assert.ok(!/[^\r]\n/.test(bat)); assert.ok(!/[^\x00-\x7f]/.test(bat));
  }
  const zip = await JSZip.loadAsync(readFileSync(new URL('../public/downloads/TheoDoiTopZalo.zip', import.meta.url)));
  for (const f of ['cai-dat.ps1', 'theodoi-topzalo.ps1', 'troly-topzalo.ps1']) assert.ok(zip.file('KHONG-BAM-file-he-thong/' + f), f);
});

test('Nút ⟳ Nâng cấp chỉ hiện khi bản mới đã nằm sẵn trong thư mục cài', async () => {
  const { checkUpdate } = await import(new URL('update.js', DIR));
  const old = globalThis.fetch;
  chrome.runtime = { getManifest: () => ({ version: '3.9.7' }), getURL: p => 'chrome-extension://x/' + p };
  const at = async (disk, web) => { globalThis.fetch = async u => json({ version: String(u).startsWith('chrome-extension') ? disk : web }); const u = await checkUpdate(); return [u.available, u.ready, u.disk]; };
  try {
    assert.deepEqual(await at('3.9.7', '3.9.7'), [false, false, '3.9.7']);
    assert.deepEqual(await at('3.9.7', '3.9.10'), [true, false, '3.9.7']);    // web có, máy chưa tải
    assert.deepEqual(await at('3.9.10', '3.9.10'), [true, true, '3.9.10']);   // máy đã tải: chỉ còn bấm ⟳
  } finally { globalThis.fetch = old; }
});
