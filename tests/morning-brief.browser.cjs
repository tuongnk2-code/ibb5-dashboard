const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
// Bản tin sáng: Trưởng phòng nhận lúc 08:45 (giờ VN), một lần/ngày; nhân viên và trưởng bầy không thấy.
(async()=>{
 const {createServer}=await import('../node_modules/vite/dist/node/index.js');
 const server=await createServer({server:{host:'127.0.0.1',port:5246,strictPort:true}});await server.listen();
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
  for(const [role,time] of [['manager','2026-12-13T01:50:00Z'],['manager','2026-12-13T01:40:00Z'],['lead','2026-12-13T01:50:00Z'],['staff','2026-12-13T01:50:00Z']]){
   const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date(time));
   await page.addInitScript(()=>{
    const contract=(id,extra={})=>({id,type:'Internet',status:'Bình thường',room:'IBB5',staff:'DNG.LanMH2',created:'2026-12-01',date:'',customer:'KH',...extra});
    window.IBB5_IMPORTED_DATA=[contract('ON1',{date:'2026-12-12',created:'2026-12-10'}),contract('ON2',{staff:'DNG.Hoantt',date:'2026-12-05'}),contract('TON1'),contract('TON2',{staff:'DNG.Tienna2'}),contract('HUY1',{status:'Đã chấm dứt hợp đồng'})];
    window.IBB5_PENDING_NOTES={TON1:{result:'Dự Kiến Hủy',expected:'2026-12-10'}};
    window.IBB5_SHARED_STATE={commitments:{},notes:window.IBB5_PENDING_NOTES,revisions:{}};
    window.IBB5_SYNC={refresh:async()=>false};
   });
   await page.route('**/api/assistant',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({configured:false})}));
   await page.route('**/js/auth.js',r=>r.fulfill({contentType:'application/javascript',body:'export async function getSession(){return {access_token:"test"}};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}'}));
   await page.route('**/js/api.js',r=>r.fulfill({contentType:'application/javascript',body:'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}'}));
   await page.route('**/api/daily-reports?*',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({serverTime:time,trackingStart:'2026-12-01',profiles:[{id:'v',acc:'DNG.Vypv',role:'staff',team:1}],reports:[],payments:[]})}));
   await page.route('**/js/app-gate.js',r=>r.fulfill({contentType:'application/javascript',body:`window.IBB5_CURRENT_PROFILE={id:'u-${role}',role:'${role}',acc:'${role==='manager'?'DNG.Tuongnk':'DNG.LanMH2'}'};document.getElementById('loginScreen').style.display='none';document.getElementById('appShell').style.display='';await import('/js/main.js');`}));
   await page.route('https://**/*',r=>r.abort());await page.goto('http://127.0.0.1:5246/#overview');
   const launcher=page.locator('#ibbAssistantLauncher'),log=page.locator('#ibbAssistant .chat-messages');
   if(role==='manager'&&time.endsWith('01:50:00Z')){
    await page.waitForFunction(()=>document.getElementById('ibbAssistantLauncher')?.classList.contains('has-brief'),null,{timeout:15000});
    await launcher.click();const text=await log.innerText();
    assert.match(text,/Bản tin sáng · số liệu chốt 12\/12\/2026/);assert.match(text,/Toàn phòng/);assert.match(text,/Việc nên làm hôm nay/);
    assert.match(text,/Dự Kiến Hủy/);assert.match(text,/Chưa gửi báo cáo ngày 12\/12\/2026: DNG\.Vypv/);
    assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('ibb5_morning_brief_v1:u-manager')),'2026-12-13');
    if(process.env.BRIEF_SCREENSHOT)await page.locator('#ibbAssistant').screenshot({path:process.env.BRIEF_SCREENSHOT});
    // Tải lại trong cùng ngày: không gửi lần hai.
    await page.reload();await page.waitForTimeout(7000);
    assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0);
   }else{
    await page.waitForTimeout(7000);
    assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0,role+' '+time+' không được nhận bản tin');
    await launcher.click();assert.doesNotMatch(await log.innerText(),/Bản tin sáng/);
    assert.equal(await page.locator('#ibbAssistant .chat-quick button',{hasText:'Bản tin sáng'}).isVisible(),role==='manager');
   }
   assert.deepEqual(errors,[]);await page.close();
   console.log('ok',role,time);
  }
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
