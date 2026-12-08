const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5271, strictPort: true } });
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
      await page.goto('http://127.0.0.1:5271/#overview');
      await page.waitForFunction(() => typeof window.IBB5_MONTHLY_TARGET === 'function');
      const check = async (day, stage, percent, missing, required) => {
        await page.locator('#to').evaluate((el, value) => { el.value=value; el.dispatchEvent(new Event('change')); }, '2026-12-'+day);
        assert.equal(await page.locator('#dailyProgress').textContent(), missing+' HĐ');
        assert.match(await page.locator('#dailyProgress').locator('..').locator('.name').textContent(), new RegExp('Chặng '+stage+'/3'));
        assert.match(await page.locator('#dailyPaceDescription').textContent(),new RegExp(percent+'% kế hoạch.*Cần '+required+' / Đã Online 16 HĐ'));
        assert.equal(await page.locator('#dailyPaceDescription').isVisible(),false);
        assert.equal(await page.locator('#dailyProgress .metric-progress').count(),0);
      };
      await check('07',1,33,130,146);
      await check('10',1,33,130,146);
      await check('11',2,63,262,278);
      await check('20',2,63,262,278);
      await check('21',3,100,424,440);
      await check('31',3,100,424,440);
      assert.match(await page.locator('#dailyPaceDescription').textContent(),/31\/12\/2026/);
      await page.evaluate(()=>{window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager.value=16;document.getElementById('to').dispatchEvent(new Event('change'));});
      assert.equal(await page.locator('#dailyProgress').textContent(),'0 HĐ');
      assert.equal(await page.locator('#dailyProgress').evaluate(el=>el.classList.contains('green')),true);
      await page.evaluate(()=>{window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager.status='pending';document.getElementById('to').dispatchEvent(new Event('change'));});
      assert.equal(await page.locator('#dailyProgress').textContent(),'—');
      assert.match(await page.locator('#dailyPaceDescription').textContent(),/Chưa có kế hoạch tháng đã ký/);
      await page.evaluate(()=>{
        window.IBB5_IMPORTED_DATA.splice(0,window.IBB5_IMPORTED_DATA.length,...Array.from({length:110},(_,i)=>({id:'STAGE'+i,type:'Internet',staff:'DNG.Vypv',room:'IBB5',status:'Bình thường',created:'2026-12-01',date:i<13?'2026-12-07':'2026-12-06'})));
        window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager={status:'signed',value:500};
        document.getElementById('to').value='2026-12-07';document.getElementById('to').dispatchEvent(new Event('change'));
      });
      assert.equal(await page.locator('#dailyProgress').textContent(),'55 HĐ');
      assert.equal(await page.locator('#todayOnline').textContent(),'13 / 19 HĐ');
      assert.equal(await page.locator('#todayPaceDescription').isVisible(),false);
      await page.waitForFunction(()=>document.querySelector('[data-pace-progress] .metric-progress-text')?.textContent==='68,4%');
      assert.match(await page.locator('#todayOnline').getAttribute('title'),/55 HĐ còn thiếu \/ 3 ngày/);
      await page.evaluate(()=>{window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager.value=100;document.getElementById('to').dispatchEvent(new Event('change'));});
      assert.equal(await page.locator('#dailyProgress').textContent(),'0 HĐ');
      assert.equal(await page.locator('#todayOnline').textContent(),'13 HĐ · Đã đạt');
      if(process.env.STAGE_SCREENSHOT&&width===1440){
        await page.evaluate(()=>{window.IBB5_SHARED_STATE.commitments['2026-12'].__ALL__.manager={status:'signed',value:500};document.getElementById('to').value='2026-12-07';document.getElementById('to').dispatchEvent(new Event('change'));});
        await page.locator('.daily').screenshot({path:process.env.STAGE_SCREENSHOT});
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS: monthly stage gaps at day 10/11/20/21/end, signed target, met targets and desktop/mobile');
  } finally { await browser.close(); await server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
