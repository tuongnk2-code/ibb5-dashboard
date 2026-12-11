const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5266, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    const context = await browser.newContext();
    const errors = [];
    await context.route('**/js/auth.js', route => route.fulfill({ contentType: 'application/javascript', body: `
      let signedIn=false;
      export async function getSession(){return signedIn?{access_token:'test-session'}:null;}
      export async function signIn(){signedIn=true;}
      export async function signOut(){signedIn=false;}
      export async function fetchMyProfile(){return {id:'staff',role:'staff',acc:'DNG.DatHX4'};}
    ` }));
    await context.route('**/js/main.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export function showDailyEncouragement(){};export function getContractNotificationContext(){};export function openPendingContract(){};' }));
    const modules = { phonePush: '', reportComments: 'installReportNotifications', dailyReports: 'renderDailyReports', marketReports: 'renderMarketReports', salary: 'renderSalary', permissions: 'renderPermissions' };
    for (const [file, fn] of Object.entries(modules)) await context.route(`**/js/${file}.js`, route => route.fulfill({ contentType: 'application/javascript', body: fn ? `export function ${fn}(){}` : 'export {};' }));
    let requests = 0;
    await context.route('**/api/dashboard-sync*', async route => {
      assert.equal(route.request().headers().authorization, 'Bearer test-session');
      requests++;
      if (requests === 1) return route.fulfill({ status: 503, json: { error: 'Temporary outage' } });
      if (requests === 2) await new Promise(resolve => setTimeout(resolve, 16500));
      return route.fulfill({ json: { snapshot: { data: [{ id: 'RECOVERED' }], meta: {} }, notes: {}, commitments: {}, revisions: { snapshot: 1 }, signature: 'snapshot:1' } });
    });
    await context.route('https://**/*', route => route.abort());
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:5266');
    await page.locator('#loginEmail').fill('dathx4');
    await page.locator('#loginPassword').fill('test-only');
    await page.locator('#loginForm button[type=submit]').click();
    await page.getByRole('button', { name: 'Đang tải dữ liệu…', exact: true }).waitFor();
    assert.equal(await page.locator('#loginForm button[type=submit]').isDisabled(), true);
    await page.locator('#appShell').waitFor({ state: 'visible', timeout: 45000 });
    assert.ok(requests >= 2);
    assert.equal(await page.evaluate(() => window.IBB5_IMPORTED_DATA[0].id), 'RECOVERED');
    assert.equal(await page.locator('#loginError').isVisible(), false);
    assert.equal(await page.locator('#loginForm button[type=submit]').textContent(), 'Đăng nhập');
    assert.deepEqual(errors, []);
    console.log('PASS login survives a transient 503 and a 16.5-second sync; state loads before app opens');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
