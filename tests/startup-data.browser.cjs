const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5267, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    const page = await browser.newPage();
    await page.route('**/js/app-gate.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export {};' }));
    await page.route('**/js/supabaseClient.js', route => route.fulfill({ contentType: 'application/javascript', body: `
      window.dataCalls=[];
      export const supabase={from(table){window.dataCalls.push(table);return {select(){return {async range(){return {data:table==='contacts'?[{name:'Support',email:'support@example.com'}]:[{id:'LEGACY',type:'Internet',staff:'DNG.Legacy'}],error:null}}}}}}};
    ` }));
    await page.goto('http://127.0.0.1:5267');
    const result = await page.evaluate(async () => {
      const { fetchDashboardData } = await import('/js/api.js');
      window.IBB5_SHARED_STATE = { snapshot: { data: [{ id: 'CURRENT', status: 'Bình thường', date: '2026-12-11' }] } };
      const current = await fetchDashboardData();
      const currentCalls = [...window.dataCalls];
      window.dataCalls = [];
      const empty = await fetchDashboardData({ snapshot: { data: [] } });
      const emptyCalls = [...window.dataCalls];
      window.dataCalls = [];
      const legacy = await fetchDashboardData({ snapshot: null });
      return { current, currentCalls, empty, emptyCalls, legacy, legacyCalls: window.dataCalls };
    });
    assert.deepEqual(result.currentCalls, ['contacts']);
    assert.equal(result.current.mockDATA[0].id, 'CURRENT');
    assert.equal(result.current.CONTACT_DATA[0].email, 'support@example.com');
    assert.deepEqual(result.empty.mockDATA, []);
    assert.deepEqual(result.emptyCalls, ['contacts']);
    assert.equal(result.legacy.mockDATA[0].id, 'LEGACY');
    assert.equal(result.legacy.mockIBB_NET_META.LEGACY.staff, 'DNG.Legacy');
    assert.deepEqual(result.legacyCalls.sort(), ['contracts','contract_net_meta','contract_cam_meta','contract_tv_meta','net_latest','contacts'].sort());

    // Exercise the real toolbar's timer/event behavior without waiting 30 seconds.
    await page.route('**/js/auth.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return null}' }));
    const polling = await page.evaluate(async () => {
      const { installSyncControls } = await import('/js/dashboardSync.js');
      const originalInterval = window.setInterval, originalNow = Date.now;
      let timer, interval, calls = 0, now = 100000;
      window.setInterval = (callback, ms) => { timer = callback; interval = ms; return 1; };
      Date.now = () => now;
      window.IBB5_SYNC = { async refresh() { calls++; } };
      document.getElementById('appShell').style.display = '';
      try {
        installSyncControls();
        const afterInstall = calls;
        window.dispatchEvent(new Event('focus'));
        const afterImmediateFocus = calls;
        now += 30000; await timer();
        const afterInterval = calls;
        window.dispatchEvent(new Event('focus'));
        const afterRepeatedFocus = calls;
        document.getElementById('dashboardSyncBtn').click();
        await Promise.resolve();
        return { interval, afterInstall, afterImmediateFocus, afterInterval, afterRepeatedFocus, afterManual: calls };
      } finally { window.setInterval = originalInterval; Date.now = originalNow; }
    });
    assert.deepEqual(polling, { interval: 30000, afterInstall: 0, afterImmediateFocus: 0, afterInterval: 1, afterRepeatedFocus: 1, afterManual: 2 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/js/app-gate.js', route => route.fulfill({ contentType: 'application/javascript', body: `
      window.IBB5_CURRENT_PROFILE={id:'manager',role:'manager',acc:'DNG.Manager'};
      const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const rows=[{id:'CURRENT',type:'Internet',staff:'DNG.ManLM3',room:'IBB5',status:'Bình thường',created:day,date:day,customer:'Current customer'}];
      window.IBB5_SHARED_STATE={snapshot:{data:rows,meta:{}},notes:{},commitments:{},revisions:{snapshot:1}};
      window.IBB5_IMPORTED_DATA=rows;window.IBB5_PENDING_NOTES={};
      document.getElementById('loginScreen').style.display='none';document.getElementById('appShell').style.display='';
      await import('/js/main.js');
    ` }));
    await page.route('https://**/*', route => route.abort());
    await page.reload();
    await page.waitForFunction(() => document.getElementById('todayOnlineCount')?.textContent.includes('1 HĐ'));
    assert.deepEqual(await page.evaluate(() => window.dataCalls), ['contacts']);
    assert.deepEqual(errors, []);
    console.log('PASS startup uses current snapshot, skips 5 legacy data requests, preserves empty/fallback/contact data; polling drops 6x without duplicate startup/focus requests; manual sync remains immediate');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
