// Thiệp năm mới: chỉ hiện ngày 01/01/2027 giờ Việt Nam, đúng ảnh từng tài khoản. Cần `npm run dev` ở TEST_URL.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const URL_=process.env.TEST_URL||'http://127.0.0.1:5173';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
 const cases=[
  ['DNG.Namnh170','2026-12-31T16:59:59Z',null,1440,900],
  ['DNG.HoaNTB6','2026-12-31T17:00:00Z','hoantb6',1440,900],
  ['DNG.DatBTH','2027-01-01T05:00:00Z','datbth',390,844],
  ['DNG.Tienna2','2027-01-01T16:59:59Z','team',1366,680],
  ['DNG.Namnh170','2027-01-01T17:00:00Z',null,1440,900],
 ];
 const run=async([acc,now,photo,width,height])=>{
  const page=await browser.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(now=>{window.IBB5_IMPORTED_DATA=[];window.IBB5_PENDING_NOTES={};window.IBB5_SHARED_STATE={notes:{},commitments:{},revisions:{}};const D=Date,at=D.parse(now);window.Date=class extends D{constructor(...a){super(...(a.length?a:[at]));}static now(){return at;}};const P=AudioBufferSourceNode.prototype,s=P.start;P.start=function(...a){window.__music=(window.__music||0)+1;return s.apply(this,a);};},now);
  await page.route('**/js/auth.js*',r=>r.fulfill({contentType:'application/javascript',body:'export async function getSession(){return {access_token:"test"}};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}'}));
  await page.route('**/js/api.js*',r=>r.fulfill({contentType:'application/javascript',body:'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}'}));
  await page.route('**/api/**',r=>/\/api\//.test(new URL(r.request().url()).pathname)?r.fulfill({status:503,body:'Unavailable'}):r.continue());
  await page.route('**/js/app-gate.js*',r=>r.fulfill({contentType:'application/javascript',body:`window.IBB5_CURRENT_PROFILE=${JSON.stringify({id:'u',role:'staff',acc})};document.getElementById('loginScreen').style.display='none';document.getElementById('appShell').style.display='';window.testDashboard=await import('/js/main.js');window.testDashboard.showDailyEncouragement(window.IBB5_CURRENT_PROFILE);`}));
  await page.route('https://**/*',r=>r.abort());await page.goto(URL_+'/#performance');await page.waitForFunction(()=>!!window.testDashboard,null,{timeout:40000});await page.waitForTimeout(5500);
  const card=page.locator('.ny-greeting');
  if(!photo){assert.equal(await card.count(),0,acc+' '+now);assert.equal(await page.locator('.staff-encouragement').count(),1);}
  else{
   const s=await card.evaluate(d=>{const i=d.querySelector('img'),b=[...d.querySelectorAll('.ny-frame,.ny-name,.ny-wish,.ny-sign')].map(e=>e.getBoundingClientRect());return{src:i.getAttribute('src'),ok:i.naturalWidth>0,name:d.querySelector('.ny-name').textContent,fit:b.every(r=>r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight),silent:d.classList.contains('silent')};});
   if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/app_${photo}.png`});
   assert.equal(s.src,`/newyear/${photo}.webp`);assert.ok(s.ok&&s.fit,JSON.stringify(s));assert.doesNotMatch(s.name,/^DNG\./);assert.equal(s.silent,false);assert.equal(await page.evaluate(()=>window.__music),1);
   await page.locator('.ny-x').click();await page.waitForTimeout(300);assert.equal(await card.count(),0);
  }
  assert.deepEqual(errors,[]);console.log('ok',acc,now,photo||'màn hình động viên');await page.close();
 };
 let failed=false;
 try{for(let i=0;i<cases.length;i+=3)for(const r of await Promise.allSettled(cases.slice(i,i+3).map(run)))if(r.status==='rejected'){failed=true;console.error(r.reason);}}finally{await browser.close();}
 process.exit(failed?1:0);
})();
