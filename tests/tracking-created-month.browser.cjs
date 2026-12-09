const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5273, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } }), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        const row=(id,created,staff='DNG.Vypv',date='2026-12-05',type='Internet')=>({id,created,staff,date,type,room:'IBB5',status:'Bình thường'});
        window.IBB5_IMPORTED_DATA=[row('A','2026-12-01'),row('B','2026-11-01'),row('C','2025-12-01'),row('D',''),row('A','2026-12-01'),row('E','2026-11-01','DNG.Vypv','2026-11-10'),row('CAM','2026-12-01','DNG.Vypv','2026-12-05','Camera'),row('OTHER','2026-11-01','DNG.ManLM3')];
        window.IBB5_PENDING_NOTES={};window.IBB5_SHARED_STATE={notes:{},revisions:{},commitments:{}};
      });
      await page.route('**/js/auth.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return {access_token:"test"}};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}' }));
      await page.route('**/js/api.js', route => route.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
      await page.route('**/js/app-gate.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.IBB5_CURRENT_PROFILE={id:"manager",role:"manager"};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");' }));
      await page.route('https://**/*', route => route.abort());
      await page.goto('http://127.0.0.1:5273/#overview');
      await page.waitForFunction(() => typeof window.IBB5_MONTHLY_TARGET === 'function');
      const selectMonth=async month=>{await page.locator('#anaMonth').fill(month);await page.locator('#anaMonth').dispatchEvent('change');};
      await selectMonth('2026-12');
      const tile=page.locator('#anaTrend .trk-stat').first();
      assert.equal(await tile.locator(':scope>strong').textContent(),'5 HĐ');
      assert.deepEqual(await tile.locator('[data-online-created-month]').evaluateAll(rows=>rows.map(row=>[row.dataset.onlineCreatedMonth,row.querySelector('b').textContent])),[['2026-12','1 HĐ'],['2026-11','2 HĐ'],['2025-12','1 HĐ'],['','1 HĐ']]);
      assert.match(await tile.textContent(),/Chưa có ngày tạo/);
      assert.equal(await tile.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      const dialog=page.locator('#trackingOnlineDialog');
      await tile.locator('[data-tracking-online-total]').click();
      assert.equal(await dialog.locator('tbody tr[data-aged-id]').count(),5);
      await dialog.locator('[data-aged-close]').click();
      await tile.locator('[data-tracking-created-month="2026-11"]').click();
      assert.deepEqual(await dialog.locator('tbody tr[data-aged-id]').evaluateAll(rows=>rows.map(row=>row.dataset.agedId).sort()),['B','OTHER']);
      await dialog.locator('[data-aged-close]').click();
      await tile.locator('[data-tracking-created-month=""]').click();
      assert.equal(await dialog.locator('tbody tr[data-aged-id]').first().getAttribute('data-aged-id'),'D');
      await dialog.locator('[data-aged-close]').click();
      await page.locator('#anaStaff').selectOption('DNG.Vypv');
      assert.equal(await tile.locator(':scope>strong').textContent(),'4 HĐ');
      assert.equal(await tile.locator('[data-online-created-month="2026-11"] b').textContent(),'1 HĐ');
      await tile.locator('[data-tracking-created-month="2026-11"]').click();
      assert.deepEqual(await dialog.locator('tbody tr[data-aged-id]').evaluateAll(rows=>rows.map(row=>row.dataset.agedId)),['B']);
      await dialog.locator('[data-aged-close]').click();
      await page.locator('#anaStaff').selectOption('');
      await selectMonth('2026-11');assert.equal(await tile.locator(':scope>strong').textContent(),'1 HĐ');
      assert.deepEqual(await tile.locator('[data-online-created-month]').evaluateAll(rows=>rows.map(row=>row.dataset.onlineCreatedMonth)),['2026-11']);
      await selectMonth('2027-01');assert.equal(await tile.locator(':scope>strong').textContent(),'0 HĐ');
      assert.equal(await tile.locator('[data-online-created-month]').count(),0);
      assert.match(await tile.textContent(),/Chưa phát sinh/);
      await tile.locator('[data-tracking-online-total]').click();
      assert.equal(await dialog.locator('tbody tr[data-aged-id]').count(),0);
      await dialog.locator('[data-aged-close]').click();
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('PASS: tracking Online creation-month groups conserve total, deduplicate NET, follow staff/month filters and handle missing dates/empty months on desktop/mobile');
  } finally { await browser.close(); await server.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
