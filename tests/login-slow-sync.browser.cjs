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
      let signedIn=!!window.testReturning;
      export async function getSession(){return signedIn?{access_token:'test-session'}:null;}
      export async function signIn(){if(window.testFailLogin)throw new Error('Không đăng nhập được.');signedIn=true;}
      export async function signOut(){signedIn=false;}
      export async function fetchMyProfile(){return {id:'staff',role:window.testCtv?'ctv':'staff',acc:'DNG.DatHX4'};}
    ` }));
    await context.route('**/js/main.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export function showDailyEncouragement(){};export function getContractNotificationContext(){};export function openPendingContract(){};' }));
    const modules = { phonePush: '', reportComments: 'installReportNotifications', dailyReports: 'renderDailyReports', marketReports: 'renderMarketReports', salary: 'renderSalary', permissions: 'renderPermissions', ctvView: 'renderCtvView' };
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
    await page.locator('#appLoading').waitFor({ state: 'hidden' });
    await page.locator('#loginEmail').fill('dathx4');
    await page.locator('#loginPassword').fill('test-only');
    await page.locator('#loginForm button[type=submit]').click();
    await page.getByRole('button', { name: 'Đang tải dữ liệu…', exact: true }).waitFor();
    assert.equal(await page.locator('#loginForm button[type=submit]').isDisabled(), true);
    assert.equal(await page.locator('#appLoading').isVisible(), true);
    assert.match(await page.locator('#appLoadingText').textContent(), /Đang/);
    const bar = await page.locator('#appLoading').boundingBox();
    assert.equal(bar.y, 0); assert.equal(bar.height, 3);
    assert.equal(await page.locator('.app-loading-runner').evaluate(element => getComputedStyle(element).animationDuration), '0.65s');
    await page.locator('#appShell').waitFor({ state: 'visible', timeout: 45000 });
    await page.locator('#appLoading').waitFor({ state: 'hidden' });
    assert.ok(requests >= 2);
    assert.equal(await page.evaluate(() => window.IBB5_IMPORTED_DATA[0].id), 'RECOVERED');
    assert.equal(await page.locator('#loginError').isVisible(), false);
    assert.equal(await page.locator('#loginForm button[type=submit]').textContent(), 'Đăng nhập');
    for (const ctv of [false, true]) {
      await page.addInitScript(value => { window.testReturning = true; window.testCtv = value; }, ctv);
      await page.setViewportSize({ width: ctv ? 390 : 1440, height: 844 });
      await page.reload();
      await page.locator('#appShell').waitFor({ state: 'visible' });
      await page.locator('#appLoading').waitFor({ state: 'hidden' });
      assert.equal(await page.locator('#appShell').getAttribute('aria-busy'), 'false');
    }
    await page.addInitScript(() => { window.testReturning = false; window.testFailLogin = true; });
    await page.reload();
    await page.locator('#appLoading').waitFor({ state: 'hidden' });
    await page.locator('#loginEmail').fill('dathx4');
    await page.locator('#loginPassword').fill('test-only');
    await page.locator('#loginForm button[type=submit]').click();
    await page.locator('#loginError').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#appLoading').isVisible(), false);
    assert.equal(await page.locator('#loginForm button[type=submit]').isEnabled(), true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.app-loading-runner').evaluate(element => getComputedStyle(element).animationName), 'none');
    assert.deepEqual(errors, []);
    console.log('PASS 3px top loading bar at 0.65s during slow login; hides on success, returning staff/CTV and errors; mobile and reduced motion supported');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
