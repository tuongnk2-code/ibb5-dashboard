// Chạy dashboard IBB5 trên máy chủ riêng (thay Vercel): phục vụ dist/ và các API trong api/ theo đúng kiểu gọi của Vercel.
// Chạy: node deploy/vps/server.mjs   (PORT, HOST, APP_DIR đặt qua biến môi trường; đặt sau Caddy/Nginx để có HTTPS)
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_BODY = 4.5 * 1024 * 1024;     // bằng giới hạn của Vercel
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/vnd.microsoft.icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.pdf': 'application/pdf', '.zip': 'application/zip',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.ps1': 'application/octet-stream', '.bat': 'application/x-msdownload', '.csv': 'text/csv; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

// Đường dẫn → tệp trong dist; null nếu cố thoát ra ngoài hoặc là tệp ẩn
export function staticPath(root, pathname) {
  let p; try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes('\0') || p.includes('\\') || p.split('/').some(s => s.startsWith('.'))) return null;
  const file = path.resolve(root, '.' + path.posix.normalize('/' + p));
  return file === path.resolve(root) || file.startsWith(path.resolve(root) + path.sep) ? file : null;
}
export function parseQuery(params) {
  const q = {};
  for (const [k, v] of params) q[k] = k in q ? [].concat(q[k], v) : v;
  return q;
}
export function parseBody(buf, type = '') {
  if (!buf.length) return undefined;
  if (/^application\/json/i.test(type)) return JSON.parse(buf.toString('utf8'));
  if (/^application\/x-www-form-urlencoded/i.test(type)) return parseQuery(new URLSearchParams(buf.toString('utf8')));
  if (/^text\/plain/i.test(type)) return buf.toString('utf8');
  return buf;
}
function readBody(req) {
  return new Promise((ok, fail) => {
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { req.pause(); fail(Object.assign(new Error('too large'), { code: 413 })); } else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', fail);
  });
}
function vercelRes(res) {
  res.status = c => { res.statusCode = c; return res; };
  res.json = o => { if (!res.hasHeader('content-type')) res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); return res; };
  res.send = b => {
    if (b == null) { res.end(); return res; }
    if (typeof b === 'object' && !Buffer.isBuffer(b) && !(b instanceof Uint8Array)) return res.json(b);
    if (!res.hasHeader('content-type')) res.setHeader('content-type', typeof b === 'string' ? 'text/html; charset=utf-8' : 'application/octet-stream');
    res.end(b); return res;
  };
  res.redirect = (a, b) => { const [c, u] = b === undefined ? [307, a] : [a, b]; res.statusCode = c; res.setHeader('location', u); res.end(); return res; };
  return res;
}
async function sendStatic(req, res, root, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.statusCode = 405; return res.end(); }
  let file = staticPath(root, pathname), s = file && await stat(file).catch(() => null);
  if (s?.isDirectory()) { file = path.join(file, 'index.html'); s = await stat(file).catch(() => null); }
  if (!s?.isFile()) { res.statusCode = 404; res.setHeader('content-type', 'text/plain; charset=utf-8'); return res.end('The page could not be found\n'); }
  const etag = `"${s.size.toString(16)}-${Math.trunc(s.mtimeMs).toString(16)}"`;
  res.setHeader('etag', etag);
  res.setHeader('cache-control', /^\/assets\//.test(pathname) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
  if (req.headers['if-none-match'] === etag) { res.statusCode = 304; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('content-length', s.size);
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
export async function createApp({ appDir, log = console }) {
  const apiDir = path.join(appDir, 'api'), dist = path.join(appDir, 'dist'), routes = new Map();
  for (const f of await readdir(apiDir)) if (/^[a-z][\w-]*\.js$/i.test(f)) routes.set(f.slice(0, -3), (await import(pathToFileURL(path.join(apiDir, f)))).default);
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/healthz') { res.setHeader('content-type', 'application/json'); return res.end('{"ok":true}'); }
      const m = /^\/api\/([\w-]+)\/?$/.exec(url.pathname);
      if (!m) return await sendStatic(req, res, dist, url.pathname);
      const handler = routes.get(m[1]);
      if (!handler) { res.statusCode = 404; return res.end('The page could not be found\n'); }
      res.setHeader('cache-control', 'public, max-age=0, must-revalidate');
      req.query = parseQuery(url.searchParams);
      const buf = await readBody(req);
      try { req.body = parseBody(buf, req.headers['content-type']); } catch { res.statusCode = 400; return res.end('Invalid JSON'); }
      await handler(req, vercelRes(res));
    } catch (e) {
      if (e.code !== 413) log.error(new Date().toISOString(), req.method, url.pathname, e);
      if (res.headersSent) return res.destroy();
      res.statusCode = e.code === 413 ? 413 : 500;
      if (e.code === 413) res.setHeader('connection', 'close');
      res.end(e.code === 413 ? 'Request Entity Too Large' : 'A server error has occurred');
    }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const appDir = process.env.APP_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const port = Number(process.env.PORT) || 3000, host = process.env.HOST || '127.0.0.1';
  const app = await createApp({ appDir });
  app.requestTimeout = 60e3;
  app.listen(port, host, () => console.log(`IBB5 dashboard: http://${host}:${port}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { app.close(() => process.exit(0)); setTimeout(() => process.exit(0), 10e3).unref(); });
}
