// Nút Thu gọn menu trái: chạy ứng dụng thật với dữ liệu giả. SHOTS=<thư mục> để lưu ảnh.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5298, strictPort: true } }); await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    await Promise.all([['manager', 1435], ['ctv', 1435], ['manager', 390]].map(async ([role, width]) => {
      const me = { id: 'x', role, full_name: 'Thử', acc: null, team: null }, errors = [], page = await browser.newPage({ viewport: { width, height: 760 } });
      page.setDefaultTimeout(20000); page.on('pageerror', e => errors.push(e.message));
      const shot = name => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/nav-${role}-${width}-${name}.png` }) : null;
      await page.route('https://**/*', r => r.abort()); await page.route('**/api/**', r => r.fulfill({ json: {} }));
      await page.route('**/js/auth.js', r => r.fulfill({ contentType: 'application/javascript', body: `export async function getSession(){return {access_token:"t",user:{id:"x"}}};export async function fetchMyProfile(){return ${JSON.stringify(me)}};export async function signIn(){};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}` }));
      await page.route('**/js/api.js', r => r.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
      if (role !== 'ctv') await page.route('**/js/app-gate.js', r => r.fulfill({ contentType: 'application/javascript', body: `window.IBB5_CURRENT_PROFILE=${JSON.stringify(me)};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");` }));
      const open = async () => { await page.goto('http://127.0.0.1:5298/', { waitUntil: 'domcontentloaded' }); await page.locator('.nav-collapse').waitFor({ state: width < 1000 ? 'attached' : 'visible' }); await page.addStyleTag({ content: '.se-overlay,.se-dialog{display:none!important}' }); };
      await open(); const button = page.locator('.nav-collapse'), side = async () => Math.round((await page.locator('#dashboardSidebar').boundingBox()).width), mainX = async () => Math.round((await page.locator('#appShell > main').boundingBox()).x);
      if (width < 1000) { await page.locator('#mobileMenuToggle').click(); assert.equal(await button.isVisible(), false); }
      else {
        assert.equal(await side(), 240); assert.equal((await button.innerText()).trim(), 'Thu gọn'); await shot('open');
        await button.click(); assert.equal(await side(), 64); assert.equal(await mainX(), 64); assert.equal(await button.getAttribute('aria-label'), 'Mở rộng menu'); await shot('small');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        // Mọi biểu tượng đều có hình và tên khi rê chuột
        assert.ok(await page.locator('.nav-shortcuts>a,.nav-main>a,.nav-folder>summary').evaluateAll(a => a.every(x => /^\p{L}/u.test(x.title) && x.dataset.ico) && new Set(a.map(x => x.dataset.ico)).size === a.length));
        await page.locator('[data-nav-group="care"]>summary').click(); assert.equal(await side(), 240); assert.equal(await mainX(), 64); await shot('peek');
        await page.locator('.nav a[href="#digitalWorker"]').click(); assert.equal(await side(), 64); assert.equal(new URL(page.url()).hash, '#digitalWorker');
        await page.locator('[data-nav-group="care"]>summary').click(); await page.mouse.click(900, 30); assert.equal(await side(), 64);
        await open(); assert.equal(await side(), 64);      // tải lại vẫn nhớ
        await button.click(); assert.equal(await side(), 240); assert.equal(await page.locator('.nav-main [title]').count(), 0);
      }
      assert.deepEqual(errors, []); await page.close();
    }));
    console.log('PASS: thu gọn, mở tạm, nhớ lựa chọn, CTV dùng được, điện thoại không đổi');
  } finally { await browser.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
