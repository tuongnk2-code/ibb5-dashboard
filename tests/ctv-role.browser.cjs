const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5294, strictPort: true } }); await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); const errors = [], forbidden = [];
      page.on('pageerror', e => { errors.push(e.message); if (process.env.DEBUG) console.log(e.stack.slice(0, 500)); });
      page.on('request', request => { if (/\/js\/(main|dashboardSync|api)\.js|\/api\/(?!dashboard-sync\?document=(?:sales-procedure|sales-channels)|lead-warehouse\?mode=(?:zm|growth|outreach))/.test(request.url())) forbidden.push(request.url()); });
      await page.route('**/js/auth.js', r => r.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return {access_token:"test"}};export async function fetchMyProfile(){return {id:"ctv",role:"ctv"}};export async function signIn(){};export async function signOut(){};export async function callAdminUsersApi(method,body){if(body)window.testAccountBody=body;return {profiles:[]}}' }));
      await page.route('**/api/dashboard-sync?document=sales-procedure*', r => r.fulfill({ json: { document: { code: 'QT', title: 'Quy trình bán hàng', version: '1', originalHtml: '<p>Nội dung tài liệu</p>' }, documents: [{ code: 'QT', title: 'Quy trình bán hàng' }, { code: 'QD', title: 'Quy định lên hợp đồng' }] } }));
      await page.route('**/api/dashboard-sync?document=sales-channels*',r=>r.fulfill({json:{documents:[],canUpload:false}}));
      const desk = (id, role, name, team) => ({ id, role, name, acc: role === 'ctv' ? null : 'DNG.' + id, team, telegram: false, device: null, watch: null, sync: null, flow: null, assigns: [], imports: 0, waiting: 0, late: 0, today: { campaigns: 0, phones: 0, replies: 0 } });
      const office = { desks: [desk('tp', 'manager', 'Trưởng phòng', null), ...Array.from({ length: 17 }, (_, i) => desk('nv' + i, 'staff', 'NV ' + i, i % 3 + 1)), desk('ctv', 'ctv', 'Lê CTV', null), desk('ctv2', 'ctv', 'Phan CTV', null)], campaigns: [], events: [], myDevices: [], myTelegram: null, bot: '', gate: { rows: [] } };
      await page.route('**/api/lead-warehouse?*', r => r.fulfill({ json: /mode=zm/.test(r.request().url()) ? office : { items: [], people: [], counts: [], off: [], partners: [], rows: [], news: [], campaigns: [], flyers: [], contracts: [] } }));
      await page.route('https://**/*', r => r.abort());
      await page.route('https://nominatim.openstreetmap.org/**', r => r.fulfill({ json: [], headers: { 'Access-Control-Allow-Origin': '*' } }));
      await page.goto('http://127.0.0.1:5294/#performance'); await page.locator('#spSearch').waitFor();
      assert.equal(new URL(page.url()).hash, '#scripts'); assert.equal(await page.locator('.content > section').count(), 5);
      assert.equal(await page.locator('.nav a').count(), 10); assert.equal(await page.locator('#sidebarAppActions').isVisible(), false);
      if (width < 1000) await page.locator('#mobileMenuToggle').click();
      await page.locator('.nav a[href="#regulations"]').click(); await page.locator('.qr-document-frame').waitFor();
      assert.equal(await page.locator('.qr-document-frame').getAttribute('sandbox'), '');
      if (width < 1000) assert.equal(await page.locator('#mobileMenuToggle').getAttribute('aria-expanded'), 'false');
      if(width<1000)await page.locator('#mobileMenuToggle').click();
      await page.locator('.nav a[href="#channelDocuments"]').click();await page.locator('[data-chdoc-read]').waitFor();assert.equal(await page.locator('[data-chdoc-upload]').isVisible(),false);
      // Nhân Sự Số: mở VP Digital Worker như nhân viên (có thẻ kết nối máy của mình)
      await page.evaluate(() => { location.hash = '#digitalWorker'; }); await page.locator('#digitalWorker [data-zm-me]').waitFor(); await page.getByText('Lê CTV').first().waitFor(); await page.waitForTimeout(1500);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ctv-office-${width}.png` });
      for (const k of ['zalo', 'radar', 'neighbor', 'learn', 'partners', 'business']) { await page.evaluate(h => { location.hash = h; }, '#channels/' + k); await page.waitForTimeout(250); assert.equal(await page.locator('#channels').isVisible(), true, k); assert.equal(new URL(page.url()).hash, '#channels/' + k); }
      await page.evaluate(() => { location.hash = '#account'; }); await page.waitForFunction(() => location.hash === '#scripts');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ctv-${width}.png` });
      assert.deepEqual(errors, []); assert.deepEqual(forbidden, []);
      if (width === 1440) {
        await page.evaluate(async () => { document.body.innerHTML = '<div id="testAccounts"></div>'; const { renderPermissions } = await import('/js/permissions.js'); await renderPermissions(document.getElementById('testAccounts'), { id: 'manager', role: 'manager', full_name: 'TP', email: 'tp@example.test' }); });
        await page.locator('#accAddBtn').click(); await page.locator('[name="role"]').selectOption('ctv');
        assert.equal(await page.locator('#accAccWrap').isVisible(), false);
        await page.locator('[name="full_name"]').fill('CTV Test'); await page.locator('[name="username"]').fill('ctv.test'); await page.locator('[name="password"]').fill('test-password');
        await page.locator('#accForm button[type="submit"]').click(); await page.waitForFunction(() => window.testAccountBody?.role === 'ctv');
        assert.equal(await page.evaluate(() => window.testAccountBody.acc), null);
      }
      await page.close();
    }
    console.log('PASS: CTV desktop/mobile login, documents and Nhân Sự Số only, direct-link guard, full document, mobile menu, no operational requests');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

