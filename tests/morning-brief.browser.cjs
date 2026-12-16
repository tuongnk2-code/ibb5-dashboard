const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
// Bản tin sáng: Trưởng phòng 08:45, trưởng bầy và nhân viên 08:00 (giờ VN), mỗi tài khoản một lần/ngày.
// Acc HoaNTB6 có thêm mục nộp phạt toàn phòng; CTV không nhận.
const cases=[
 {role:'manager',acc:'DNG.Tuongnk',time:'2026-12-13T01:50:00Z',expect:[/Bản tin sáng · số liệu chốt 12\/12\/2026/,/Toàn phòng/,/Chưa gửi báo cáo ngày 12\/12\/2026: DNG\.Vypv/],reload:true},
 {role:'manager',acc:'DNG.Tuongnk',time:'2026-12-13T01:05:00Z',expect:null,button:true},
 {role:'lead',acc:'DNG.HoaNTB6',time:'2026-12-13T01:05:00Z',expect:[/Bản tin sáng Bầy 3/,/Thành viên/,/DNG\.LanMH2/,/Kết quả \(của bạn\)/,/Theo dõi nộp phạt toàn phòng/,/Vi phạm báo cáo ngày 12\/12\/2026: DNG\.Vypv \(quá hạn chưa gửi\)/],reject:[/Tienna2|Hoantt/]},
 {role:'lead',acc:'DNG.Namnh170',time:'2026-12-13T01:05:00Z',expect:[/Bản tin sáng Bầy 2/],reject:[/Theo dõi nộp phạt/,/LanMH2/]},
 {role:'staff',acc:'DNG.LanMH2',width:390,time:'2026-12-13T01:05:00Z',expect:[/Bản tin sáng của DNG\.LanMH2/,/Xếp hạng Online trong phòng: \d+\/17/,/Dự Kiến Hủy/,/Lời nhắn/],reject:[/Tienna2|Hoantt|Vypv|Theo dõi nộp phạt/]},
 {role:'staff',acc:'DNG.LanMH2',time:'2026-12-13T00:40:00Z',expect:null,button:false},
 {role:'ctv',acc:'',time:'2026-12-13T01:50:00Z',expect:null,button:false},
];
(async()=>{
 const {createServer}=await import('../node_modules/vite/dist/node/index.js');
 const server=await createServer({server:{host:'127.0.0.1',port:5246,strictPort:true}});await server.listen();
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
  for(const c of cases){
   const page=await browser.newPage({viewport:{width:c.width||1440,height:950}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date(c.time));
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
   await page.route('**/api/daily-reports?*',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({serverTime:c.time,trackingStart:'2026-12-01',profiles:[{id:'v',acc:'DNG.Vypv',role:'staff',team:1}],reports:[],payments:[]})}));
   await page.route('**/js/app-gate.js',r=>r.fulfill({contentType:'application/javascript',body:`window.IBB5_CURRENT_PROFILE=${JSON.stringify({id:'u-'+c.role+c.acc,role:c.role,acc:c.acc||null})};document.getElementById('loginScreen').style.display='none';document.getElementById('appShell').style.display='';window.dashboard=await import('/js/main.js');const {installReportNotifications}=await import('/js/reportComments.js');installReportNotifications({getContractContext:window.dashboard.getContractNotificationContext,onOpenContract:window.dashboard.openPendingContract});`}));
   await page.route(url=>url.pathname==='/api/report-comments',r=>r.fulfill({json:{notifications:[],alertReads:[],ready:true,today:'2026-12-13',canAssign:false,isManager:false,myTeam:null,assigned:[],repliesInbox:[],created:[],people:[]}}));
   await page.route('https://**/*',r=>r.abort());await page.goto('http://127.0.0.1:5246/#overview');
   const launcher=page.locator('#ibbAssistantLauncher'),log=page.locator('#ibbAssistant .chat-messages'),label=c.role+' '+c.acc+' '+c.time;
   if(c.expect){
    await page.waitForFunction(()=>document.getElementById('ibbAssistantLauncher')?.classList.contains('has-brief'),null,{timeout:15000});
    const bell=page.locator('#reportNotificationButton');
    await page.waitForFunction(()=>/Bản tin sáng chưa xem/.test(document.getElementById('reportNotificationButton')?.getAttribute('aria-label')||''),null,{timeout:15000});
    assert.notEqual(await bell.locator('b').isHidden(),true,label+' chuông phải có số');
    await bell.click();await page.locator('.rc-inbox [data-open-brief]').click();
    assert.equal(await page.locator('#ibbAssistant').isVisible(),true,label+' bấm chuông mở trợ lý');
    const text=await log.innerText();
    assert.doesNotMatch(await bell.getAttribute('aria-label'),/Bản tin sáng chưa xem/,label+' đã xem thì bỏ khỏi chuông');
    for(const pattern of c.expect)assert.match(text,pattern,label);
    for(const pattern of c.reject||[])assert.doesNotMatch(text,pattern,label);
    assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0);
    if(process.env.BRIEF_SCREENSHOT_DIR)await page.locator('#ibbAssistant').screenshot({path:process.env.BRIEF_SCREENSHOT_DIR+'/brief-'+c.role+'-'+(c.acc||'none')+'.png'});
    if(c.reload){await page.reload();await page.waitForTimeout(7000);assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0,label+' gửi lần hai');await page.locator('#ibbAssistantLauncher').click();const again=await log.innerText();assert.equal((again.match(/Bản tin sáng · số liệu chốt/g)||[]).length,1,label+' tải lại vẫn còn đúng một bản tin');}
   }else{
    await page.waitForTimeout(7000);
    assert.equal(await page.locator('#ibbAssistantLauncher.has-brief').count(),0,label+' không được nhận bản tin');
    await launcher.click();assert.equal(await page.locator('#ibbAssistant .chat-brief').count(),0,label);
    assert.equal(await page.locator('#ibbAssistant .chat-quick button',{hasText:'Bản tin sáng'}).isVisible(),c.button,label);
   }
   assert.deepEqual(errors,[],label);await page.close();
   console.log('ok',label);
  }
 }finally{await browser.close();await server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
