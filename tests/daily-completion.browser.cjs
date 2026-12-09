const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5272, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } }), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.IBB5_IMPORTED_DATA = Array.from({ length: 16 }, (_, i) => ({ id: 'PACE' + i, type: 'Internet', staff: 'DNG.Vypv', room: 'IBB5', status: 'Bình thường', created: '2026-12-05', date: '2026-12-05' }));
        window.IBB5_PENDING_NOTES = {};
        window.IBB5_SHARED_STATE = { notes: {}, revisions: {}, commitments: { '2026-12': { __ALL__: { manager: { status: 'signed', value: 440 }, staff: {} } } } };
      });
      await page.route('**/js/auth.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return {access_token:"test"}};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}' }));
      await page.route('**/js/api.js', route => route.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
      await page.route('**/js/app-gate.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.IBB5_CURRENT_PROFILE={id:"manager",role:"manager"};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");' }));
      await page.route('https://**/*', route => route.abort());
      await page.goto('http://127.0.0.1:5272/#overview');
      await page.waitForFunction(() => typeof window.IBB5_MONTHLY_TARGET === 'function');
      await page.locator('#to').evaluate(el => { el.value = '2026-12-05'; el.dispatchEvent(new Event('change')); });
      await page.waitForFunction(() => document.querySelector('#dayCompletionPercent .metric-progress-text')?.textContent === '100%');
      assert.equal(await page.locator('#dayCompletionRatio').textContent(), '16 / 16 HĐ');
      assert.equal(await page.locator('#remainingDailyOnline').textContent(), '16');
      const detail=page.locator('#overviewMetricDialog');
      for(const id of ['soldToday','todayOnlineCount']){
        await page.locator('#'+id).click();
        assert.equal(await detail.locator('tbody tr[data-aged-id]').count(),16);
        assert.match(await detail.locator('h3').textContent(),/05\/12\/2026/);
        await detail.locator('[data-aged-close]').click();
      }
      assert.equal(await page.locator('#dayCompletionPercent .metric-progress-text').textContent(), '100%');
      assert.equal(await page.locator('#dayCompletionPercent .metric-progress-fill').evaluate(el => el.style.width), '100%');
      await page.evaluate(() => {
        window.IBB5_IMPORTED_DATA.slice(8).forEach(row => { row.date = '2026-12-04'; });
        document.getElementById('to').dispatchEvent(new Event('change'));
      });
      await page.waitForFunction(() => document.querySelector('#dayCompletionPercent .metric-progress-text')?.textContent === '50%');
      assert.equal(await page.locator('#dayCompletionRatio').textContent(), '8 / 16 HĐ');
      await page.locator('#todayOnlineCount').click();
      assert.equal(await detail.locator('tbody tr[data-aged-id]').count(),8);
      await detail.locator('[data-aged-close]').click();
      await page.evaluate(() => {
        window.IBB5_IMPORTED_DATA.forEach(row => { row.date = '2026-12-05'; });
        for (let i = 16; i < 20; i++) window.IBB5_IMPORTED_DATA.push({ ...window.IBB5_IMPORTED_DATA[0], id: 'PACE' + i });
        window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager.value = 444;
        document.getElementById('to').dispatchEvent(new Event('change'));
      });
      await page.waitForFunction(() => document.querySelector('#dayCompletionPercent .metric-progress-text')?.textContent === '125%');
      assert.equal(await page.locator('#dayCompletionRatio').textContent(), '20 / 16 HĐ');
      assert.equal(await page.locator('#dayCompletionPercent .metric-progress-fill').evaluate(el => el.style.width), '100%');
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS: visible monthly daily completion: 16/16=100%, 8/16=50%, 20/16=125%, desktop/mobile');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
