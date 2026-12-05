const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5270, strictPort: true } }); await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } }), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        const row = (id, extra = {}) => ({ id, type: 'Internet', staff: 'DNG.Vypv', room: 'IBB5', status: 'Bình thường', created: '2026-12-01', date: '', ...extra });
        const data = Array.from({ length: 92 }, (_, i) => row('WAIT' + i));
        data.push(...Array.from({ length: 12 }, (_, i) => row('ONLINE' + i, { date: '2026-12-04' })), row('CANCEL', { status: 'Đã chấm dứt hợp đồng' }), row('PAUSED', { status: 'Tạm ngưng' }), row('UNKNOWN', { status: '' }), row('LATERONLINE', { date: '2026-12-10' }));
        window.IBB5_IMPORT_META = { files: { Internet: { ids: data.map(row => row.id) } } };
        data.push(row('OLD_FILE_ONLY'));
        window.IBB5_IMPORTED_DATA = data; window.IBB5_PENDING_NOTES = {};
        window.IBB5_SHARED_STATE = { notes: {}, revisions: {}, commitments: {} };
      });
      await page.route('**/js/auth.js', r => r.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return {access_token:"test"}};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}' }));
      await page.route('**/js/api.js', r => r.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
      await page.route('**/js/app-gate.js', r => r.fulfill({ contentType: 'application/javascript', body: 'window.IBB5_CURRENT_PROFILE={id:"manager",role:"manager"};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");' }));
      await page.route('https://**/*', r => r.abort());
      await page.goto('http://127.0.0.1:5270/#overview');
      await page.waitForFunction(() => typeof window.IBB5_MONTHLY_TARGET === 'function');
      await page.locator('#to').evaluate(el => { el.value = '2026-12-05'; el.dispatchEvent(new Event('change')); });
      assert.equal(await page.locator('#pending').textContent(), '92');
      await page.locator('#pendAsOf').evaluate(el => { el.value = '2026-12-05'; el.dispatchEvent(new Event('change')); });
      assert.equal(await page.locator('#pendTotal').textContent(), '92');
      const perf = page.locator('#perfRows tr').filter({ has: page.locator('.person', { hasText: 'DNG.Vypv' }) });
      assert.equal(await perf.locator('td').nth(11).textContent(), '92');
      const total = await page.locator('#perfRows tr:has(.person)').evaluateAll(rows => rows.reduce((sum, row) => sum + Number(row.cells[11].textContent), 0));
      assert.equal(total, 92);
      const { pendingNetContracts } = await import('../js/pendingNetModel.js');
      const actualRows = await page.evaluate(() => window.IBB5_IMPORTED_DATA);
      assert.equal(pendingNetContracts(actualRows, {}, '2026-12-05', await page.evaluate(() => window.IBB5_IMPORT_META)).length, 92);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS: all three backlog indicators agree at 92; Online, non-normal and omitted NET excluded on desktop/mobile');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
