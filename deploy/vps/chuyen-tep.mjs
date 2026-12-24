// Chép tệp trong Storage cũ sang máy chủ mới, kiểm tra từng tệp bằng SHA-256. Chạy lại được nhiều lần.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
const opt = { auth: { persistSession: false, autoRefreshToken: false } }, ok = r => { if (r.error) throw r.error; return r.data; };
export async function listAll(client, bucket, dir = '') {
  const out = [];
  for (let offset = 0; ; offset += 100) {
    const rows = ok(await client.storage.from(bucket).list(dir, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } }));
    for (const r of rows) { const p = dir ? `${dir}/${r.name}` : r.name; if (r.id) out.push({ path: p, type: r.metadata?.mimetype }); else out.push(...await listAll(client, bucket, p)); }
    if (rows.length < 100) return out;
  }
}
const sha = async b => createHash('sha256').update(Buffer.from(await b.arrayBuffer())).digest('hex');
export async function copyAll(from, to, log = console.log) {
  let n = 0;
  for (const b of ok(await from.storage.listBuckets())) {
    const files = await listAll(from, b.id);
    for (const f of files) {
      const data = ok(await from.storage.from(b.id).download(f.path));
      ok(await to.storage.from(b.id).upload(f.path, data, { upsert: true, contentType: f.type || data.type }));
      if (await sha(data) !== await sha(ok(await to.storage.from(b.id).download(f.path)))) throw new Error(`Tệp chép không khớp: ${b.id}/${f.path}`);
      n++;
    }
    log(`${b.id}: ${files.length} tệp khớp`);
  }
  return n;
}
if (process.env.OLD_URL) await copyAll(createClient(process.env.OLD_URL, process.env.OLD_KEY, opt), createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, opt));
