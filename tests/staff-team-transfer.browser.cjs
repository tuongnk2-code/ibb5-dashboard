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
    await page.waitForFunction(() => document.querySelectorAll('#perfRows .person').length === 17);
    async function checkGroupedTotals(defaultOrder = false) {
      const groups = await page.locator('#perfRows').evaluate(body => {
        const groups = []; let people = [];
        for (const row of body.rows) {
          const person = row.querySelector('.person');
          if (person) people.push(person.textContent);
          else if (row.classList.contains('perf-team-total')) {
            groups.push({ label: row.cells[0].textContent, people, sold: Number(row.cells[3].textContent), online: Number(row.cells[4].textContent) });
            people = [];
          }
        }
        return groups;
      });
      assert.deepEqual(groups.map(group => group.label), ['TỔNG BẦY 1', 'TỔNG BẦY 2', 'TỔNG BẦY 3']);
      assert.deepEqual(groups.map(group => group.people.length), [6, 4, 7]);
      const team2 = ['DNG.Hoantt', 'DNG.Nhannt137', 'DNG.Namnh170', 'DNG.Tienna2'];
      assert.deepEqual(defaultOrder ? groups[1].people : groups[1].people.slice().sort(), defaultOrder ? team2 : team2.slice().sort());
      assert.ok(!groups[2].people.includes('DNG.Tienna2'));
      assert.deepEqual(groups.map(group => [group.sold, group.online]), [[0, 0], [2, 1], [0, 0]]);
      assert.equal(Number(await page.locator('#perfFoot tr td').nth(3).textContent()), 2);
      assert.equal(Number(await page.locator('#perfFoot tr td').nth(4).textContent()), 1);
    }
    await checkGroupedTotals(true);
    await page.locator('#perfTeam').selectOption('2');
    assert.equal(await page.locator('#perfRows .person').count(), 4);
    assert.ok((await page.locator('#perfRows').textContent()).includes('DNG.Tienna2'));
    await page.locator('#perfTeam').selectOption('3');
    assert.equal(await page.locator('#perfRows .person').count(), 7);
    assert.ok(!(await page.locator('#perfRows').textContent()).includes('DNG.Tienna2'));
    await page.locator('#perfTeam').selectOption('');
    assert.equal(await page.locator('#perfRows .person').count(), 17);
    await checkGroupedTotals();
    const onlineSort = page.locator('.perf-column-filter[data-perf-field="online"]').first();
    await onlineSort.selectOption('sort:desc');
    await checkGroupedTotals();
    await onlineSort.selectOption('sort:none');
    await checkGroupedTotals(true);
    const schedule = await page.locator('#psRows tr').allTextContents();
    const tien = schedule.findIndex(text => text.includes('DNG.Tienna2'));
    const team1 = schedule.findIndex(text => text.includes('TỔNG BẦY 1'));
    const team2 = schedule.findIndex(text => text.includes('TỔNG BẦY 2'));
    assert.ok(tien > team1 && tien < team2, 'appointment row belongs to team 2');
    await page.locator('#dpTeam').evaluate(element => { element.value = '2'; element.dispatchEvent(new Event('change', { bubbles: true })); });
    const dayRows = await page.locator('#dpTableBody').textContent();
    for (const acc of ['DNG.Hoantt','DNG.Nhannt137','DNG.Namnh170','DNG.Tienna2']) assert.ok(dayRows.includes(acc));
    assert.ok(!dayRows.includes('DNG.ManLM3'));
    await page.locator('#ibbcTeam').evaluate(element => { element.value = '2'; element.dispatchEvent(new Event('change', { bubbles: true })); });
    for (const body of ['#ibbcCountBody', '#ibbcRateBody']) {
      assert.deepEqual(await page.locator(body + ' .ibbc-acc').allTextContents(), ['DNG.Hoantt','DNG.Nhannt137','DNG.Namnh170','DNG.Tienna2']);
    }
    await page.locator('#ibbcTeam').evaluate(element => { element.value = '3'; element.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.ok(!(await page.locator('#ibbcCountBody').textContent()).includes('DNG.Tienna2'));
    assert.deepEqual(errors, []);
    console.log('PASS performance, daily tracking, cancellation count/rate and appointment schedules all group TienNA2 in team 2; exactly one subtotal per team and unchanged room totals');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
