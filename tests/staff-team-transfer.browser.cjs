const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const { reportDay } = await import('../js/dailyReportModel.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5268, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const day = reportDay();
    await page.addInitScript(day => {
      window.IBB5_IMPORTED_DATA = [{ id: 'TIEN-ONLINE', type: 'Internet', staff: 'DNG.Tienna2', room: 'IBB5', created: day, date: day, status: 'Bình thường' }, { id: 'TIEN-PENDING', type: 'Internet', staff: 'DNG.Tienna2', room: 'IBB5', created: day, date: '', status: 'Bình thường' }];
      window.IBB5_PENDING_NOTES = { 'TIEN-PENDING': { expected: day, timeSlot: '8h - 10h' } };
      window.IBB5_SHARED_STATE = { commitments: {}, notes: window.IBB5_PENDING_NOTES, revisions: {} };
    }, day);
    await page.route('**/js/auth.js', route => route.fulfill({ contentType: 'application/javascript', body: 'export async function getSession(){return null};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}' }));
    await page.route('**/js/api.js', route => route.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
    await page.route('**/js/app-gate.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.IBB5_CURRENT_PROFILE={id:"manager",role:"manager"};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");' }));
    await page.route('https://**/*', route => route.abort());
    await page.goto('http://127.0.0.1:5268/#performance');
    await page.locator('#perfTeam').selectOption('2');
    assert.equal(await page.locator('#perfRows .person').count(), 4);
    assert.ok((await page.locator('#perfRows').textContent()).includes('DNG.Tienna2'));
    await page.locator('#perfTeam').selectOption('3');
    assert.equal(await page.locator('#perfRows .person').count(), 7);
    assert.ok(!(await page.locator('#perfRows').textContent()).includes('DNG.Tienna2'));
    await page.locator('#perfTeam').selectOption('');
    assert.equal(await page.locator('#perfRows .person').count(), 17);
    const schedule = await page.locator('#psRows tr').allTextContents();
    const tien = schedule.findIndex(text => text.includes('DNG.Tienna2'));
    const team1 = schedule.findIndex(text => text.includes('TỔNG BẦY 1'));
    const team2 = schedule.findIndex(text => text.includes('TỔNG BẦY 2'));
    assert.ok(tien > team1 && tien < team2, 'appointment row belongs to team 2');
    assert.deepEqual(errors, []);
    console.log('PASS performance and appointment schedules group TienNA2 under team 2; headcount remains 17');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
