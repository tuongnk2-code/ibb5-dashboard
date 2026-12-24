import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createApp, staticPath, parseBody, parseQuery } from '../deploy/vps/server.mjs';

test('Máy chủ riêng: không cho đọc tệp ngoài dist hoặc tệp ẩn', () => {
  const root = path.resolve('dist');
  assert.equal(staticPath(root, '/a.js'), path.join(root, 'a.js'));
  for (const p of ['/../.env.local', '/%2e%2e/.env.local', '/..%5c.env.local', '/.git/config', '/%00', '/%E0%A4%A']) assert.equal(staticPath(root, p), null, p);
});
test('Máy chủ riêng: query và body giống Vercel', () => {
  assert.deepEqual(parseQuery(new URLSearchParams('a=1&b=2&b=3')), { a: '1', b: ['2', '3'] });
  assert.deepEqual(parseBody(Buffer.from('{"x":"Hòa"}'), 'application/json; charset=utf-8'), { x: 'Hòa' });
  assert.equal(parseBody(Buffer.alloc(0), 'application/json'), undefined);
});
test('Máy chủ riêng: API, trang chủ, lỗi 400/404/413/500', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ibb5-'));
  await mkdir(path.join(dir, 'api')); await mkdir(path.join(dir, 'dist'));
  await writeFile(path.join(dir, 'package.json'), '{"type":"module"}');
  await writeFile(path.join(dir, 'dist/index.html'), '<h1>IBB5</h1>');
  await writeFile(path.join(dir, 'api/echo.js'), 'export default (q,r)=>{ if(q.query.boom) throw new Error("x"); r.status(201).json({q:q.query,b:q.body,m:q.method}); }');
  await writeFile(path.join(dir, 'api/_secret.js'), 'export default (q,r)=>r.json({})');
  const app = await createApp({ appDir: dir, log: { error() {} } });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${app.address().port}`;
  try {
    const r = await fetch(u + '/api/echo?mode=tg', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
    assert.equal(r.status, 201); assert.deepEqual(await r.json(), { q: { mode: 'tg' }, b: { a: 1 }, m: 'POST' });
    assert.equal(await (await fetch(u + '/')).text(), '<h1>IBB5</h1>');
    const st = async (p, o) => { const x = await fetch(u + p, o); await x.arrayBuffer(); return x.status; };
    assert.equal(await st('/api/_secret'), 404); assert.equal(await st('/khong-co'), 404); assert.equal(await st('/api/echo?boom=1'), 500);
    assert.equal(await st('/api/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{hỏng' }), 400);
    assert.equal(await st('/api/echo', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x'.repeat(5e6) }).catch(() => 413), 413);
  } finally { app.closeAllConnections(); app.close(); await rm(dir, { recursive: true, force: true }); }
});
function khoGia(files) {                     // giả lập Supabase Storage
  const m = new Map(Object.entries(files));
  return { m, storage: { listBuckets: async () => ({ data: [{ id: 'b' }] }), from: () => ({
    list: async (dir, { limit, offset }) => { const s = new Map(); for (const k of m.keys()) if (!dir || k.startsWith(dir + '/')) { const r = (dir ? k.slice(dir.length + 1) : k).split('/'); s.set(r[0], r.length > 1 ? { name: r[0], id: null } : { name: r[0], id: k, metadata: { mimetype: 'text/plain' } }); } return { data: [...s.values()].slice(offset, offset + limit) }; },
    download: async p => ({ data: new Blob([m.get(p)]) }), upload: async (p, d) => { m.set(p, await d.text()); return { data: {} }; } }) } };
}
test('Chép tệp sang máy chủ mới: đủ thư mục con, quá 100 tệp, phát hiện tệp hỏng', async () => {
  const { copyAll } = await import('../deploy/vps/chuyen-tep.mjs');
  const src = { 'a/b/x.txt': 'Hòa', 'y.txt': '1' }; for (let i = 0; i < 205; i++) src['n/' + i] = String(i);
  const from = khoGia(src), to = khoGia({});
  assert.equal(await copyAll(from, to, () => {}), 207); assert.deepEqual(Object.fromEntries(to.m), src);
  const hong = khoGia({}), goc = hong.storage.from; hong.storage.from = () => ({ ...goc(), download: async () => ({ data: new Blob(['sai']) }) });
  await assert.rejects(copyAll(khoGia({ a: '1' }), hong, () => {}), /không khớp/);
});
