import { installExpectedDateFilter } from './pendingExpectedFilter.js';
import { installTableZoom } from './tableZoom.js';
import { canUseDigitalWorker, canViewDigitalWorker, canUseAssignedBusiness } from './digitalWorkerAccess.js';
import { installSidebarGroups } from './sidebarGroups.js';
import { metricProgressMarkup } from './metricProgressModel.js';
import { installMetricProgress } from './metricProgress.js';
import { renderDailyCommitments } from './dailyCommitments.js';
import { renderProspects } from './prospects.js';
import { renderDigitalWorker } from './digitalWorker.js';
import { renderGrowth } from './growth.js';
import { commitmentTarget, canViewCommitment } from './dashboardStateModel.js';
import { renderChannelShareChart } from './channelShareChart.js';
import { installContactDirectory } from './contactDirectory.js';
import { showStaffEncouragement } from './staffEncouragement.js';
import { showNoelGreeting } from './noelGreeting.js';
import { showNewYearGreeting } from './newYearGreeting.js';
import { installOverviewCards } from './overviewCards.js';
import { compareChannelSources } from './channelSourceComparison.js';
import { pendingFollowupContracts, pendingFollowupFilled, agedFollowupContracts } from './pendingInventory.js';
import { renderWeeklyReports } from './weeklyReports.js';
import { installDashboardAssistant } from './dashboardAssistant.js';
import { installRemainingSchedule } from './remainingSchedule.js';
import { PERF_FIELDS, matchesPerformanceFilters, performanceFilterOptions, sortPerformancePeople } from './performanceFilters.js';
import { cancellationReportRows } from './cancellationArchive.js';
import { includeInDashboardReports } from './reportScope.js';
import { scheduledOnlineContracts, scheduledAppointmentStatus, latestNetUpdate } from './pendingScheduleModel.js';
import { dailyPerformanceContracts, dailySoldContracts, normalNetSales } from './dailyPerformanceModel.js';
import { installAgedContractDetails } from './agedContractDetails.js';
import { installCancelledContractDetails } from './cancelledContractDetails.js';
import { performanceContractRows } from './performanceContractDetails.js';
import { quotePolicies } from './quotePolicy.js';
import { renderQuoteBuilder } from './quoteBuilder.js';
import { locationPicker } from './locationPicker.js';
import { fetchDashboardData } from './api.js';
import './responsive.js';
import './performanceView.js';
import { rememberFocus } from './liveEdits.js';
import { mergeNetSnapshot, isCancellationResult, skipsOnlineAppointment, requiresCancellationReason, canImportData, hasProcessingRequest } from './dashboardStateModel.js';
import { STAFF_ROSTER } from './staffRoster.js';
import { managedShare } from './managedKpi.js';
import { dailyPace } from './dailyPace.js';
import { monthlyStage, monthlyStagePace } from './monthlyStage.js';
import { pendingNetContracts } from './pendingNetModel.js';
import { periodGrowth } from './periodGrowth.js';
import { reportDay, validDay } from './dailyReportModel.js';
import { onlineCameraContracts, netWithOnlineCamera } from './cameraKpi.js';
import { prepaidShare } from './prepaidKpi.js';
import { overdueContracts, filterStaffTeam, isTerminatedNetContract, includeInOperationalReports, salesChannel, monthlyChannelContracts } from './analyticsDetails.js';

const formatPercent = value => Number.isFinite(value) ? value.toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + '%' : '—';
const sidebarGroups = installSidebarGroups();
const perfColumnFilters={};
let perfColumnSort={};

const { mockDATA, mockIBB_NET_META, mockIBB_CAM_META, mockIBB_TV_META, mockNET_LATEST, CONTACT_DATA } = await fetchDashboardData();


// ---- Original script 1  ----

(function(){if(window.IBB5_SHARED_STATE)return;try{const s=localStorage.getItem('ibb5_three_source_snapshot_v1');if(s){const v=JSON.parse(s);if(Array.isArray(v.data)&&v.data.length)window.IBB5_IMPORTED_DATA=v.data;window.IBB5_IMPORT_META=v.meta||{};window.IBB5_CANCELLED_NET=v.cancelledNet||[];}}catch(e){console.warn('Không đọc được bản dữ liệu lưu cục bộ',e)}})();


// ---- Original script 2  ----
const DATA=window.IBB5_IMPORTED_DATA||mockDATA;
// Payroll-only August data remains in raw storage and in the LCB API.
const dashboardData=()=>DATA.filter(includeInDashboardReports);
const operationalData=()=>dashboardData().filter(includeInOperationalReports);
const IBB_NET_META=mockIBB_NET_META;
const IBB_CAM_META=mockIBB_CAM_META;
const IBB_TV_META=mockIBB_TV_META;
DATA.forEach(x=>{if(window.IBB5_IMPORTED_DATA)return; if(x.type==='Internet'){const v=IBB_NET_META[x.id];if(v){x.created=v.created||x.created;x.date=v.date||'';x.staff=v.staff||x.staff;x.customer=v.customer||x.customer;x.prepaid=v.prepaid;x.sourceExcel=v.source||'';}}else if(x.type==='Camera'){const v=IBB_CAM_META[x.id];if(v){x.date=v.date||'';x.created=v.created||x.created;}}else if(x.type==='Truyền hình'){const v=IBB_TV_META[x.id];if(v)x.date=v.date||'';}});
const IBB_CALC={
 calendarDays:(a,b)=>!a||!b||a>b?0:Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000)+1,
 next:d=>{const t=new Date(d+'T12:00:00');t.setDate(t.getDate()+1);return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');},
 monthEnd:m=>{const y=+m.slice(0,4),mo=+m.slice(5);return m+'-'+String(new Date(y,mo,0).getDate()).padStart(2,'0');},
 prior:(m,day)=>{let t=new Date(m+'-01T12:00:00');t.setMonth(t.getMonth()-1);const pm=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0');return pm+'-'+String(Math.min(day,new Date(t.getFullYear(),t.getMonth()+1,0).getDate())).padStart(2,'0');},
 unique:arr=>new Set(arr.map(x=>x.id)).size,
 pending:(x,d)=>x.created&&x.created<=d&&(!x.date||x.date>d),
 validPrev:(rows,pm)=>rows.some(x=>x.date&&x.date.slice(0,7)===pm),
 notes:()=>{if(window.IBB5_PENDING_NOTES)return window.IBB5_PENDING_NOTES;try{return JSON.parse(localStorage.getItem('ibb5_pending_followup_v1')||'{}')}catch(e){return {}}},
 source:x=>IBB_CALC.notes()[x.id]?.source||x.sourceExcel||'',
 camOnline:(rows,asof)=>netWithOnlineCamera(rows,dashboardData(),asof),
};
const $=id=>document.getElementById(id);const colors=['#1684e6','#f47b20','#21b58b'],types=['Internet','Camera','Truyền hình'];let filtered=[],page=0;const fmt=n=>n.toLocaleString('vi-VN',{maximumFractionDigits:0});const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const count=(a,k)=>a.filter(x=>x.type===k).length;const online=x=>!!x.date;const day=x=>x.date||x.created;const rooms=[...new Set(dashboardData().map(x=>x.room).filter(Boolean))].sort();rooms.forEach(r=>$('room').insertAdjacentHTML('beforeend','<option>'+esc(r)+'</option>'));let dates=dashboardData().map(day).filter(Boolean).sort();$('from').value=reportDay().slice(0,7)+'-01';$('to').value=reportDay();document.addEventListener('ibb5-snapshot-updated',()=>{const snapshot=window.IBB5_SHARED_STATE?.snapshot;if(snapshot){window.IBB5_CANCELLED_NET=snapshot.cancelledNet||[];DATA.splice(0,DATA.length,...snapshot.data);dates=dashboardData().map(day).filter(Boolean).sort();const selected=$('room').value;$('room').innerHTML='<option value="">Tất cả phòng</option>'+[...new Set([...dashboardData().map(row=>row.room),selected].filter(Boolean))].sort().map(room=>'<option>'+esc(room)+'</option>').join('');$('room').value=selected;if(!$('room').value)$('room').value='';}});
let agedContracts=[];
const agedDetails=installAgedContractDetails({button:$('aged'),showPending:true,getRows:()=>agedContracts,getAsOf:()=>$('to').value,getNotes:()=>IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false,getDescription:asOf=>'Ngày theo dõi '+asOf.split('-').reverse().join('/')+' · HĐ cần theo dõi quá 7 ngày theo ngày tạo, gồm HĐ đã Online thiếu cập nhật'});
let performanceSelection=null;
const performanceTitles={sold:'HĐ bán mới',online:'HĐ Online trong tháng',previous:'HĐ Online cùng kỳ tháng trước',pending:'HĐ tồn',aged:'HĐ tồn trên 7 ngày'};
const performanceDetails=installAgedContractDetails({button:null,id:'performanceContractDialog',showPending:()=>['pending','aged'].includes(performanceSelection?.kind),showOnline:true,hideFollowup:()=>['online','previous'].includes(performanceSelection?.kind),getRows:()=>performanceContractRows(operationalData(),performanceSelection,IBB_CALC.notes()),getAsOf:()=>performanceSelection?.kind==='previous'?performanceSelection.previousCut:performanceSelection?.asOf,getNotes:()=>IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false,getTitle:()=>performanceTitles[performanceSelection.kind]+' · '+performanceSelection.label,getDescription:()=>performanceSelection.kind==='previous'?'Online từ '+performanceSelection.previousMonth+'-01 đến '+performanceSelection.previousCut:'Tháng '+performanceSelection.asOf.slice(0,7)+' · Ngày theo dõi '+performanceSelection.asOf.split('-').reverse().join('/')});
document.querySelector('#overview .overview-support').insertAdjacentHTML('beforeend','<div class="mini"><div class="name">HĐ Online cùng ngày tháng trước</div><label class="previous-day-picker">Ngày xem<input id="previousDayDate" type="date"></label><div class="value blue" id="previousDayOnline">—</div><div class="detail" id="previousDayOnlineNote">Số HĐ NET Online trong ngày đối chiếu</div></div>');
installOverviewCards();
let selectedPreviousDay='';
let overviewMetricSelection='pending';
const overviewMetricRows={pending:[],online:[],vvip:[],cameraKpi:[],previousDayOnline:[],soldToday:[],todayOnlineCount:[]},overviewMetricTitles={pending:'HĐ tồn cần theo dõi',online:'HĐ NET Online trong tháng',vvip:'HĐ V.VIP Online trong tháng',cameraKpi:'HĐ Camera Online trong tháng',previousDayOnline:'HĐ NET Online cùng ngày tháng trước',soldToday:'HĐ bán mới trong ngày',todayOnlineCount:'HĐ Online trong ngày'};
const overviewMetricDetails=installAgedContractDetails({button:null,id:'overviewMetricDialog',showPending:()=>overviewMetricSelection==='pending',showOnline:true,hideFollowup:()=>overviewMetricSelection==='online',sourceOnly:()=>['vvip','cameraKpi'].includes(overviewMetricSelection),getSourceLabel:()=>overviewMetricSelection==='vvip'?'Truyền hình':'Camera',getRows:()=>overviewMetricRows[overviewMetricSelection],getAsOf:()=>$('to').value,getNotes:()=>IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false,getTitle:()=>overviewMetricTitles[overviewMetricSelection],getDescription:asOf=>'Tháng '+asOf.slice(0,7)+' · Ngày theo dõi '+asOf.split('-').reverse().join('/')+($('room').value?' · '+$('room').value:' · Toàn phòng')});
for(const id of Object.keys(overviewMetricRows)){
 const trigger=$(id);trigger.setAttribute('role','button');trigger.tabIndex=0;trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','overviewMetricDialog');trigger.setAttribute('aria-label','Xem danh sách '+overviewMetricTitles[id]);
 trigger.addEventListener('click',()=>{overviewMetricSelection=id;overviewMetricDetails.open();});
 trigger.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();trigger.click();}});
}
function updatePreviousDayOnline(){
 const asOf=$('to').value||reportDay(),priorCut=IBB_CALC.prior(asOf.slice(0,7),+asOf.slice(-2)),priorMonth=priorCut.slice(0,7),picker=$('previousDayDate');
 picker.min=priorMonth+'-01';picker.max=IBB_CALC.monthEnd(priorMonth);
 if(!validDay(selectedPreviousDay)||selectedPreviousDay<picker.min||selectedPreviousDay>picker.max)selectedPreviousDay='';
 const selectedDay=selectedPreviousDay||priorCut;picker.value=selectedDay;
 const room=$('room').value,netRows=operationalData().filter(x=>x.type==='Internet'&&(!room||x.room===room));
 const rows=netRows.filter(x=>x.date===selectedDay&&x.id&&/^[A-Z0-9]+$/.test(x.id));
 $('previousDayOnline').textContent=IBB_CALC.validPrev(netRows,priorMonth)?fmt(IBB_CALC.unique(rows)):'—';
 $('previousDayOnlineNote').textContent='Online riêng ngày '+selectedDay.split('-').reverse().join('/')+(IBB_CALC.validPrev(netRows,priorMonth)?'':' · Chưa có dữ liệu NET tháng '+priorMonth+' để đối chiếu.');
 $('previousDayOnline').title=$('previousDayOnlineNote').textContent;
 overviewMetricRows.previousDayOnline=[...new Map(rows.map(row=>[row.id,row])).values()];
 overviewMetricTitles.previousDayOnline='HĐ NET Online ngày '+selectedDay.split('-').reverse().join('/');
 overviewMetricDetails.refresh();
}
$('previousDayDate').addEventListener('change',()=>{selectedPreviousDay=$('previousDayDate').value;updatePreviousDayOnline();});
function base(){return operationalData().filter(x=>(!$('from').value||day(x)>=$('from').value)&&(!$('to').value||day(x)<=$('to').value)&&(!$('room').value||x.room===$('room').value))}function update(){
 filtered=base();page=0;
 const month=($('to').value||reportDay()).slice(0,7),asOf=$('to').value||month+'-30',start=month+'-01',last=IBB_CALC.monthEnd(month),room=$('room').value;
 const netRows=operationalData().filter(x=>x.type==='Internet'&&(!room||x.room===room));const onlineRows=netRows.filter(x=>x.id&&/^[A-Z0-9]+$/.test(x.id)&&typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&x.date>=start&&x.date<=asOf);
 const totalOnline=IBB_CALC.unique(onlineRows),target=getCommit(month,room||'__ALL__').manager;
 const staffCount=new Set(PERSONNEL.filter(person=>!room||person.room===room).map(person=>person.acc.trim().toLowerCase())).size;
 $('staffProductivity').textContent=staffCount?fmt(totalOnline/staffCount):'—';$('staffProductivity').setAttribute('aria-label',$('staffProductivity').textContent+' HĐ/NS');
 $('staffProductivityNote').textContent=staffCount?fmt(totalOnline)+' HĐ NET Online / '+staffCount+' nhân sự':'Chưa có danh sách nhân sự của phòng đang chọn';
 const elapsed=IBB_CALC.calendarDays(start,asOf),remaining=IBB_CALC.calendarDays(IBB_CALC.next(asOf),last),allDays=elapsed+remaining;
 // Cửa sổ 7 ngày lịch gần nhất (bao gồm ngày chốt), tính cả Chủ nhật.
 const windowDate=new Date(asOf+'T12:00:00');windowDate.setDate(windowDate.getDate()-6);
 const windowStart=windowDate.getFullYear()+'-'+String(windowDate.getMonth()+1).padStart(2,'0')+'-'+String(windowDate.getDate()).padStart(2,'0');
 const calendarDays7=IBB_CALC.calendarDays(windowStart,asOf);
 const online7=IBB_CALC.unique(netRows.filter(x=>x.date&&x.date>=windowStart&&x.date<=asOf));
 const pace7=calendarDays7?online7/calendarDays7:null;
 const pace=elapsed?totalOnline/elapsed:null,forecast=pace7===null?null:totalOnline+Math.round(pace7*remaining),gap=target===null?null:Math.max(0,target-totalOnline);
 const show=n=>n===null?'—':fmt(n);const number=n=>n===null?'—':fmt(n);
 $('online').textContent=fmt(totalOnline);$('online').title='Mã HĐ NET duy nhất có Ngày Online từ '+start+' đến '+asOf+'; nguồn NET được nhập mới nhất có ưu tiên tuyệt đối.';$('target').textContent=target===null?'Chưa ký cam kết':fmt(target);
 $('rate').textContent=target===null?'Chưa có target đã ký':target===0?'Mục tiêu bằng 0':formatPercent(totalOnline/target*100)+' mục tiêu';$('targetBar').style.width=target>0?Math.min(100,totalOnline/target*100)+'%':'0%';
 $('forecast').textContent=forecast===null?'—':fmt(forecast)+' HĐ';$('forecastNote').textContent=target===null?'Chưa có cam kết để đối chiếu':forecast===null?'Chưa có ngày lịch':forecast<target?'Dự kiến thiếu '+fmt(target-forecast)+' HĐ':'Dự kiến đạt/vượt '+fmt(forecast-target)+' HĐ';$('forecastBar').style.width=target>0&&forecast!==null?Math.min(100,forecast/target*100)+'%':'0%';
 $('forecastRatio').textContent=target===null?'Tỷ lệ dự phóng: chưa ký cam kết':target===0?'Cam kết tháng bằng 0 — không tính tỷ lệ':forecast===null?'—':('Dự phóng đạt '+formatPercent(forecast/target*100)+' / '+fmt(target)+' HĐ cam kết');
 $('forecastPace7').textContent='Pace 7 ngày ('+windowStart.split('-').reverse().join('/')+' – '+asOf.split('-').reverse().join('/')+'): '+fmt(online7)+' HĐ / '+calendarDays7+' ngày lịch = '+show(pace7)+' HĐ/ngày · còn '+remaining+' ngày';
 const followupRows=dashboardData().filter(row=>row.type==='Internet'&&(!room||row.room===room)&&(includeInOperationalReports(row)||hasProcessingRequest(IBB_CALC.notes()[row.id])));const pend=pendingNetContracts(followupRows,IBB_CALC.notes(),asOf).filter(row=>window.IBB5_ROLE?.canView(row)??true);$('pending').textContent=fmt(pend.length);$('pending').closest('.mini').querySelector('.detail').textContent='NET mới nhất · Bình thường · Chưa có ngày Online';agedContracts=agedFollowupContracts(followupRows,IBB_CALC.notes(),asOf).filter(row=>window.IBB5_ROLE?.canView(row)??true);$('aged').textContent=fmt(agedContracts.length);agedDetails.refresh();
 const tvOnline=dashboardData().filter(x=>x.type==='Truyền hình'&&(!room||x.room===room)&&x.id&&/^[A-Z0-9]+$/.test(x.id)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')&&x.date>=start&&x.date<=asOf);
 const tvVvipOnline=tvOnline.filter(x=>x.vvip===true||(x.vvip==null&&IBB_TV_META[x.id]?.vvip===true));
 const vvipCount=IBB_CALC.unique(tvVvipOnline);
 const payCount=IBB_CALC.unique(tvOnline);
 $('vvip').textContent=fmt(vvipCount);$('vvip').title='V.VIP: '+vvipCount+' mã HĐ duy nhất; gói ở cột H, Ngày Online ở cột P của nguồn Truyền hình mới nhất.';
 const prepaid=prepaidShare(onlineRows),p=prepaid.count;
 const cameraOnline=IBB_CALC.camOnline(onlineRows,asOf);
 const sourceCameraOnline=onlineCameraContracts(dashboardData(),start,asOf,room);
 $('cameraKpi').textContent=fmt(sourceCameraOnline.length);$('cameraKpi').title='Mã HĐ Camera duy nhất có Ngày Online từ '+start+' đến '+asOf+'; nguồn Camera mới nhất, không yêu cầu NET Online cùng tháng.';
 for(const [key,rows] of Object.entries({pending:pend,online:onlineRows,vvip:tvVvipOnline,cameraKpi:sourceCameraOnline}))overviewMetricRows[key]=[...new Map(rows.map(row=>[row.id,row])).values()];
 overviewMetricDetails.refresh();
 $('gap').textContent=number(gap);$('pace').textContent=show(pace7);$('pnRate').textContent=totalOnline?(formatPercent(payCount/totalOnline*100)):'—';$('pnRate').title=fmt(payCount)+' HĐ Pay Online / '+fmt(totalOnline)+' HĐ NET Online';
 const managed=managedShare(onlineRows);$('managed').textContent=managed.percent===null?'—':formatPercent(managed.percent);$('managed').title=fmt(managed.count)+' / '+fmt(managed.total)+' HĐ NET Online · CNQL DNG_01 hoặc DNG_02 · từ '+start+' đến '+asOf;
 $('managedNote').textContent=fmt(managed.count)+' / '+fmt(managed.total)+' HĐ NET Online';
 const priorCut=IBB_CALC.prior(month,+asOf.slice(-2)),priorMonth=priorCut.slice(0,7),priorRows=netRows.filter(x=>x.date&&x.date.slice(0,7)===priorMonth);
 const previous=IBB_CALC.validPrev(netRows,priorMonth)?IBB_CALC.unique(priorRows.filter(x=>x.date<=priorCut)):null;
 updatePreviousDayOnline();
 $('growth').textContent=previous===null?'—':(previous===0?'—':formatPercent((totalOnline-previous)/previous*100));$('growth').title=previous===null?'Chưa có dữ liệu NET tháng trước':('Tháng trước cùng kỳ '+previous+' HĐ; tăng/giảm '+(totalOnline-previous)+' HĐ');
 const growthChange=previous===null?null:totalOnline-previous,priorRange=('01/'+priorMonth.slice(5))+'–'+priorCut.slice(8)+'/'+priorMonth.slice(5);
 $('growthNote').textContent=previous===null?'Chưa có dữ liệu NET tháng '+priorMonth+' để đối chiếu.':'Cùng kỳ '+priorRange+': '+fmt(previous)+' HĐ · '+(growthChange===0?'Không đổi':(growthChange>0?'Tăng ':'Giảm ')+fmt(Math.abs(growthChange))+' HĐ')+(previous===0?' · Chưa tính tỷ lệ vì kỳ trước bằng 0.':'');
 $('dailyTitle').textContent='Kết quả kinh doanh ngày '+asOf.split('-').reverse().join('/');const soldContracts=dailySoldContracts(netRows,IBB_CALC.notes(),PERSONNEL).filter(row=>row.created===asOf),sold=soldContracts.length,todayRows=[...new Map(onlineRows.filter(row=>row.date===asOf).map(row=>[row.id,row])).values()],today=todayRows.length,paceDays=dailyPace(gap,asOf),dailyBenchmark=paceDays.pace,stage=monthlyStage(target,totalOnline,asOf),stagePace=monthlyStagePace(stage,asOf),progress=stagePace.pace===null?null:stagePace.pace===0?100:today/stagePace.pace*100;
 $('soldToday').textContent=fmt(sold)+' HĐ';$('soldToday').title='NET tạo trong ngày, thuộc danh sách nhân sự; loại HĐ chấm dứt, kết quả Hủy hoặc đã được TP duyệt hủy — cùng công thức bảng theo dõi Bán/Online.';$('soldToday').closest('.mini').querySelector('.detail').textContent='NET tạo trong ngày, đã loại HĐ hủy';$('todayOnlineCount').textContent=fmt(today)+' HĐ';$('todayOnline').textContent=stagePace.pace===0?fmt(today)+' HĐ · Đã đạt':fmt(today)+' / '+(stagePace.pace===null?'—':fmt(stagePace.pace))+' HĐ';$('todayBar').dataset.progress=progress===null?'':String(progress);$('todayOnline').closest('.mini').querySelector('.name').textContent='Online / Ngày · Chặng '+stage.stage+'/3';$('todayOnline').title=stage.missing===null?'Chưa có kế hoạch tháng đã ký':stage.missing===0?'Đã đạt mục tiêu chặng':stagePace.remaining?fmt(stage.missing)+' HĐ còn thiếu / '+stagePace.days+' ngày còn lại đến '+stage.deadline.split('-').reverse().join('/')+'; làm tròn lên, gồm Chủ nhật.':'Hạn chặng hôm nay: cần bổ sung '+fmt(stage.missing)+' HĐ.';$('todayPaceDescription').textContent=stagePace.pace===null?'Chưa có kế hoạch tháng đã ký':stagePace.pace===0?'Đã đủ mục tiêu '+stage.percent+'%':(stagePace.remaining?'Cần '+fmt(stagePace.pace)+' HĐ/ngày đến ':'Cần bổ sung '+fmt(stagePace.pace)+' HĐ hôm nay · ')+stage.deadline.split('-').reverse().join('/');$('todayBar').style.width=(progress===null?0:Math.min(100,progress))+'%';$('dailyBar').style.width=(progress===null?0:Math.min(100,progress))+'%';
 overviewMetricRows.soldToday=soldContracts;overviewMetricRows.todayOnlineCount=todayRows;
 overviewMetricTitles.soldToday='HĐ bán mới ngày '+asOf.split('-').reverse().join('/');overviewMetricTitles.todayOnlineCount='HĐ NET Online ngày '+asOf.split('-').reverse().join('/');overviewMetricDetails.refresh();
 const stageCard=$('dailyProgress').closest('.mini');
 stageCard.querySelector('.name').textContent='Online còn thiếu · Chặng '+stage.stage+'/3';
 $('dailyProgress').textContent=stage.missing===null?'—':fmt(stage.missing)+' HĐ';
 $('dailyProgress').classList.toggle('red',stage.missing>0);$('dailyProgress').classList.toggle('green',stage.missing===0);
 stageCard.dataset.tone=stage.missing>0?'amber':'green';
 $('dailyPaceDescription').textContent='Đến '+stage.deadline.split('-').reverse().join('/')+' · '+stage.percent+'% kế hoạch'+(stage.required===null?' · Chưa có kế hoạch tháng đã ký':' · Cần '+fmt(stage.required)+' / Đã Online '+fmt(totalOnline)+' HĐ');
 $('dailyProgress').title=$('dailyPaceDescription').textContent;
 $('dailyBar').parentElement.hidden=true;
 const dayCompletion=dailyBenchmark===null?null:dailyBenchmark===0?(target!==null&&totalOnline>=target?100:null):today/dailyBenchmark*100;
 $('dayCompletionRatio').textContent=dailyBenchmark===0?fmt(today)+' HĐ · Đã đạt':fmt(today)+' / '+(dailyBenchmark===null?'—':fmt(dailyBenchmark))+' HĐ';
 $('dayCompletionRatio').title='Online thực hiện trong ngày / Online trung bình ngày còn lại của tháng cần đạt. '+(dailyBenchmark===null?'Chưa có mức cần đạt.':dailyBenchmark===0?'Đã hoàn thành kế hoạch tháng.':fmt(gap)+' HĐ còn thiếu / '+paceDays.days+' ngày còn lại, gồm Chủ nhật.');
 $('dayCompletionPercent').textContent=dayCompletion===null?'—':dayCompletion.toLocaleString('vi-VN',{maximumFractionDigits:1})+'%';
 $('dayCompletionPercent').title=$('dayCompletionRatio').title;
 // Additional display positions reuse the existing calculated values.
 $('remainingDailyOnline').textContent=show(dailyBenchmark);$('remainingDailyOnline').title='HĐ còn thiếu kế hoạch tháng / số ngày còn lại trong tháng, gồm Chủ nhật.';
 $('remainingDailyOnlineNote').textContent=gap===null?'Chưa có target tháng đã ký':paceDays.days===0?'Tháng đã hết ngày còn lại':fmt(gap)+' HĐ / '+paceDays.days+' ngày còn lại, gồm Chủ nhật';
 $('rangeLabel').textContent='Tháng '+month+' · đến '+asOf+' · '+(room||'Toàn phòng')+' · Pace gồm Chủ nhật';
 let el=document.getElementById('ibbQualitySummary');if(el){el.querySelector('[data-k="prepaid"]').textContent=prepaid.percent===null?'—':formatPercent(prepaid.percent);el.querySelector('[data-k="prepaid"]').title=p+' / '+prepaid.total+' HĐ NET Online có CLBH từ 3T trở lên';el.querySelector('[data-k="camera"]').textContent=fmt(IBB_CALC.unique(cameraOnline))+' / '+fmt(totalOnline);el.querySelector('[data-k="coverage"]').textContent=totalOnline?formatPercent(cameraOnline.length/totalOnline*100):'—';}
 renderRooms();renderCharts();renderDetails();window.refreshCommitUI?.();if(typeof perfRender==='function')perfRender();}
function renderRooms(){let r=[...new Set(filtered.map(x=>x.room))].sort();$('roomRows').innerHTML=r.length?r.map(k=>{let a=filtered.filter(x=>x.room===k);return '<tr><td><b>'+esc(k||'Chưa phân loại')+'</b></td>'+types.map(t=>'<td class="num">'+fmt(count(a,t))+'</td>').join('')+'<td class="num"><b>'+fmt(a.length)+'</b></td><td class="num">'+fmt(a.filter(online).length)+'</td></tr>'}).join(''):'<tr><td colspan="6" class="empty">Không có dữ liệu</td></tr>'}function setup(id){let c=$(id),dpr=window.devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;c.width=w*dpr;c.height=h*dpr;let g=c.getContext('2d');g.scale(dpr,dpr);return {g,w,h}}function renderCharts(){if(!$("line")||!$("donut")||!$("mixlegend"))return;let {g,w,h}=setup('line');let a=filtered.filter(online),days=[...new Set(a.map(x=>x.date))].sort(),max=Math.max(1,...days.flatMap(d=>types.map(t=>a.filter(x=>x.date===d&&x.type===t).length)));let l=40,r=12,t=18,b=35;g.font='11px Segoe UI';g.strokeStyle='#e9eef4';g.fillStyle='#8b9bad';for(let i=0;i<=4;i++){let y=t+(h-t-b)*i/4;g.beginPath();g.moveTo(l,y);g.lineTo(w-r,y);g.stroke();g.fillText(String(Math.round(max*(4-i)/4)),6,y+4)}types.forEach((typ,j)=>{g.strokeStyle=colors[j];g.lineWidth=2.5;g.beginPath();days.forEach((d,i)=>{let v=a.filter(x=>x.date===d&&x.type===typ).length,x=l+(w-l-r)*(days.length===1?.5:i/(days.length-1)),y=t+(h-t-b)*(1-v/max);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke()});g.fillStyle='#8b9bad';days.forEach((d,i)=>{if(i%Math.max(1,Math.ceil(days.length/7))===0){let x=l+(w-l-r)*(days.length===1?.5:i/(days.length-1));g.fillText(d.slice(5),x-12,h-10)}});if(!days.length){g.fillText('Không có bản ghi Online trong khoảng lọc',l+15,h/2)}let d=setup('donut'),ctx=d.g,vals=types.map(t=>count(filtered,t)),sum=vals.reduce((a,b)=>a+b,0),cx=d.w/2,cy=d.h/2,R=Math.min(d.w,d.h)*.33,start=-Math.PI/2;vals.forEach((v,i)=>{if(!sum)return;ctx.beginPath();ctx.strokeStyle=colors[i];ctx.lineWidth=27;ctx.arc(cx,cy,R,start,start+2*Math.PI*v/sum);ctx.stroke();start+=2*Math.PI*v/sum});ctx.fillStyle='#20344a';ctx.textAlign='center';ctx.font='bold 28px Segoe UI';ctx.fillText(fmt(sum),cx,cy+5);ctx.font='12px Segoe UI';ctx.fillStyle='#91a0ae';ctx.fillText('Bản ghi',cx,cy+25);$('mixlegend').innerHTML=types.map((t,i)=>'<span><i class="dot" style="background:'+colors[i]+'"></i>'+t+': <b>'+fmt(vals[i])+'</b></span>').join('')}function detailBase(){let q=$('search').value.toLowerCase(),t=$('type').value;return filtered.filter(x=>(!t||x.type===t)&&(!q||[x.id,x.package,x.staff,x.room].some(v=>v.toLowerCase().includes(q))))}function renderDetails(){let a=detailBase(),pages=Math.max(1,Math.ceil(a.length/100));page=Math.min(Math.max(0,page),pages-1);$('page').textContent=(page+1)+' / '+pages+' · '+fmt(a.length)+' dòng';$('prev').disabled=page===0;$('next').disabled=page>=pages-1;$('detailRows').innerHTML=a.slice(page*100,page*100+100).map(x=>'<tr><td><b>'+esc(x.id)+'</b></td><td>'+esc(x.type)+'</td><td>'+esc(x.room)+'</td><td>'+esc(x.staff||'—')+'</td><td>'+esc(x.package)+'</td><td>'+esc(x.created||'—')+'</td><td>'+esc(x.date||'—')+'</td><td><span class="pill">'+esc(x.status||'Không rõ')+'</span></td></tr>').join('')||'<tr><td colspan="8" class="empty">Không có dữ liệu phù hợp</td></tr>'}['from','to','room'].forEach(id=>$(id).addEventListener('change',update));['type','search'].forEach(id=>$(id).addEventListener(id==='search'?'input':'change',()=>{page=0;renderDetails()}));$('prev').onclick=()=>{page--;renderDetails()};$('next').onclick=()=>{page++;renderDetails()};$('reset').onclick=()=>{$('from').value=dates[0]||'';$('to').value=dates.at(-1)||'';$('room').value='';$('type').value='';$('search').value='';update()};$('export').onclick=()=>{let cols=['id','type','room','staff','package','created','date','status'],csv='\ufeff'+cols.join(',')+'\r\n'+detailBase().map(x=>cols.map(k=>'"'+String(x[k]||'').replace(/"/g,'""')+'"').join(',')).join('\r\n');let url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='bao_cao_dashboard.csv';a.click();URL.revokeObjectURL(url)};window.addEventListener('resize',renderCharts);
const PERSONNEL=[{"name": "Nguyễn Thị Bích Hòa", "acc": "DNG.HoaNTB6", "room": "IBB5", "tenure": "13+ tháng", "team": "3", "role": "Trưởng Bầy"}, {"name": "Nguyễn Thị Thanh Hoa", "acc": "DNG.Hoantt", "room": "IBB5", "tenure": "13+ tháng", "team": "2", "role": ""}, {"name": "Ngô Hoài Nam", "acc": "DNG.Namnh170", "room": "IBB5", "tenure": "13+ tháng", "team": "2", "role": ""}, {"name": "Nguyễn Anh Tiến", "acc": "DNG.Tienna2", "room": "IBB5", "tenure": "13+ tháng", "team": "2", "role": ""}, {"name": "Phan Văn Vĩ", "acc": "DNG.Vypv", "room": "IBB5", "tenure": "13+ tháng", "team": "1", "role": "Trưởng Bầy"}, {"name": "Nguyễn Thành Nhân", "acc": "DNG.Nhannt137", "room": "IBB5", "tenure": "13+ tháng", "team": "2", "role": ""}, {"name": "Nguyễn Phước Trí", "acc": "DNG.TriNP", "room": "IBB5", "tenure": "7-12 tháng", "team": "1", "role": ""}, {"name": "Lê Thị Hoàng Oanh", "acc": "DNG.OanhLTH3", "room": "IBB5", "tenure": "13+ tháng", "team": "1", "role": ""}, {"name": "Hạ Minh Chương", "acc": "DNG.ChuongHM", "room": "IBB5", "tenure": "13+ tháng", "team": "1", "role": ""}, {"name": "Hồ Xuân Đạt", "acc": "DNG.DatHX4", "room": "IBB5", "tenure": "13+ tháng", "team": "1", "role": ""}, {"name": "Mai Hoàng Lân", "acc": "DNG.LanMH2", "room": "IBB5", "tenure": "13+ tháng", "team": "3", "role": ""}, {"name": "Lê Minh Mẫn", "acc": "DNG.ManLM3", "room": "IBB5", "tenure": "13+ tháng", "team": "3", "role": ""}, {"name": "Nguyễn Vũ Ngọc Hân", "acc": "DNG.HanNVN", "room": "IBB5", "tenure": "7-12 tháng", "team": "3", "role": ""}, {"name": "Lê Trần Doãn", "acc": "DNG.DoanLT4", "room": "IBB5", "tenure": "5 tháng", "team": "3", "role": ""}, {"name": "Trần Phước Nguyên", "acc": "DNG.NguyenTP10", "room": "IBB5", "tenure": "4 tháng", "team": "1", "role": ""}, {"name": "Nguyễn Đình Bách", "acc": "DNG.BachND7", "room": "IBB5", "tenure": "5 tháng", "team": "3", "role": ""}, {"name": "DNG.DatBTH", "acc": "DNG.DatBTH", "room": "IBB5", "tenure": "Chưa có", "team": "3", "role": ""}].map(person=>({...person,team:String(STAFF_ROSTER.find(staff=>staff.acc.toLowerCase()===person.acc.toLowerCase())?.team??person.team)}));
const COMMIT_KEY='fpt_ibb_monthly_commitments_v2';const commitmentDrafts=new Map(),commitmentSaving=new Set();
let commitDB=window.IBB5_SHARED_STATE?.commitments||{};if(!window.IBB5_SHARED_STATE)try{commitDB=JSON.parse(localStorage.getItem(COMMIT_KEY)||'{}')||{}}catch(e){}
function getCommit(month,room,performance=false){let r=commitDB[month]?.[room]||{};let staff={};for(const [acc,v] of Object.entries(performance?{...r.performanceStaff,...r.staff}:r.staff||{})){if(v.status==='approved'&&Number.isInteger(v.value))staff[acc]=v.value}return {manager:r.manager?.status==='signed'?r.manager.value:null,staff}}
async function persist(action,options={}){
 const month=document.getElementById('ckMonth').value,key=month+':'+(action==='sign'?'__manager__':options.acc),edited=['sign','submit'].includes(action),draft=edited?commitmentDrafts.get(key):null;
 if(commitmentSaving.has(key))return;
 commitmentSaving.add(key);commitSaveStatus.textContent='Đang lưu cam kết…';refreshCommitUI();
 try{
  if(window.IBB5_SYNC)commitDB=await window.IBB5_SYNC.commit({action,month,room:'__ALL__',...options,expectedRevision:draft?.revision,...(draft?{expectedTarget:draft.base}:{})});
  else localStorage.setItem(COMMIT_KEY,JSON.stringify(commitDB));
  if(edited)commitmentDrafts.delete(key);
  commitSaveStatus.textContent='Đã lưu cam kết thành công.';
 }catch(err){
  if(err.status===409&&err.row&&draft){draft.base=commitmentTarget(err.row.data,action,options.acc);draft.revision=err.row.revision;}
  commitSaveStatus.textContent='Chưa lưu được. '+err.message+' Nội dung đang nhập vẫn được giữ lại.';
  alert(commitSaveStatus.textContent);
 }finally{commitmentSaving.delete(key);refreshCommitUI();if(!window.IBB5_SYNC)update();}
}
function record(){let month=document.getElementById('ckMonth').value;commitDB[month]??={};commitDB[month].__ALL__??={manager:null,staff:{}};return commitDB[month].__ALL__}
function ckEscape(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function refreshCommitUI(){
 const restoreFocus=rememberFocus(document.getElementById('commitments'));
 const m=document.getElementById('ckMonth');if(!m)return;
 const profile=window.IBB5_CURRENT_PROFILE;if(profile){document.getElementById('ckRole').value=profile.role==='manager'?'manager':'staff';document.getElementById('ckRole').disabled=true;if(profile.role!=='manager'){document.getElementById('ckActor').value=profile.acc||'';document.getElementById('ckActor').disabled=true;}document.getElementById('ckImport').disabled=profile.role!=='manager';}
 const r=record(),role=document.getElementById('ckRole').value,actor=document.getElementById('ckActor').value;
 const people=PERSONNEL.filter(person=>!profile||canViewCommitment(profile,person.acc));
 document.querySelector('#commitments .ck-manager').style.display=profile&&profile.role!=='manager'?'none':'';document.getElementById('ckDifference').parentElement.style.display=profile&&profile.role!=='manager'?'none':'';
 document.querySelector('#commitments .ck-table thead th:last-child').textContent=profile?.role==='manager'?'Trưởng phòng nhập / sửa / duyệt':'Đăng ký / cập nhật';
 const actorInput=document.getElementById('ckActor');for(const option of actorInput.options)option.hidden=!!profile&&!canViewCommitment(profile,option.value);
 let approved=0,waiting=0,sum=0;
 for(const p of people){const v=r.staff[p.acc];if(v?.status==='approved'){approved++;sum+=v.value}if(v?.status==='pending')waiting++}
 document.getElementById('ckRoomGoal').textContent=r.manager?.status==='signed'?r.manager.value+' HĐ':'Chưa ký';
 document.getElementById('ckApproved').textContent=sum+' HĐ';document.getElementById('ckWaiting').textContent=waiting+' đề xuất';
 document.getElementById('ckDifference').textContent=r.manager?.status==='signed'?(sum-r.manager.value)+' HĐ':'—';
 document.getElementById('ckManagerGoal').value=commitmentDrafts.get(m.value+':__manager__')?.value??r.manager?.value??'';if(document.getElementById('ckDiscard'))document.getElementById('ckDiscard').hidden=!commitmentDrafts.has(m.value+':__manager__');
 const managerSaving=commitmentSaving.has(m.value+':__manager__');document.getElementById('ckManagerGoal').disabled=role!=='manager'||managerSaving;document.getElementById('ckSign').disabled=role!=='manager'||managerSaving;document.getElementById('ckSign').textContent=managerSaving?'Đang lưu…':'Ký / cập nhật target phòng';
 document.getElementById('ckCount').textContent=people.length;
 document.getElementById('ckRows').innerHTML=people.slice().sort((a,b)=>Number(a.team)-Number(b.team)).map(p=>{
  const v=r.staff[p.acc],saving=commitmentSaving.has(m.value+':'+p.acc),canSubmit=!saving&&(role==='manager'||actor===p.acc),canApprove=!saving&&role==='manager';
  const status=v?.status==='approved'?'Đã duyệt':v?.status==='pending'?'Chờ duyệt':v?.status==='rejected'?'Từ chối':'Chưa đăng ký';
  const draft=commitmentDrafts.get(m.value+':'+p.acc),goal=draft?.value??v?.value??'',plan=draft?.plan??v?.plan??'',approvedGoal=v?.status==='approved'?v.value+' HĐ':'—';
  return `<tr><td class="ck-person"><b>${ckEscape(p.name)}</b><small>${ckEscape(p.acc)}</small></td><td>Bầy ${p.team}</td><td class="ck-commit-val"><b>${approvedGoal}</b><small>${v?.status==='pending'?'Đề xuất: '+v.value:' '}</small></td><td><span class="ck-state ${v?.status||''}">${status}</span></td><td class="ck-plan">${ckEscape(v?.plan||'—')}</td><td><div class="ck-edit-grid"><label>Mục tiêu HĐ<input type="number" min="0" step="1" data-goal="${ckEscape(p.acc)}" value="${goal}" ${canSubmit?'':'disabled'}></label><label>Ghi chú / Kế hoạch<input type="text" data-plan="${ckEscape(p.acc)}" value="${ckEscape(plan)}" placeholder="Kế hoạch / lý do sửa" ${canSubmit?'':'disabled'}></label><div class="ck-actions"><button class="primary" data-submit="${ckEscape(p.acc)}" ${canSubmit?'':'disabled'}>${saving?'Đang lưu…':'Lưu đề xuất'}</button>${draft&&!saving?`<button type="button" data-discard-commit="${ckEscape(p.acc)}">Bỏ sửa</button>`:''}${canApprove&&v?.status==='pending'?`<button class="ck-approve" data-approve="${ckEscape(p.acc)}">Duyệt</button><button class="ck-reject" data-reject="${ckEscape(p.acc)}">Từ chối</button>`:''}${canApprove&&v?.status==='approved'?`<button class="ck-reject" data-revise="${ckEscape(p.acc)}">Yêu cầu điều chỉnh</button>`:''}</div></div></td></tr>`;
 }).join('');
 document.querySelectorAll('[data-submit]').forEach(b=>b.onclick=()=>{const acc=b.dataset.submit,v=document.querySelector('[data-goal="'+acc+'"]').value,plan=document.querySelector('[data-plan="'+acc+'"]').value;if(v.trim()===''||!Number.isInteger(+v)||+v<0)return alert('Nhập mục tiêu nguyên không âm');if(r.staff[acc]?.status==='approved'&&!confirm('Thay đổi mục tiêu đã duyệt sẽ chuyển về Chờ duyệt. Tiếp tục?'))return;if(!window.IBB5_SYNC)r.staff[acc]={value:+v,plan,status:'pending',submittedAt:new Date().toISOString()};persist('submit',{acc,value:+v,plan})});
 document.querySelectorAll('[data-approve]').forEach(b=>b.onclick=()=>{const v=r.staff[b.dataset.approve];if(v){if(!window.IBB5_SYNC){v.status='approved';v.reviewedAt=new Date().toISOString();}persist('approve',{acc:b.dataset.approve})}});
 document.querySelectorAll('[data-reject]').forEach(b=>b.onclick=()=>{const v=r.staff[b.dataset.reject];if(v){if(!window.IBB5_SYNC)v.status='rejected';persist('reject',{acc:b.dataset.reject})}});
 restoreFocus();
 document.querySelectorAll('[data-revise]').forEach(b=>b.onclick=()=>{const v=r.staff[b.dataset.revise];if(v&&confirm('Yêu cầu nhân sự điều chỉnh cam kết đã duyệt?')){if(!window.IBB5_SYNC)v.status='rejected';persist('revise',{acc:b.dataset.revise})}});
}
window.refreshCommitUI=refreshCommitUI;
const commitSaveStatus=document.createElement('p');commitSaveStatus.id='ckSaveStatus';commitSaveStatus.setAttribute('role','status');commitSaveStatus.setAttribute('aria-live','polite');document.getElementById('ckRows').closest('table').before(commitSaveStatus);
const commitRoot=document.getElementById('commitments'),discardTarget=document.createElement('button');discardTarget.id='ckDiscard';discardTarget.type='button';discardTarget.textContent='Bỏ sửa target';discardTarget.hidden=true;document.getElementById('ckSign').after(discardTarget);
discardTarget.onclick=()=>{commitmentDrafts.delete(document.getElementById('ckMonth').value+':__manager__');refreshCommitUI();};
commitRoot.addEventListener('input',event=>{const input=event.target,month=document.getElementById('ckMonth').value,acc=input.dataset.goal||input.dataset.plan,key=month+':'+(input.id==='ckManagerGoal'?'__manager__':acc);if(!acc&&input.id!=='ckManagerGoal')return;const previousDraft=commitmentDrafts.get(key),base=previousDraft?previousDraft.base:commitmentTarget(record(),input.id==='ckManagerGoal'?'sign':'submit',acc);const revision=previousDraft?.revision??window.IBB5_SHARED_STATE?.revisions['commit:'+month+':__ALL__']??0;if(input.id==='ckManagerGoal'){commitmentDrafts.set(key,{value:input.value,revision,base});discardTarget.hidden=false;}else{const row=input.closest('tr');commitmentDrafts.set(key,{value:row.querySelector('[data-goal]').value,plan:row.querySelector('[data-plan]').value,revision,base});if(!row.querySelector('[data-discard-commit]')){const button=document.createElement('button');button.type='button';button.dataset.discardCommit=acc;button.textContent='Bỏ sửa';row.querySelector('.ck-actions').append(button);}}});
commitRoot.addEventListener('click',event=>{const button=event.target.closest('[data-discard-commit]');if(button){commitmentDrafts.delete(document.getElementById('ckMonth').value+':'+button.dataset.discardCommit);refreshCommitUI();}});
document.getElementById('ckActor').innerHTML=PERSONNEL.map(p=>`<option value="${ckEscape(p.acc)}">${ckEscape(p.name)} · ${ckEscape(p.acc)}</option>`).join('');document.getElementById('ckMonth').value=(document.getElementById('to').value||reportDay()).slice(0,7);
['ckMonth','ckRole','ckActor'].forEach(id=>document.getElementById(id).addEventListener('change',refreshCommitUI));document.getElementById('ckSign').onclick=()=>{let v=document.getElementById('ckManagerGoal').value;if(v.trim()===''||!Number.isInteger(+v)||+v<0)return alert('Nhập target nguyên không âm');let r=record();if(!confirm('Xác nhận ký target '+v+' HĐ cho tháng '+document.getElementById('ckMonth').value+'?'))return;if(!window.IBB5_SYNC)r.manager={value:+v,status:'signed',signedAt:new Date().toISOString()};persist('sign',{value:+v})};document.getElementById('ckExport').onclick=()=>{let a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify({version:2,commitments:commitDB},null,2)],{type:'application/json'}));a.href=u;a.download='cam_ket_thang_ibb5.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};document.getElementById('ckImport').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{let x=JSON.parse(await f.text());if(x.version!==2||!x.commitments)throw Error('File không đúng định dạng');if(confirm('Thay thế dữ liệu cam kết hiện tại?')){if(window.IBB5_SYNC){for(const [month,rooms] of Object.entries(x.commitments))for(const [room,value] of Object.entries(rooms))commitDB=await window.IBB5_SYNC.commit({action:'import',month,room,value});refreshCommitUI();perfRender();update();}else{commitDB=x.commitments;await persist('import');}}}catch(err){alert(err.message)}e.target.value=''};refreshCommitUI();update();


// ---- Original script 3  ----
function perfRender(){
 const $=id=>document.getElementById(id);if(!$('perfRows'))return;
 const month=($('to').value||reportDay()).slice(0,7),asof=$('to').value||reportDay(),start=month+'-01',last=IBB_CALC.monthEnd(month),elapsed=IBB_CALC.calendarDays(start,asof),remaining=IBB_CALC.calendarDays(IBB_CALC.next(asof),last),allDays=elapsed+remaining,calendarRemaining=Number(last.slice(-2))-Number(asof.slice(-2));
 const team=$('perfTeam').value,q=$('perfSearch').value.toLowerCase(),room=$('room').value;
 const ORDER=['DNG.Vypv','DNG.OanhLTH3','DNG.ChuongHM','DNG.NguyenTP10','DNG.TriNP','DNG.DatHX4','DNG.Hoantt','DNG.Nhannt137','DNG.Namnh170','DNG.HoaNTB6','DNG.ManLM3','DNG.Tienna2','DNG.HanNVN','DNG.BachND7','DNG.DoanLT4','DNG.LanMH2','DNG.DatBTH'];
 let list=PERSONNEL.filter(p=>(!team||p.team===team)&&(!q||(p.name+' '+p.acc).toLowerCase().includes(q))).sort((a,b)=>Number(a.team)-Number(b.team)||ORDER.findIndex(x=>x.toLowerCase()===a.acc.toLowerCase())-ORDER.findIndex(x=>x.toLowerCase()===b.acc.toLowerCase()));
 const all=operationalData().filter(x=>x.type==='Internet'&&(!room||x.room===room)),cm=getCommit(month,room||'__ALL__',true).staff,prevCut=IBB_CALC.prior(month,+asof.slice(-2)),pm=prevCut.slice(0,7),havePrev=IBB_CALC.validPrev(all,pm);
 document.querySelectorAll('#perfPrevOnlineTitle').forEach(title=>{(title.querySelector('.perf-column-title')||title).textContent='Online Tháng '+Number(pm.slice(5));title.title='Online từ '+pm+'-01 đến '+prevCut;});
 const trackingSuffix=' T'+Number(month.slice(5));
 for(const [id,label] of [['perfGoalTitle','Cam kết'],['perfSoldTitle','Bán mới'],['perfOnlineTitle','Online tháng']]){
  const title=$(id);if(title){(title.querySelector('.perf-column-title')||title).textContent=label+trackingSuffix;title.title='Tháng theo dõi '+month;}
 }
 $('perfSoldTitle').title='HĐ NET có ngày tạo trong tháng đến ngày theo dõi và Tình trạng “Bình thường” theo dữ liệu NET cập nhật mới nhất.';
 const soldRows=normalNetSales(all);
 const unique=IBB_CALC.unique,fmt=n=>n===null?'—':n.toLocaleString('vi-VN',{maximumFractionDigits:0}),num=n=>n===null?'—':n;
 const records=new Map(list.map(p=>{
  const a=all.filter(x=>String(x.staff||'').trim().toLowerCase()===p.acc.trim().toLowerCase()),sold=soldRows.filter(x=>String(x.staff||'').trim().toLowerCase()===p.acc.trim().toLowerCase()&&x.created>=start&&x.created<=asof).length,online=unique(a.filter(x=>x.date>=start&&x.date<=asof)),prev=havePrev?unique(a.filter(x=>x.date?.slice(0,7)===pm&&x.date<=prevCut)):0,pending=pendingNetContracts(a,IBB_CALC.notes(),asof).length,aged=agedFollowupContracts(a,IBB_CALC.notes(),asof).length,goal=Number.isInteger(cm[p.acc])?cm[p.acc]:null,missing=goal===null?null:Math.max(0,goal-online);
  const values=[p.acc,p.tenure.replace(/\s*tháng$/iu,''),goal,sold,online,havePrev?prev:null,havePrev?online-prev:null,goal>0?online/goal*100:null,goal>0&&elapsed?online/elapsed*allDays/goal*100:null,missing,missing!==null&&calendarRemaining?missing/calendarRemaining:null,pending,aged];
  const fields=Object.fromEntries(PERF_FIELDS.map((field,index)=>[field,{raw:values[index],display:index===6?periodGrowth(online,havePrev?prev:null):[7,8].includes(index)?values[index]===null?'—':formatPercent(values[index]):typeof values[index]==='number'?fmt(values[index]):values[index]??'—'}]));
  return [p.acc,{sold,online,prev,pending,aged,goal,fields}];
 }));
 const headers=[...document.querySelectorAll('#performance .perf-table thead th')];
 headers.forEach((header,index)=>{
  const field=PERF_FIELDS[index];let label=header.querySelector('.perf-column-title'),select=header.querySelector('select');
  if(!label){label=document.createElement('span');label.className='perf-column-title';label.textContent=header.textContent;header.replaceChildren(label);select=document.createElement('select');select.className='perf-column-filter';select.dataset.perfField=field;select.setAttribute('data-capture-ui','');header.append(select);}
  select.setAttribute('aria-label','Lọc '+label.textContent);select.innerHTML=performanceFilterOptions(field,[...records.values()].map(record=>record.fields)).map(([value,text])=>'<option value="'+esc(value)+'">'+esc(text)+'</option>').join('');
  // Keep active criteria when upstream filters/data change, even if they currently match no rows.
  const selected=perfColumnFilters[field]||'';if(selected&&![...select.options].some(option=>option.value===selected))select.add(new Option(selected.startsWith('eq:')?selected.slice(3):selected,selected));select.value=selected;
  header.setAttribute('aria-sort',perfColumnSort.field===field?(perfColumnSort.direction==='asc'?'ascending':'descending'):'none');
 });
 const beforeCount=list.length;list=list.filter(p=>matchesPerformanceFilters(records.get(p.acc).fields,perfColumnFilters));
 list=sortPerformancePeople(list,records,perfColumnSort);
 let filterStatus=$('perfFilterStatus');if(!filterStatus){filterStatus=document.createElement('div');filterStatus.id='perfFilterStatus';filterStatus.setAttribute('data-capture-ui','');filterStatus.innerHTML='<span role="status"></span><button type="button" id="perfClearFilters">Đặt lại cột</button>';$('perfTableCapture').before(filterStatus);$('perfClearFilters').onclick=()=>{for(const field of PERF_FIELDS)delete perfColumnFilters[field];perfColumnSort={};perfRender();};}
 const active=PERF_FIELDS.some(field=>perfColumnFilters[field])||!!perfColumnSort.field;filterStatus.hidden=!active;filterStatus.querySelector('span').textContent='Đang hiển thị '+list.length+' / '+beforeCount+' nhân sự · Tổng tính theo bộ lọc.'+(perfColumnSort.field?' Sắp xếp '+headers[PERF_FIELDS.indexOf(perfColumnSort.field)].querySelector('.perf-column-title').textContent+' '+(perfColumnSort.direction==='asc'?'tăng':'giảm')+' dần trong từng bầy.':'');
 const zero=()=>({sold:0,online:0,prev:0,pending:0,aged:0,goal:0,approved:0,missing:0});let overall=zero(),group=zero(),groupId='',out=[];
 const summary=(label,t,isGrand)=>{const eligible=t.approved>0&&t.goal>0;const pct=eligible?formatPercent(t.online/t.goal*100):'—',proj=eligible&&elapsed?formatPercent((t.online/elapsed*allDays)/t.goal*100):'—';const growth=periodGrowth(t.online,havePrev?t.prev:null);const missing=eligible?Math.max(0,t.goal-t.online):null,need=eligible&&calendarRemaining?fmt(missing/calendarRemaining):'—';return '<tr class="'+(isGrand?'perf-grand-total':'perf-team-total')+'"><td>'+label+'</td><td>—</td><td>'+(t.approved?t.goal:'—')+'</td><td>'+t.sold+'</td><td>'+t.online+'</td><td>'+(havePrev?t.prev:'—')+'</td><td>'+growth+'</td><td>'+pct+'</td><td>'+proj+'</td><td>'+num(missing)+'</td><td>'+need+'</td><td>'+t.pending+'</td><td>'+t.aged+'</td></tr>'};
 for(const p of list){if(groupId!==p.team){if(groupId)out.push(summary('TỔNG BẦY '+groupId,group,false));groupId=p.team;group=zero();}
  const {sold,online,prev,pending,aged,goal}=records.get(p.acc);
  for(const s of [overall,group]){s.sold+=sold;s.online+=online;s.prev+=prev;s.pending+=pending;s.aged+=aged;if(goal!==null){s.goal+=goal;s.approved++;}}
  const growth=periodGrowth(online,havePrev?prev:null),pct=goal>0?formatPercent(online/goal*100):'—',projected=goal>0&&elapsed?formatPercent((online/elapsed*allDays)/goal*100):'—';const missing=goal===null?null:Math.max(0,goal-online),need=missing!==null&&calendarRemaining?fmt(missing/calendarRemaining):'—';
  out.push('<tr><td class="perf-person-cell"><div class="person">'+esc(p.acc)+'</div></td><td>'+esc(p.tenure.replace(/\s*tháng$/iu,''))+'</td><td>'+num(goal)+'</td><td>'+sold+'</td><td><b>'+online+'</b></td><td>'+(havePrev?prev:'—')+'</td><td'+(havePrev&&online<prev?' class="perf-growth-negative" title="Cảnh báo: Online giảm so với cùng kỳ tháng trước"':'')+'>'+growth+'</td><td>'+pct+'</td><td>'+projected+'</td><td>'+num(missing)+'</td><td>'+need+'</td><td>'+pending+'</td><td>'+aged+'</td></tr>');
 }if(groupId)out.push(summary('TỔNG BẦY '+groupId,group,false));$('perfRows').innerHTML=out.join('')||'<tr><td colspan="13">Không có nhân sự phù hợp</td></tr>';$('perfFoot').innerHTML=summary('TỔNG PHÒNG ('+list.length+' NS)',overall,true);
 for(const row of [...$('perfRows').rows,...$('perfFoot').rows]){
  if(row.cells.length!==13)continue;
  const person=row.querySelector('.person'),teamNumber=row.classList.contains('perf-team-total')?row.cells[0].textContent.match(/(\d+)$/)?.[1]:null;
  const accs=person?[person.textContent]:list.filter(p=>!teamNumber||String(p.team)===teamNumber).map(p=>p.acc);
  row.dataset.perfAccs=JSON.stringify(accs);
  for(const [index,kind] of [[3,'sold'],[4,'online'],[5,'previous'],[11,'pending'],[12,'aged']]){
   const cell=row.cells[index];if(cell.textContent.trim()==='—')continue;
   cell.dataset.perfContracts=kind;cell.setAttribute('role','button');cell.tabIndex=0;cell.setAttribute('aria-haspopup','dialog');cell.setAttribute('aria-controls','performanceContractDialog');cell.title='Xem danh sách '+performanceTitles[kind];
  }
 }
 performanceDetails.refresh();
}
// Số liệu cho Bản tin sáng của Trợ lý: cùng công thức Tổng quan / Hiệu suất / HĐ hủy, toàn phòng, không phụ thuộc bộ lọc đang chọn.
window.IBB5_MORNING_BRIEF_INPUT=asOf=>{
 const month=asOf.slice(0,7),start=month+'-01',last=IBB_CALC.monthEnd(month),notes=IBB_CALC.notes(),norm=s=>String(s||'').trim().toLowerCase();
 const all=operationalData().filter(x=>x.type==='Internet'),onlineRows=all.filter(x=>x.id&&/^[A-Z0-9]+$/.test(x.id)&&typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&x.date>=start&&x.date<=asOf);
 const windowStart=new Date(Date.parse(asOf+'T12:00:00Z')-6*86400000).toISOString().slice(0,10);
 const followupRows=dashboardData().filter(row=>row.type==='Internet'&&(includeInOperationalReports(row)||hasProcessingRequest(notes[row.id])));
 const pend=pendingNetContracts(followupRows,notes,asOf),aged=agedFollowupContracts(followupRows,notes,asOf);
 const commit=getCommit(month,'__ALL__',true).staff,prevCut=IBB_CALC.prior(month,+asOf.slice(-2)),pm=prevCut.slice(0,7),havePrev=IBB_CALC.validPrev(all,pm),soldRows=normalNetSales(all);
 const allCancelRows=cancellationReportRows(dashboardData(),window.IBB5_CANCELLED_NET).filter(includeInDashboardReports);
 const cancelRows=allCancelRows.filter(r=>typeof r.created==='string'&&r.created>=start&&r.created<=last);
 // Chặng ngắn, lịch sử và kênh bán: số bán/Online từng ngày từ đầu 2 tháng trước, HĐ tạo 45 ngày gần nhất kèm kênh và kết quả.
 const ago=n=>new Date(Date.parse(asOf+'T12:00:00Z')-n*86400000).toISOString().slice(0,10),dealStart=ago(44),dailyStart=(()=>{const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-3,1)).toISOString().slice(0,10);})();
 const dealRows=allCancelRows.filter(r=>typeof r.created==='string'&&r.created>=dealStart&&r.created<=asOf);
 const dailyOf=(sold,onl)=>{const m={},seen=new Set();sold.forEach(x=>{if(x.created>=dailyStart&&x.created<=asOf)(m[x.created]||={sold:0,online:0}).sold++;});onl.forEach(x=>{if(!x.id||!(x.date>=dailyStart&&x.date<=asOf)||seen.has(x.id))return;seen.add(x.id);(m[x.date]||={sold:0,online:0}).online++;});return m;};
 const people=PERSONNEL.map(p=>{const mine=x=>norm(x.staff)===norm(p.acc),a=all.filter(mine);
  return {acc:p.acc,team:String(p.team),tenure:p.tenure,goal:Number.isInteger(commit[p.acc])?commit[p.acc]:null,
   sold:soldRows.filter(x=>mine(x)&&x.created>=start&&x.created<=asOf).length,online:IBB_CALC.unique(a.filter(x=>x.date>=start&&x.date<=asOf)),
   prev:havePrev?IBB_CALC.unique(a.filter(x=>x.date?.slice(0,7)===pm&&x.date<=prevCut)):null,pending:pend.filter(mine).length,aged:aged.filter(mine).length,
   pendingList:pend.filter(mine).map(x=>({id:x.id,created:x.created,expected:/^\d{4}-\d{2}-\d{2}$/.test(notes[x.id]?.expected||'')?notes[x.id].expected:'',timeSlot:notes[x.id]?.timeSlot||'',result:notes[x.id]?.result||''})),
   created:cancelRows.filter(mine).length,cancel:cancelRows.filter(r=>mine(r)&&isTerminatedNetContract(r)).length,
   days:dailyOf(soldRows.filter(mine),a),
   deals:dealRows.filter(mine).map(r=>{const cancelled=isTerminatedNetContract(r)||!!notes[r.id]?.cancellationApproved;return {created:r.created,channel:salesChannel(r,notes),cancelled,online:!cancelled&&/^\d{4}-\d{2}-\d{2}$/.test(r.date||''),onlineDate:!cancelled&&/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')?r.date:''};})};
 });
 return {asOf,month,historyFrom:dailyStart,target:getCommit(month,'__ALL__').manager,online:IBB_CALC.unique(onlineRows),online7:IBB_CALC.unique(all.filter(x=>x.date&&x.date>=windowStart&&x.date<=asOf)),
  elapsed:IBB_CALC.calendarDays(start,asOf),remaining:IBB_CALC.calendarDays(IBB_CALC.next(asOf),last),
  onlineDay:IBB_CALC.unique(onlineRows.filter(x=>x.date===asOf)),soldDay:dailySoldContracts(all,notes,PERSONNEL).filter(x=>x.created===asOf).length,
  pending:pend.length,aged:aged.length,expectedCancel:pend.filter(x=>notes[x.id]?.result==='Dự Kiến Hủy').map(x=>({id:x.id,staff:x.staff})),
  overdueAppointments:pend.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(notes[x.id]?.expected||'')&&notes[x.id].expected<=asOf).length,people};
};
function openPerformanceContracts(cell){
 const asOf=$('to').value||reportDay(),month=asOf.slice(0,7),previousCut=IBB_CALC.prior(month,+asOf.slice(-2)),row=cell.closest('tr');
 performanceSelection={kind:cell.dataset.perfContracts,accs:JSON.parse(row.dataset.perfAccs),label:row.cells[0].textContent.trim(),asOf,start:month+'-01',previousCut,previousMonth:previousCut.slice(0,7),room:$('room').value};
 performanceDetails.open();
}
document.getElementById('performance').addEventListener('click',event=>{const cell=event.target.closest('[data-perf-contracts]');if(cell)openPerformanceContracts(cell);});
document.getElementById('performance').addEventListener('change',event=>{const select=event.target.closest('.perf-column-filter');if(!select)return;if(select.value.startsWith('sort:'))perfColumnSort=select.value==='sort:none'?{}:{field:select.dataset.perfField,direction:select.value.slice(5)};else perfColumnFilters[select.dataset.perfField]=select.value;perfRender();});
document.getElementById('performance').addEventListener('keydown',event=>{const cell=event.target.closest('[data-perf-contracts]');if(cell&&['Enter',' '].includes(event.key)){event.preventDefault();openPerformanceContracts(cell);}});
['to','from','room','perfTeam'].forEach(id=>document.getElementById(id)?.addEventListener('change',perfRender));document.getElementById('perfSearch')?.addEventListener('input',perfRender);
document.getElementById('perfExport')?.addEventListener('click',()=>{const rows=[...document.querySelectorAll('#performance .perf-table tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(td=>'"'+(td.querySelector('.perf-column-title')?.textContent||td.innerText).replace(/"/g,'""').replace(/\n/g,' ')+'"').join(','));const u=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='hieu_suat_nhan_su.csv';a.click();URL.revokeObjectURL(u)});
try{perfRender()}catch(e){console.error('perfRender',e)}


// ---- Original script 4  ----
document.querySelectorAll('.sidebar .nav a').forEach(a=>a.addEventListener('click',()=>{document.querySelectorAll('.sidebar .nav a').forEach(x=>x.classList.remove('active'));a.classList.add('active')}));

// ---- Original script 5 id="single-page-navigation-script" ----
(function(){
// Nhóm Nhân Sự Số (VP Digital Worker, Kênh khai thác): toàn bộ nhân sự xem; thao tác theo js/digitalWorkerAccess.js
// Người chỉ xem: "Doanh nghiệp mới" nằm ở mục "DN mới được giao" trong nhóm Bán hàng (chỉ KH của mình).
{const me=window.IBB5_CURRENT_PROFILE,full=canUseDigitalWorker(me),own=!full&&canUseAssignedBusiness(me);
if(!canViewDigitalWorker(me)){document.querySelector('[data-nav-group="care"]')?.remove();document.getElementById('digitalWorker')?.remove();document.getElementById('channels')?.remove();}
if(own)document.querySelector('[data-nav-group="care"] a[href="#channels/business"]')?.remove();
if(own)document.querySelector('[data-nav-group="sales"] .nav-folder-links')?.insertAdjacentHTML('beforeend','<a href="#channels/business">DN mới được giao</a>');}
const links=[...document.querySelectorAll('.sidebar .nav a[href^="#"]')];
const sections=[...document.querySelectorAll('.content > section.panel[id]')];
const title=document.querySelector('header.top h1');
const names={prospects:'Khách hàng tiềm năng riêng',digitalWorker:'VP Digital Worker',overview:'Tổng quan kinh doanh',performance:'Hiệu suất nhân sự',lcb:'LCB',commitments:'Cam kết tháng',details:'Chi tiết hợp đồng',dispatch:'Điều phối Online',tasks:'Việc hôm nay',pendingContracts:'Hợp đồng tồn',cancelled:'Hợp đồng hủy',channels:'Kênh khai thác',materials:'Vật Phẩm',scriptLibrary:'Kho kịch bản IBB5',mail:'Mẫu email',contacts:'Danh bạ hỗ trợ',scripts:'Kịch bản gợi ý',channelDocuments:'Tài liệu kênh bán',regulations:'Quy trình quy định',pricing:'Tạo báo giá',lookup:'Tra cứu giá FPT',datahub:'Trung tâm dữ liệu',dailyReports:'Báo cáo ngày',weeklyReports:'Báo cáo tuần',marketReports:'Triển khai thị trường',account:'Tài khoản'};
function activate(id){if(id==='dailyCommitments'){id='dailyReports';history.replaceState(null,'','#dailyReports');}let page=id.split('/')[0];if(page==='channels'&&!links.some(a=>a.hash==='#'+id)){id=(links.find(a=>a.hash.startsWith('#channels/')&&a.hash==='#channels/radar')||links.find(a=>a.hash.startsWith('#channels/')))?.hash.slice(1)||'overview';page=id.split('/')[0];history.replaceState(null,'','#'+id);}if(page!=='channels')page=id;if(!sections.some(s=>s.id===page))id=page='overview';sections.forEach(s=>s.classList.toggle('page-active',s.id===page));links.forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+id));sidebarGroups.sync(id);if(title)title.textContent=names[page]||'Tổng quan kinh doanh';window.scrollTo(0,0);window.dispatchEvent(new CustomEvent('ibb5:page',{detail:id}));}
links.forEach(a=>a.addEventListener('click',function(e){e.preventDefault();const id=this.getAttribute('href').slice(1);if(location.hash!=='#'+id)history.pushState(null,'','#'+id);activate(id)}));
window.addEventListener('popstate',()=>activate(location.hash.slice(1)));
window.addEventListener('hashchange',()=>activate(location.hash.slice(1)));
activate(location.hash.slice(1)||'overview');
})();

// ---- Original script 6 id="net-latest-source" ----
const NET_LATEST=mockNET_LATEST;if(!window.IBB5_IMPORTED_DATA && typeof DATA!=="undefined")DATA.forEach(x=>{if(x.type==="Internet"&&NET_LATEST[x.id]){const v=NET_LATEST[x.id];x.customer=v.customer||"";if(v.staff)x.staff=v.staff;if(v.created)x.created=v.created;}});

// ---- Original script 7  ----

(function(){
 const staff=STAFF_ROSTER;
 const norm=v=>String(v||'').trim().toLowerCase();
 const me=window.IBB5_CURRENT_PROFILE||{role:'staff',acc:'',full_name:'',email:''};
 function current(){const person=staff.find(s=>norm(s.acc)===norm(me.acc));return {role:me.role,acc:person?.acc||me.acc||'',team:person?.team||0};}
 window.IBB5_ROLE={current,canView:(x)=>{const p=current();if(p.role==='manager')return true;if(!p.acc)return false;if(p.role==='staff')return norm(x.staff)===norm(p.acc);return staff.some(s=>s.team===p.team&&norm(s.acc)===norm(x.staff));}};
 const p=current(),scope=me.role==='manager'?'Toàn phòng':me.role==='lead'?'Bầy '+p.team+' · '+p.acc:'Chỉ '+p.acc;
 const summaryEl=document.getElementById('ibbRoleSummary');if(summaryEl)summaryEl.textContent=(me.role==='manager'?'Trưởng phòng':me.role==='lead'?'Trưởng Bầy':'Nhân viên')+' — '+scope;
 const scopeEl=document.getElementById('ibbRoleScope');if(scopeEl)scopeEl.textContent=me.role==='manager'?'Xem và xuất toàn bộ hồ sơ NET.':me.role==='lead'?'Chỉ xem và xuất hồ sơ của nhân viên thuộc Bầy '+p.team+'. KPI và lịch hẹn toàn phòng vẫn hiển thị đầy đủ.':'Chỉ xem và xuất hồ sơ do tài khoản '+p.acc+' bán.';
 const hint=document.getElementById('ibbPendingScope');if(hint)hint.textContent='Phạm vi hồ sơ hợp đồng: '+scope+'. Tìm kiếm, bộ lọc và xuất CSV tuân theo phạm vi này.';
})();


// ---- Original script 8 id="pending-module-js" ----
(function(){
const el=id=>document.getElementById(id),key='ibb5_pending_followup_v1';let notes=window.IBB5_PENDING_NOTES||{};if(!window.IBB5_PENDING_NOTES)try{notes=JSON.parse(localStorage.getItem(key)||'{}')}catch(e){};
const teamMap=Object.fromEntries(STAFF_ROSTER.map(person=>[person.acc,String(person.team)]));
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pendingUpdatedDate=note=>[note?.updated,note?.cancellationApprovedAt].filter(value=>value&&Number.isFinite(Date.parse(value))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||'';
const pendingUpdatedText=(note,compact=false)=>{
 const value=pendingUpdatedDate(note);if(!value)return 'Chưa ghi nhận';
 const formatter=new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}),date=new Date(value);
 if(!compact)return formatter.format(date);
 const parts=Object.fromEntries(formatter.formatToParts(date).map(part=>[part.type,part.value]));return parts.hour+':'+parts.minute+':'+parts.second+' '+parts.day+'/'+parts.month;
};
const pendingUpdateIsStale=value=>Number.isFinite(Date.parse(value))&&Date.now()-Date.parse(value)>3*86400000;
const pendingUpdatedHtml=note=>{const value=pendingUpdatedDate(note);return value?'<time class="p-updated'+(pendingUpdateIsStale(value)?' p-updated-stale':'')+'" datetime="'+escapeHTML(value)+'" title="Lưu gần nhất · Giờ Việt Nam'+(pendingUpdateIsStale(value)?' · Quá 3 ngày chưa cập nhật':'')+'">'+escapeHTML(pendingUpdatedText(note,true))+'</time>':'<small class="p-updated">Chưa ghi nhận</small>';};
const processingRequestedTime=note=>{const value=note?.processingRequestedAt;return value&&Number.isFinite(Date.parse(value))?'<time class="p-processing-time" datetime="'+escapeHTML(value)+'" title="Thời gian TP yêu cầu xử lý tiếp · Giờ Việt Nam">'+escapeHTML(pendingUpdatedText({updated:value},true))+'</time>':'';};
function refreshPendingTimestampWarnings(){el('pendingContracts').querySelectorAll('time.p-updated').forEach(time=>{const stale=pendingUpdateIsStale(time.dateTime);time.classList.toggle('p-updated-stale',stale);time.title='Lưu gần nhất · Giờ Việt Nam'+(stale?' · Quá 3 ngày chưa cập nhật':'');});}
setInterval(refreshPendingTimestampWarnings,60000);window.addEventListener('focus',refreshPendingTimestampWarnings);document.addEventListener('visibilitychange',refreshPendingTimestampWarnings);
const isCancelled=id=>notes[id]?.cancellationApproved===true;
const isManager=()=>window.IBB5_CURRENT_PROFILE?.role==='manager';
const buildDistinct=()=>[...new Map(dashboardData().filter(x=>x.type==='Internet'&&x.id&&(includeInOperationalReports(x)||hasProcessingRequest(notes[x.id]))).map(x=>[x.id,x])).values()];let distinct=buildDistinct();
const hiddenContracts=(mode='')=>[...new Map([...(mode==='hidden'?[]:dashboardData().filter(x=>x.type==='Internet'&&x.id&&isCancelled(x.id))),...(mode==='hidden-cancelled'?[]:distinct.filter(isAutoHidden))].map(x=>[x.id,x])).values()];
const isHiddenMode=mode=>mode==='hidden'||mode==='hidden-cancelled';
const pendingDrafts=new Map(),draftFields={expected:'.p-date',timeSlot:'.p-time-slot',action:'.p-note',result:'.p-result',source:'.p-source',cancelReason:'.p-cancel-reason'};

function isFilled(id){return pendingFollowupFilled(notes[id]);}
function isAutoHidden(row){const asof=el('pendAsOf').value;return !isCancelled(row.id)&&!hasProcessingRequest(notes[row.id])&&validDay(row.created)&&row.created<=asof&&validDay(row.date)&&row.date<=asof&&isFilled(row.id)&&!requiresCancellationReason(notes[row.id]?.result);}
function unresolved(){const asof=el('pendAsOf').value;return pendingNetContracts(distinct,notes,asof)}
function pending(){return pendingFollowupContracts(distinct,notes,el('pendAsOf').value);}
function status(x){const d=(notes[x.id]||{}).expected,asof=el('pendAsOf').value;if(!d)return 'missing';return d===asof?'due':d<asof?'overdue':'waiting'}
const RESULTS=['Chưa Online','Đã Online','Dự Kiến Hủy','Hủy'];
const REASONS=['chưa thống nhất với người nhà','Nhà KH đang xây dựng chưa xong','Kh muốn hẹn ngày đó','Đang còn cước đối thủ','Kh chưa chuyển vào ở','Không có lịch tích hẹn sớm hơn','Not hạ tầng','Chờ đầu tư hạ tầng','KH chưa đồng ý PHM','KH chưa đồng ý cước','Hủy lên lại','Chốt Hủy','Khác'];
const TIME_SLOTS=['8h - 10h','10h - 12h','13h30 - 15h30','15h30 - 17h30'];
const SOURCES=['FaceBook ADS','FaceBook Free','Web','Thị Trường','Tờ Dán','KH Cũ','Đại Lý','Telesale','Top ZaLo','SMS','Khác'];
const fields=['id','staff','customer','created','result','cancelReason','expected','timeSlot','action','source'];
const fieldLabels=['Mã HĐ','Nhân viên bán','Tên Khách Hàng','Ngày Tạo HĐ','Kết Quả','Lý do hủy/dự kiến hủy','Ngày Online dự kiến','Mốc Hẹn Online','Nguyên Nhân Hẹn Online','Nguồn thông tin'];
let columnSortField='',columnSortDirection='';
const header=el('pendRows').closest('table').querySelector('thead');
header.innerHTML='<tr>'+fieldLabels.map((v,i)=>'<th><div class="ph-label">'+escapeHTML(v)+'</div>'+'<select class="ph-filter" data-field="'+fields[i]+'" aria-label="Lọc '+escapeHTML(v)+'"><option value="">Tất cả</option></select></th>').join('')+'<th><div class="ph-label">Cập nhật</div></th><th><div class="ph-label">TP xử lý</div></th></tr>';
const expectedFilter=installExpectedDateFilter(header.querySelector('[data-field="expected"]'),()=>render());
const filterControls=document.createElement('div');filterControls.className='pending-header-filters';
const statusFilter=el('pendStatus');statusFilter.replaceWith(filterControls);
statusFilter.querySelector('option[value="hidden"]').textContent='HĐ OL đã ẩn';statusFilter.add(new Option('HĐ hủy đã ẩn','hidden-cancelled'));
statusFilter.add(new Option('Y/C xử lý tiếp','continue-processing'),statusFilter.querySelector('option[value="hidden"]'));
const statusLabel=document.createElement('label');statusLabel.className='pending-status-label';statusLabel.textContent='Tình trạng HĐ';statusLabel.append(statusFilter);filterControls.append(statusLabel);
filterControls.insertAdjacentHTML('beforeend','<label class="pending-created-month-label">Tháng tạo HĐ<select id="pendCreatedMonth" aria-label="Lọc tháng tạo HĐ"><option value="">Tất cả tháng</option></select></label>');
filterControls.insertAdjacentHTML('beforeend','<label>Bầy<select id="pendTeam" aria-label="Lọc HĐ theo Bầy"><option value="">Tất cả Bầy</option><option value="1">Bầy 1</option><option value="2">Bầy 2</option><option value="3">Bầy 3</option></select></label>');
const opts=(arr,selected)=>'<option value="">Chọn...</option>'+[...new Set([...arr,...(selected?[selected]:[])])].map(v=>'<option value="'+escapeHTML(v)+'"'+(selected===v?' selected':'')+'>'+escapeHTML(v)+'</option>').join('');
const customer=x=>x.customer||x.customerName||x.customer_name||x.tenKhachHang||x.ten_khach_hang||'';
function cellValue(x,f){const n=notes[x.id]||{};return f==='customer'?customer(x):f==='expected'?n.expected||'':f==='timeSlot'?n.timeSlot||'':f==='status'?status(x)==='due'?'Đến hạn':status(x)==='overdue'?'Quá hạn':status(x)==='missing'?'Thiếu ngày dự kiến':'Chờ đến hạn':f==='action'?n.action||'':f==='result'?n.result||'Chưa Online':f==='source'?n.source||'':f==='cancelReason'?n.cancelReason||'':x[f]||''}
function filtered(){const mode=el('pendStatus').value,hidden=isHiddenMode(mode),q=el('pendQuery').value.trim().toLocaleLowerCase('vi'),asof=el('pendAsOf').value;let a=(hidden?hiddenContracts(mode):q||mode==='continue-processing'?distinct.slice():[...new Map([...pending(),...distinct.filter(row=>pendingDrafts.has(row.id))].map(row=>[row.id,row])).values()]).filter(x=>(hidden||!isCancelled(x.id))&&(window.IBB5_ROLE?.canView(x)??true));
a=a.filter(x=>{
 if(isHiddenMode(mode))return true;
 if(mode==='all')return true;
 if(mode==='unupdated')return !!x.created&&x.created<=asof&&!String(notes[x.id]?.result||'').trim();
 if(mode==='awaiting-cancellation')return !!x.created&&x.created<=asof&&requiresCancellationReason(notes[x.id]?.result);
 if(mode==='continue-processing')return !!x.created&&x.created<=asof&&hasProcessingRequest(notes[x.id]);
 // Specific pending views exclude contracts already Online, including incomplete follow-ups found by search.
 if(!x.created||x.created>asof||(x.date&&x.date<=asof))return false;
 if(mode==='notonline')return !String(x.date||'').trim();
 if(mode==='due')return !!asof&&notes[x.id]?.expected===asof;
 if(mode==='overdue-active')return !!notes[x.id]?.expected&&notes[x.id].expected<asof&&!isCancellationResult(notes[x.id]?.result);
 if(mode==='missing')return status(x)==='missing';
 if(mode==='old')return x.created.slice(0,7)<asof.slice(0,7);
 if(mode==='aged')return (Date.parse(asof+'T12:00:00Z')-Date.parse(x.created+'T12:00:00Z'))/86400000>7;
 return false;
});
a=a.filter(x=>!q||[x.id,customer(x),x.staff,x.created,x.date,x.package,teamMap[x.staff],notes[x.id]?.expected,notes[x.id]?.timeSlot,notes[x.id]?.reason,notes[x.id]?.cancelReason,notes[x.id]?.result,notes[x.id]?.source,...fields.map(f=>cellValue(x,f))].some(v=>String(v??'').toLocaleLowerCase('vi').includes(q)));
const createdMonth=el('pendCreatedMonth').value;if(createdMonth)a=a.filter(x=>String(x.created||'').slice(0,7)===createdMonth);
a=filterStaffTeam(a,el('pendTeam').value);
header.querySelectorAll('.ph-filter').forEach(sel=>{if(sel.dataset.field==='expected'&&expectedFilter.active)a=a.filter(x=>pendingDrafts.has(x.id)||expectedFilter.matches(String(cellValue(x,'expected'))));else if(sel.value && !sel.value.startsWith('__SORT_'))a=a.filter(x=>pendingDrafts.has(x.id)||String(cellValue(x,sel.dataset.field))===sel.value)});
a.sort((x,y)=>(notes[x.id]?.expected||'9999-12-31').localeCompare(notes[y.id]?.expected||'9999-12-31'));if(columnSortField){const dir=columnSortDirection==='az'?1:-1;a.sort((x,y)=>String(cellValue(x,columnSortField)).localeCompare(String(cellValue(y,columnSortField)),'vi',{numeric:true,sensitivity:'base'})*dir)}return a}
function populateFilters(){const mode=el('pendStatus').value,hidden=isHiddenMode(mode),all=(hidden?hiddenContracts(mode):el('pendQuery').value.trim()||mode==='continue-processing'?distinct:pending()).filter(x=>(hidden||!isCancelled(x.id))&&(window.IBB5_ROLE?.canView(x)??true));
const monthSelect=el('pendCreatedMonth'),selectedMonth=monthSelect.value,months=[...new Set([...all.map(x=>String(x.created||'').slice(0,7)),selectedMonth].filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))].sort().reverse();
monthSelect.innerHTML='<option value="">Tất cả tháng</option>'+months.map(m=>'<option value="'+m+'">'+m.slice(5)+'/'+m.slice(0,4)+'</option>').join('');monthSelect.value=selectedMonth;
header.querySelectorAll('.ph-filter').forEach(sel=>{const previous=sel.value;const vals=[...new Set([...(sel.dataset.field==='action'?REASONS:[]),...all.map(x=>cellValue(x,sel.dataset.field)).filter(Boolean),...(previous&&!previous.startsWith('__')?[previous]:[])])].sort((a,b)=>String(a).localeCompare(String(b),'vi'));sel.innerHTML='<option value="">Tất cả</option><option value="__SORT_AZ__">↑ Từ A-Z</option><option value="__SORT_ZA__">↓ Từ Z-A</option>'+vals.map(v=>'<option value="'+escapeHTML(v)+'">'+escapeHTML(v)+'</option>').join('');if(sel.dataset.field==='expected')expectedFilter.decorate(all.map(x=>cellValue(x,'expected')),previous);sel.value=previous;});}
function cancellationApproval(id,result,showTime=true){
 if(isCancelled(id))return '<span class="p-manager-only">Đã duyệt hủy</span>';
 const continuing=hasProcessingRequest(notes[id]),badge='<span class="p-continue-status" title="Hợp đồng tiếp tục được theo dõi đến khi Trưởng phòng duyệt hủy">Y/C xử lý tiếp</span>'+processingRequestedTime(notes[id]);
 if(!requiresCancellationReason(result)&&!continuing)return '';
 if(!isManager())return continuing?badge:'<span class="p-manager-only">Chỉ Trưởng phòng</span>';
 const disabled=pendingDrafts.has(id)||(!continuing&&!notes[id]?.cancelReason?.trim());
 return '<select class="p-manager-decision" aria-label="TP xử lý '+escapeHTML(id)+'" '+(disabled?'disabled title="Lưu kết quả và lý do hủy trước khi TP xử lý"':'')+'><option value="">Chọn xử lý</option><option value="cancel">Duyệt hủy</option><option value="continue" '+(continuing?'selected':'')+'>Y/C xử lý tiếp</option></select>'+(continuing&&showTime?processingRequestedTime(notes[id]):'');
}
function updateSaveButton(row){const button=row.querySelector('.p-save');if(isCancelled(row.dataset.id)){button.textContent='Đã ẩn';button.disabled=true;return;}const saved=!!notes[row.dataset.id]?.updated&&!pendingDrafts.has(row.dataset.id);button.textContent=saved?'Đã lưu':'Lưu';button.classList.toggle('is-saved',saved);button.disabled=saved;}
function updateCancellationRow(row){const result=row.querySelector('.p-result').value,cancelled=requiresCancellationReason(result),reason=row.querySelector('.p-cancel-reason');for(const selector of ['.p-date','.p-time-slot']){const input=row.querySelector(selector);input.required=!skipsOnlineAppointment(result);input.hidden=!input.required;let placeholder=input.parentElement.querySelector('.p-appointment-na');if(!placeholder){placeholder=document.createElement('span');placeholder.className='p-appointment-na';placeholder.textContent='—';input.after(placeholder);}placeholder.hidden=input.required;if(!input.required){input.classList.remove('pending-required-error');input.removeAttribute('aria-invalid');}}reason.closest('label').hidden=!cancelled;reason.required=cancelled;row.querySelector('.p-cancel-cell').innerHTML=cancellationApproval(row.dataset.id,row.querySelector('.p-result').value);if(isCancelled(row.dataset.id)){row.querySelectorAll('input,select,textarea').forEach(input=>input.disabled=true);row.querySelector('.p-mobile-edit').textContent='Xem';}}
function pendingNetCancellationHtml(contract){
 if(!isTerminatedNetContract(contract))return '';
 const [day,clock]=String(contract.netCancelledAt||'').split('T');
 const label='Đã hủy · '+(validDay(day)?day.split('-').reverse().join('/'):'Chưa có ngày hủy trong NET');
 return '<div class="p-net-cancelled" title="Đã chấm dứt hợp đồng theo nguồn NET'+(validDay(day)&&clock?' · '+escapeHTML(clock):'')+'">'+escapeHTML(label)+'</div>';
}
function render(){const restoreFocus=rememberFocus(el('pendRows'));const all=pending(),realPending=unresolved(),asof=el('pendAsOf').value;el('pendTotal').textContent=realPending.length;const selectedDay=el('pendDailyDate').value;el('pendDue').textContent=selectedDay?scheduledOnlineContracts(distinct,notes,asof,selectedDay,{netUpdatedAt:latestNetUpdate(window.IBB5_IMPORT_META)}).length:'—';el('pendDailyDescription').textContent=selectedDay?'HĐ còn theo dõi, không gồm HĐ quá hẹn đã xác nhận · '+selectedDay.split('-').reverse().join('/'):'Vui lòng chọn ngày để thống kê';el('pendMissing').textContent=realPending.filter(x=>status(x)==='missing').length;el('pendOld').textContent=realPending.filter(x=>x.created.slice(0,7)<asof.slice(0,7)).length;
// Month offsets use the tracking month, including year rollover.
const baseMonth=new Date(Number(asof.slice(0,4)),Number(asof.slice(5,7))-1,1);
// Age of pending contracts is based on creation month, not expected online date.
[1,2,3].forEach(offset=>{const d=new Date(baseMonth.getFullYear(),baseMonth.getMonth()-offset,1),monthKey=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');el('pendOld'+offset).textContent=realPending.filter(x=>String(x.created||'').slice(0,7)===monthKey).length;el('pendOldMonth'+offset).textContent=String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();});
const futureCounts=[1,2,3].map(offset=>{const d=new Date(baseMonth.getFullYear(),baseMonth.getMonth()+offset,1);const monthKey=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');const count=realPending.filter(x=>String((notes[x.id]||{}).expected||'').slice(0,7)===monthKey).length;el('pendForward'+offset).textContent=count;el('pendForwardMonth'+offset).textContent=String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();return count});
el('pendForwardTotal').textContent=futureCounts.reduce((a,b)=>a+b,0);
populateFilters();const a=filtered();const scopedAll=all.filter(x=>window.IBB5_ROLE?.canView(x)??true);const scopedDistinct=distinct.filter(x=>!isCancelled(x.id)&&(window.IBB5_ROLE?.canView(x)??true));el('pendCount').textContent=isHiddenMode(el('pendStatus').value)?((el('pendStatus').value==='hidden'?'HĐ OL đã ẩn: ':'HĐ hủy đã ẩn: ')+a.length+' / '+hiddenContracts(el('pendStatus').value).filter(x=>window.IBB5_ROLE?.canView(x)??true).length+(el('pendStatus').value==='hidden'?' HĐ đã Online theo nguồn, cập nhật đầy đủ':' HĐ đã được TP duyệt hủy')):el('pendQuery').value.trim()?('Kết quả tra cứu: '+a.length+' / '+scopedDistinct.length+' hợp đồng trong dữ liệu NET (bao gồm HĐ đã Online và hoàn tất cập nhật)'):('Đang tìm thấy '+a.length+' / '+scopedAll.length+' hợp đồng cần theo dõi (gồm HĐ đã Online thiếu cập nhật)');el('pendRows').innerHTML=a.length?a.map(x=>{const n=notes[x.id]||{},st=status(x),lab=cellValue(x,'status');return '<tr data-id="'+escapeHTML(x.id)+'"><td><b>'+escapeHTML(x.id)+'</b>'+pendingNetCancellationHtml(x)+(x.date&&x.date<=asof?'<div class="p-online-warning">Đã Online '+escapeHTML(x.date)+(isFilled(x.id)?' · Đã cập nhật đầy đủ':' · Thiếu cập nhật')+'</div>':'')+'<button type="button" class="p-mobile-edit">Cập nhật</button></td><td>'+escapeHTML(x.staff||'—')+'</td><td>'+escapeHTML(customer(x)||'—')+'</td><td>'+escapeHTML(x.created)+'</td><td><select class="p-result">'+opts(RESULTS,n.result||'')+'</select></td><td class="p-cancel-reason-cell"><label class="p-cancel-reason-wrap" '+(requiresCancellationReason(n.result)?'':'hidden')+'><textarea class="p-cancel-reason" aria-label="Lý do hủy/dự kiến hủy '+escapeHTML(x.id)+'" maxlength="1000" rows="2" '+(requiresCancellationReason(n.result)?'required':'')+' placeholder="Nhập lý do hủy...">'+escapeHTML(n.cancelReason||'')+'</textarea></label></td><td><input class="p-date" type="date" value="'+escapeHTML(n.expected||'')+'"></td><td><select class="p-time-slot" aria-label="Mốc Hẹn Online">'+opts(TIME_SLOTS,n.timeSlot||'')+'</select></td><td><select class="p-note" aria-label="Nguyên nhân hẹn Online">'+opts(REASONS,n.action||'')+'</select></td><td><select class="p-source">'+opts(SOURCES,n.source||'')+'</select></td><td class="p-update-cell"><button class="p-save">Lưu</button>'+pendingUpdatedHtml(n)+'</td><td class="p-cancel-cell">'+cancellationApproval(x.id,n.result)+'</td></tr>'}).join(''):'<tr><td colspan="12" style="text-align:center;padding:28px">Không có hợp đồng phù hợp</td></tr>';for(const [id,draft] of pendingDrafts){const row=[...el('pendRows').rows].find(row=>row.dataset.id===id);if(!row)continue;if(isCancelled(id)){pendingDrafts.delete(id);continue;}for(const [field,selector] of Object.entries(draftFields)){const input=row.querySelector(selector),value=draft.values[field]??'';if(input.tagName==='SELECT'&&value&&![...input.options].some(option=>option.value===value))input.add(new Option(value,value));input.value=value;}const button=document.createElement('button');button.type='button';button.className='p-discard';button.textContent='Bỏ sửa';row.querySelector('.p-save').parentElement.append(button);}el('pendRows').querySelectorAll('tr[data-id]').forEach(row=>{updateCancellationRow(row);updateSaveButton(row);});restoreFocus();metricDetails.refresh();for(const [id,group] of Object.entries(metricGroups))el(id).setAttribute('aria-label','Xem danh sách: '+group.title());}
async function approvePendingCancellation(id,button,expectedRevision){
 if(!isManager()||!window.IBB5_SYNC){alert('Chỉ Trưởng phòng được duyệt hủy trên hệ thống dùng chung.');return;}
 const revision=expectedRevision??window.IBB5_SHARED_STATE?.revisions['pending:'+id]??0;
 button.disabled=true;
 try{await window.IBB5_SYNC.cancelPending(id,revision);pendingDrafts.delete(id);notes=window.IBB5_PENDING_NOTES;render();mobileEditor.close();mobileStatus.textContent='Đã duyệt hủy '+id+'. Hợp đồng đã được ẩn khỏi danh sách theo dõi.';mobileStatus.hidden=false;}
 catch(err){alert('Chưa duyệt hủy được: '+err.message);button.disabled=false;}
}
async function requestPendingContinuation(id,button,expectedRevision){
 if(!isManager()||!window.IBB5_SYNC?.continuePending){alert('Chỉ Trưởng phòng được yêu cầu xử lý tiếp trên hệ thống dùng chung.');return;}
 if(pendingDrafts.has(id)){alert('Lưu hoặc bỏ nội dung đang sửa trước khi yêu cầu xử lý tiếp.');return;}
 if(!confirm('Yêu cầu nhân viên tiếp tục xử lý HĐ '+id+'? HĐ sẽ được đưa về trạng thái theo dõi theo dữ liệu Online thực tế; lý do xin hủy được giữ lại.'))return;
 const revision=expectedRevision??window.IBB5_SHARED_STATE?.revisions['pending:'+id]??0;button.disabled=true;
 try{await window.IBB5_SYNC.continuePending(id,revision);pendingDrafts.delete(id);notes=window.IBB5_PENDING_NOTES;render();if(mobileEditor.open)mobileEditor.close();mobileStatus.textContent='Đã Y/C xử lý tiếp '+id+'. Nhân viên cần cập nhật lại lịch hẹn và tình trạng hợp đồng.';mobileStatus.hidden=false;}
 catch(err){alert('Chưa yêu cầu xử lý tiếp được: '+err.message);button.disabled=false;}
}
async function savePendingEntry(id,values,expectedRevision=pendingDrafts.get(id)?.revision){
 if(isCancelled(id)){alert('HĐ đã được TP duyệt hủy; chỉ được xem lại.');return false;}
 if(!window.IBB5_ROLE?.canView(distinct.find(x=>x.id===id)||{})){alert('Không có quyền cập nhật hợp đồng này');return false;}
 try{if(window.IBB5_SYNC){await window.IBB5_SYNC.pending(id,values,expectedRevision);notes=window.IBB5_PENDING_NOTES;}else{const entry={...notes[id],...values,updated:new Date().toISOString()},updatedNotes={...notes,[id]:entry};localStorage.setItem(key,JSON.stringify(updatedNotes));notes[id]=entry;}pendingDrafts.delete(id);render();return true;}catch(err){alert('Chưa lưu được cập nhật: '+err.message);return false;}
}
const mobileEditor=document.createElement('dialog');mobileEditor.id='pendingMobileEditor';mobileEditor.setAttribute('aria-label','Cập nhật hợp đồng tồn');el('pendingContracts').append(mobileEditor);
const mobileStatus=document.createElement('p');mobileStatus.id='pendingMobileStatus';mobileStatus.setAttribute('role','status');mobileStatus.hidden=true;el('pendRows').closest('.pending-scroll').before(mobileStatus);
function openPendingEditor(id){
 const contract=[...distinct,...hiddenContracts()].find(x=>x.id===id);if(!contract||!window.IBB5_ROLE?.canView(contract)){alert('Không có quyền cập nhật hợp đồng này');return;}
 const n=notes[id]||{},editorRevision=window.IBB5_SHARED_STATE?.revisions['pending:'+id]??0;
 mobileEditor.innerHTML='<div class="pm-head"><div><h3>'+(isCancelled(id)?'Xem HĐ đã ẩn ':'Cập nhật ')+escapeHTML(id)+'</h3><p>'+escapeHTML(contract.staff||'—')+'</p></div><button type="button" class="pm-close" aria-label="Đóng cập nhật hợp đồng">✕</button></div>'+
 pendingNetCancellationHtml(contract)+'<dl class="pm-info"><dt>Khách hàng</dt><dd>'+escapeHTML(customer(contract)||'—')+'</dd><dt>Ngày tạo HĐ</dt><dd>'+escapeHTML(contract.created||'—')+'</dd><dt>Online thực tế</dt><dd>'+escapeHTML(contract.date||'Chưa Online')+'</dd><dt>Lưu gần nhất (giờ VN)</dt><dd>'+pendingUpdatedHtml(n)+'</dd></dl>'+
 (hasProcessingRequest(n)?'<p class="p-continue-status">Trưởng phòng Y/C xử lý tiếp. HĐ tiếp tục được theo dõi đến khi TP duyệt hủy.'+processingRequestedTime(n)+'</p>':'')+'<form id="pendingMobileForm">'+
 '<label>Kết quả<select name="result" required>'+opts(RESULTS,n.result||'')+'</select></label>'+
 '<label class="pm-cancel-reason" '+(requiresCancellationReason(n.result)?'':'hidden')+'>Lý do hủy/dự kiến hủy<textarea name="cancelReason" maxlength="1000" rows="3" '+(requiresCancellationReason(n.result)?'required':'')+' placeholder="Nhập lý do hủy...">'+escapeHTML(n.cancelReason||'')+'</textarea></label>'+
 '<label>Ngày Online dự kiến<input name="expected" type="date" required value="'+escapeHTML(n.expected||'')+'"></label>'+
 '<label>Mốc hẹn Online<select name="timeSlot" required>'+opts(TIME_SLOTS,n.timeSlot||'')+'</select></label>'+
 '<label>Nguyên nhân hẹn Online<select name="action" required>'+opts(REASONS,n.action||'')+'</select></label>'+
 '<label>Nguồn thông tin<select name="source" required>'+opts(SOURCES,n.source||'')+'</select></label>'+
 (isManager()&&!isCancelled(id)?'<label>TP xử lý'+cancellationApproval(id,requiresCancellationReason(n.result)?n.result:'Hủy',false)+'</label>':'')+'<div class="pm-actions"><button type="button" class="pm-close">Hủy</button><button type="submit" class="primary">Lưu cập nhật</button></div></form>';
 mobileEditor.querySelectorAll('.pm-close').forEach(button=>button.onclick=()=>mobileEditor.close());
 mobileEditor.querySelector('form').onsubmit=async event=>{event.preventDefault();if(!event.target.reportValidity())return;const values=Object.fromEntries(new FormData(event.target)),submit=event.target.querySelector('[type="submit"]');submit.disabled=true;if(await savePendingEntry(id,values,editorRevision)){mobileEditor.close();mobileStatus.textContent='Đã lưu cập nhật '+id+(window.IBB5_SYNC?' lên hệ thống dùng chung.':' trên thiết bị này.');mobileStatus.hidden=false;const button=[...el('pendRows').querySelectorAll('.p-mobile-edit')].find(b=>b.closest('tr').dataset.id===id);button?.focus();}submit.disabled=false;};
 const decision=mobileEditor.querySelector('.p-manager-decision');if(decision)decision.onchange=()=>applyPendingDecision(id,decision,editorRevision);
 const updateMobileResult=()=>{const result=mobileEditor.querySelector('[name="result"]').value,cancelled=requiresCancellationReason(result);for(const name of ['expected','timeSlot']){const input=mobileEditor.querySelector('[name="'+name+'"]');input.required=!skipsOnlineAppointment(result);input.closest('label').hidden=!input.required;}mobileEditor.querySelector('.pm-cancel-reason').hidden=!cancelled;mobileEditor.querySelector('[name="cancelReason"]').required=cancelled;if(decision)decision.closest('label').hidden=!requiresCancellationReason(result)&&!hasProcessingRequest(n);};updateMobileResult();mobileEditor.querySelector('[name="result"]').addEventListener('change',updateMobileResult);for(const type of ['input','change'])mobileEditor.querySelector('form').addEventListener(type,event=>{if(decision&&event.target!==decision)decision.disabled=true;});
 if(isCancelled(id)){mobileEditor.querySelectorAll('input,select,textarea,[type="submit"]').forEach(input=>input.disabled=true);}
 mobileEditor.showModal();
}
async function applyPendingDecision(id,select,revision){try{if(select.value==='cancel')await approvePendingCancellation(id,select,revision);else if(select.value==='continue')await requestPendingContinuation(id,select,revision);}finally{select.value='';}}
el('pendRows').addEventListener('change',event=>{const select=event.target.closest('.p-manager-decision');if(select)applyPendingDecision(select.closest('tr').dataset.id,select);});
el('pendRows').addEventListener('click',async e=>{if(e.target.closest('.p-discard')){pendingDrafts.delete(e.target.closest('tr').dataset.id);render();return;}if(e.target.closest('.p-mobile-edit')){openPendingEditor(e.target.closest('tr').dataset.id);return;}if(!e.target.classList.contains('p-save'))return;
const row=e.target.closest('tr'),id=row.dataset.id;if(!window.IBB5_ROLE?.canView(distinct.find(x=>x.id===id)||{})){alert('Không có quyền cập nhật hợp đồng này');return;}
const required=[['.p-note','Nguyên Nhân Hẹn Online'],['.p-result','Kết Quả'],['.p-source','Nguồn thông tin']];
if(!skipsOnlineAppointment(row.querySelector('.p-result').value))required.unshift(['.p-date','Ngày Online dự kiến'],['.p-time-slot','Mốc Hẹn Online']);
if(requiresCancellationReason(row.querySelector('.p-result').value))required.push(['.p-cancel-reason','Lý do hủy/dự kiến hủy']);
const missing=required.filter(([selector])=>!String(row.querySelector(selector)?.value||'').trim());
row.querySelectorAll('.p-date,.p-time-slot,.p-note,.p-result,.p-source,.p-cancel-reason').forEach(input=>{input.classList.remove('pending-required-error');input.removeAttribute('aria-invalid')});
const previous=row.querySelector('.pending-validation-message');if(previous)previous.remove();
if(missing.length){missing.forEach(([selector])=>{const input=row.querySelector(selector);input.classList.add('pending-required-error');input.setAttribute('aria-invalid','true')});
const warning=document.createElement('div');warning.className='pending-validation-message';warning.setAttribute('role','alert');warning.textContent='Chưa cập nhật đầy đủ: '+missing.map(([,label])=>label).join(', ');row.querySelector('.p-save').insertAdjacentElement('afterend',warning);
alert('Chưa cập nhật đầy đủ. Vui lòng điền: '+missing.map(([,label])=>label).join(', '));return;}
e.target.disabled=true;await savePendingEntry(id,{expected:row.querySelector('.p-date').value,timeSlot:row.querySelector('.p-time-slot').value,action:row.querySelector('.p-note').value,result:row.querySelector('.p-result').value,source:row.querySelector('.p-source').value,cancelReason:row.querySelector('.p-cancel-reason').value});e.target.disabled=false;});
function trackPendingDraft(event){if(!event.target.matches(Object.values(draftFields).join(',')))return;const row=event.target.closest('tr'),id=row.dataset.id,revision=pendingDrafts.get(id)?.revision??window.IBB5_SHARED_STATE?.revisions['pending:'+id]??0;pendingDrafts.set(id,{revision,values:Object.fromEntries(Object.entries(draftFields).map(([field,selector])=>[field,row.querySelector(selector).value]))});if(!row.querySelector('.p-discard')){const button=document.createElement('button');button.type='button';button.className='p-discard';button.textContent='Bỏ sửa';row.querySelector('.p-save').parentElement.append(button);}updateCancellationRow(row);updateSaveButton(row);}
el('pendRows').addEventListener('input',trackPendingDraft);el('pendRows').addEventListener('change',trackPendingDraft);
el('pendRows').addEventListener('change',e=>{if(!e.target.matches('.p-date,.p-time-slot,.p-note,.p-result,.p-source,.p-cancel-reason'))return;e.target.classList.remove('pending-required-error');e.target.removeAttribute('aria-invalid');const row=e.target.closest('tr');if([...row.querySelectorAll('.p-date,.p-time-slot,.p-note,.p-result,.p-source,.p-cancel-reason')].filter(input=>!input.classList.contains('p-cancel-reason')||requiresCancellationReason(row.querySelector('.p-result').value)).every(input=>String(input.value||'').trim()))row.querySelector('.pending-validation-message')?.remove()});
el('pendCreatedMonth').addEventListener('change',render);
el('pendTeam').addEventListener('change',render);
header.addEventListener('change',e=>{if(!e.target.classList.contains('ph-filter'))return;const sel=e.target;if(sel.value==='__SORT_AZ__'||sel.value==='__SORT_ZA__'){columnSortField=sel.dataset.field;columnSortDirection=sel.value==='__SORT_AZ__'?'az':'za';header.querySelectorAll('.ph-filter').forEach(other=>{if(other!==sel && other.value.startsWith('__SORT_'))other.value='';});}else if(columnSortField===sel.dataset.field){columnSortField='';columnSortDirection='';}render()});
let metricSelection='pendTotal';
const metricMonth=offset=>{const date=new Date(el('pendAsOf').value+'T12:00:00Z');date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+offset);return date.toISOString().slice(0,7);};
const metricGroups={
 pendTotal:{title:()=> 'Chưa Online (PTTB đang có)',rows:unresolved},
 pendDue:{title:()=> 'HĐ dự kiến Online ngày '+el('pendDailyDate').value.split('-').reverse().join('/'),rows:()=>scheduledOnlineContracts(distinct,notes,el('pendAsOf').value,el('pendDailyDate').value,{netUpdatedAt:latestNetUpdate(window.IBB5_IMPORT_META)})},
 pendMissing:{title:()=> 'HĐ thiếu ngày Online dự kiến',rows:()=>unresolved().filter(row=>status(row)==='missing')},
 pendOld:{title:()=> 'Tồn chuyển từ tháng cũ',rows:()=>unresolved().filter(row=>row.created.slice(0,7)<el('pendAsOf').value.slice(0,7))},
 pendForwardTotal:{title:()=> 'HĐ tích hẹn qua tháng',rows:()=>unresolved().filter(row=>[1,2,3].some(offset=>String(notes[row.id]?.expected||'').slice(0,7)===metricMonth(offset)))}
};
for(const offset of [1,2,3]){
 metricGroups['pendOld'+offset]={title:()=> 'HĐ tồn tạo tháng '+metricMonth(-offset).split('-').reverse().join('/'),rows:()=>unresolved().filter(row=>row.created.slice(0,7)===metricMonth(-offset))};
 metricGroups['pendForward'+offset]={title:()=> 'HĐ hẹn Online tháng '+metricMonth(offset).split('-').reverse().join('/'),rows:()=>unresolved().filter(row=>String(notes[row.id]?.expected||'').slice(0,7)===metricMonth(offset))};
}
const metricDetails=installAgedContractDetails({button:null,id:'pendingMetricDialog',showPending:true,getRows:()=>metricGroups[metricSelection].rows(),getTitle:()=>metricGroups[metricSelection].title(),getAsOf:()=>el('pendAsOf').value,getNotes:()=>notes,canView:row=>window.IBB5_ROLE?.canView(row)??false,getDescription:asOf=>'Ngày chốt '+asOf.split('-').reverse().join('/')+' · Danh sách theo chỉ số đang chọn'});
document.addEventListener('ibb5-open-pending-contract',event=>{
 const id=event.detail?.id,row=distinct.find(row=>row.id===id);if(!row||!(window.IBB5_ROLE?.canView(row)??false)||isCancelled(id))return;
 el('pendAsOf').value=reportDay();el('pendCreatedMonth').value='';el('pendTeam').value='';el('pendStatus').value='all';el('pendQuery').value=id;
 expectedFilter.clear();header.querySelectorAll('.ph-filter').forEach(select=>select.value='');const idFilter=header.querySelector('.ph-filter[data-field="id"]');if(![...idFilter.options].some(option=>option.value===id))idFilter.add(new Option(id,id));idFilter.value=id;location.hash='pendingContracts';render();
 requestAnimationFrame(()=>{const target=[...el('pendRows').querySelectorAll('tr[data-id]')].find(row=>row.dataset.id===id);target?.scrollIntoView({block:'center'});target?.querySelector('.p-result')?.focus({preventScroll:true});});
});
for(const [id,group] of Object.entries(metricGroups)){
 const trigger=el(id);trigger.setAttribute('role','button');trigger.tabIndex=0;trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','pendingMetricDialog');trigger.setAttribute('aria-label','Xem danh sách: '+group.title());
 trigger.addEventListener('click',()=>{metricSelection=id;metricDetails.open();});
 trigger.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();trigger.click();}});
}
['pendAsOf','pendStatus','pendDailyDate'].forEach(id=>el(id).addEventListener('change',render));el('pendQuery').addEventListener('input',render);el('pendExport').onclick=()=>{const cols=[...fieldLabels,'Cập nhật gần nhất (giờ Việt Nam)'];const rows=filtered().map(x=>[...fields.map(f=>cellValue(x,f)),pendingUpdatedText(notes[x.id])]);const csv='\ufeff'+[cols,...rows].map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='IBB5_hop_dong_ton.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};document.addEventListener('ibb5-role-change',render);document.addEventListener('ibb5-shared-updated',event=>{notes=window.IBB5_PENDING_NOTES||notes;if(event.detail?.keys.includes('snapshot'))distinct=buildDistinct();render()});render();
})();

// ---- Original script 9 id="ibb5-analytics-js" ----
(function(){
const $=id=>document.getElementById(id),fmt=n=>Number(n||0).toLocaleString('vi-VN');
const data=()=>typeof DATA==='undefined'?[]:operationalData().filter(x=>x.type==='Internet');
const notes=()=>{if(window.IBB5_PENDING_NOTES)return window.IBB5_PENDING_NOTES;try{return JSON.parse(localStorage.getItem('ibb5_pending_followup_v1')||'{}')}catch(e){return {}}};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unique=a=>[...new Map(a.filter(x=>x.id).map(x=>[x.id,x])).values()];
let missingSourceContext=null,missingSourceSelection={};
let trackingOnlineContext={rows:[],month:'',staff:''},trackingCreatedSelection=null;
const trackingOnlineDetails=installAgedContractDetails({button:null,id:'trackingOnlineDialog',
 getRows:()=>trackingOnlineContext.rows.filter(row=>trackingCreatedSelection===null||(validDay(row.created)?row.created.slice(0,7):'')===trackingCreatedSelection),
 getAsOf:()=>IBB_CALC.monthEnd(trackingOnlineContext.month),
 getTitle:()=> 'HĐ Online'+(trackingCreatedSelection===null?'':trackingCreatedSelection?' · Tạo tháng '+trackingCreatedSelection.split('-').reverse().join('/'):' · Chưa có ngày tạo'),
 getDescription:()=> 'Online trong tháng '+trackingOnlineContext.month.split('-').reverse().join('/')+' · '+(trackingOnlineContext.staff||'Toàn phòng'),
 canView:row=>window.IBB5_ROLE?.canView(row)??false});
$('anaTrend').addEventListener('click',event=>{
 const button=event.target.closest('[data-tracking-online-total],[data-tracking-created-month]');if(!button)return;
 trackingCreatedSelection=button.hasAttribute('data-tracking-online-total')?null:button.dataset.trackingCreatedMonth;
 trackingOnlineDetails.open();
});
const missingSourceDetails=installAgedContractDetails({button:null,id:'missingChannelDialog',
 getRows:()=>missingSourceContext?monthlyChannelContracts(missingSourceContext.rows,notes(),missingSourceContext.month,'Chưa cập nhật',missingSourceContext.cutoff,missingSourceSelection.staff,missingSourceContext.roster,missingSourceSelection.team,'online-or-created'):[],
 getAsOf:()=>missingSourceContext?.cutoff||$('anaDay').value,
 getTitle:()=> 'HĐ chưa cập nhật nguồn'+(missingSourceSelection.staff?' · '+missingSourceSelection.staff:missingSourceSelection.team==='0'?' · Chưa phân Bầy':missingSourceSelection.team?' · Bầy '+missingSourceSelection.team:''),
 getDescription:asOf=>'Tháng '+missingSourceContext.month+' · Đến '+asOf.split('-').reverse().join('/')+' · Nguồn IBB hoặc chưa có kênh bán chi tiết',
 canView:row=>window.IBB5_ROLE?.canView(row)??false});
$('anaMonthlyRows').closest('table').addEventListener('click',event=>{
 const button=event.target.closest('[data-missing-channel]');if(!button||!missingSourceContext)return;
 const row=button.closest('tr');missingSourceSelection={staff:row.dataset.acc||missingSourceContext.staff,team:row.dataset.sourceTeam??missingSourceContext.team};missingSourceDetails.open();
});
const names=()=>{const s=new Set(data().map(x=>x.staff).filter(Boolean));return [...s].sort((a,b)=>a.localeCompare(b,'vi'))};
const overdueFilters=[...document.querySelectorAll('.ana-old-filter')];let overdueView={rows:[],total:0,day:'',notes:{}};
function renderOverdueList(){
 const value=(row,field)=>String(field==='reason'?(overdueView.notes[row.id]?.action||overdueView.notes[row.id]?.reason||'Chưa cập nhật'):row[field]??'');
 for(const select of overdueFilters){const previous=select.value,field=select.dataset.field,values=[...new Set(overdueView.rows.map(row=>value(row,field)))].sort((a,b)=>field==='age'?Number(b)-Number(a):a.localeCompare(b,'vi',{numeric:true}));select.innerHTML='<option value="">Tất cả</option>'+values.map(option=>'<option value="'+esc(option)+'">'+esc(option)+(field==='age'?' ngày':'')+'</option>').join('');select.value=values.includes(previous)?previous:'';}
 const selected=overdueView.rows.filter(row=>overdueFilters.every(select=>!select.value||value(row,select.dataset.field)===select.value));
 $('anaOldRows').innerHTML=selected.length?selected.map(row=>{const note=overdueView.notes[row.id]||{};return '<tr data-overdue-id="'+esc(row.id)+'"><td><b>'+esc(row.id)+'</b></td><td>'+esc(row.staff||'Chưa gán')+'</td><td>'+fmt(row.age)+' ngày</td><td>'+esc(note.action||note.reason||'Chưa cập nhật')+((note.expected||note.result)?'<small>'+[note.expected?'Hẹn: '+esc(note.expected):'',note.result?'Kết quả: '+esc(note.result):''].filter(Boolean).join(' · ')+'</small>':'')+'</td></tr>';}).join(''):'<tr><td colspan="4" class="ana-empty">Không có HĐ tồn phù hợp với bộ lọc trong phạm vi xem.</td></tr>';
 const filtered=overdueFilters.some(select=>select.value);$('anaOldReset').hidden=!filtered;
 $('anaOldScope').textContent=(filtered?'Đang hiển thị '+selected.length+' / '+overdueView.rows.length+' HĐ · ':'')+(overdueView.rows.length===overdueView.total?'Danh sách theo ngày '+overdueView.day.split('-').reverse().join('/'):'Phạm vi tài khoản: '+overdueView.rows.length+' / '+overdueView.total+' HĐ.');
}
overdueFilters.forEach(select=>select.addEventListener('change',()=>{renderOverdueList();$('anaOldRows').closest('.ana-overdue-scroll').scrollTop=0;}));
$('anaOldReset').addEventListener('click',()=>{overdueFilters.forEach(select=>select.value='');renderOverdueList();});
function barRows(id,items,total,withPercent=false,denominator='HĐ NET Online'){$(id).innerHTML=items.length?items.map(([name,n])=>'<div class="ana-row"><span title="'+esc(name)+'">'+esc(name)+'</span>'+(withPercent?'<div class="ana-progress">'+metricProgressMarkup(total?100*n/total:null,{kind:'ratio',title:fmt(n)+' / '+fmt(total)+' '+denominator})+'</div>':'<div class="ana-track"><div class="ana-fill" style="width:'+((total?100*n/total:0).toFixed(2))+'%"></div></div>')+'<strong'+(withPercent?' class="ana-share-value" title="'+fmt(n)+' / '+fmt(total)+' '+esc(denominator)+'"':'')+'>'+fmt(n)+(withPercent?' HĐ':'')+'</strong></div>').join(''):'<div class="ana-empty">Chưa có dữ liệu phù hợp.</div>'}
function render(){const m=$('anaMonth').value,staff=$('anaStaff').value,day=$('anaDay').value,ns=notes(),all=unique(data()),subset=all.filter(x=>!staff||x.staff===staff),monthRows=subset.filter(x=>x.created?.slice(0,7)===m||x.date?.slice(0,7)===m);const soldRows=dailySoldContracts(subset,ns,PERSONNEL);const days=new Date(+m.slice(0,4),+m.slice(5),0).getDate();let series=[];for(let d=1;d<=days;d++){const date=m+'-'+String(d).padStart(2,'0');series.push({d,sold:soldRows.filter(x=>x.created===date).length,on:subset.filter(x=>x.date===date).length})}const max=Math.max(1,...series.flatMap(x=>[x.sold,x.on]));
const totalOn=series.reduce((a,x)=>a+x.on,0),totalSold=series.reduce((a,x)=>a+x.sold,0);
const onlineCreatedMonths=new Map();
trackingOnlineContext={rows:subset.filter(row=>validDay(row.date)&&row.date.slice(0,7)===m),month:m,staff};
trackingOnlineDetails.refresh();
for(const row of trackingOnlineContext.rows){
 const createdMonth=validDay(row.created)?row.created.slice(0,7):'';
 onlineCreatedMonths.set(createdMonth,(onlineCreatedMonths.get(createdMonth)||0)+1);
}
const onlineCreatedDetail='<span class="trk-created-caption">Theo tháng tạo HĐ</span><span class="trk-created-breakdown">'+([...onlineCreatedMonths].sort(([a],[b])=>b.localeCompare(a)).map(([month,count])=>'<span data-online-created-month="'+month+'"><span>'+(month?month.slice(5)+'/'+month.slice(0,4):'Chưa có ngày tạo')+'</span><b><button type="button" class="trk-online-number" data-tracking-created-month="'+month+'" aria-haspopup="dialog" aria-controls="trackingOnlineDialog" title="Xem danh sách HĐ Online theo tháng tạo">'+fmt(count)+' HĐ</button></b></span>').join('')||'<span>Chưa phát sinh HĐ Online</span>')+'</span>';
const highestOn=series.reduce((a,x)=>x.on>a.on?x:a,series[0]);
const commonMax=Math.max(1,...series.map(x=>Math.max(x.on,x.sold)));
const YMAX=Math.max(5,Math.ceil(commonMax/5)*5), W=1200,H=264,L=84,R=60,T=28,B=212;
const step=(W-L-R)/series.length,xx=i=>L+(i+.5)*step;
const yy=v=>B-(B-T)*v/YMAX;
const areaPath=k=>'M'+xx(0).toFixed(1)+' '+B+' L'+series.map((x,i)=>xx(i).toFixed(1)+' '+yy(x[k]).toFixed(1)).join(' L')+' L'+xx(series.length-1).toFixed(1)+' '+B+' Z';
const path=k=>'M'+series.map((x,i)=>xx(i).toFixed(1)+' '+yy(x[k]).toFixed(1)).join(' L');
function graph(){
 const grids=[0,.25,.5,.75,1].map(f=>{const value=Math.round(YMAX*f),y=yy(YMAX*f).toFixed(1);return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'" stroke="#e7eef6" stroke-dasharray="4 5"/><text x="'+(L-10)+'" y="'+(+y+5)+'" text-anchor="end" fill="#71859c" font-size="14">'+value+'</text>';}).join('');
 const labels=series.map((item,i)=>(i===0||i===series.length-1||item.d%5===0)?'<text data-axis-day="'+item.d+'" x="'+xx(i).toFixed(1)+'" y="239" text-anchor="middle" font-size="14" fill="#697f97">'+item.d+'</text>':'').join('');
 const lines=[['on','#1684e6'],['sold','#f47721']].map(([key,color])=>'<path data-trk-series="'+key+'" d="'+path(key)+'" stroke="'+color+'" fill="none" stroke-width="3" '+(key==='sold'?'stroke-dasharray="7 4"':'')+' stroke-linecap="round" stroke-linejoin="round"/>').join('');
 const points=series.map((item,i)=>{const x=xx(i),on=yy(item.on),sold=yy(item.sold);return '<circle class="trk-series-point" data-point-day="'+item.d+'" cx="'+x.toFixed(1)+'" cy="'+on.toFixed(1)+'" r="3.5" fill="#fff" stroke="#1684e6" stroke-width="2"/><path class="trk-series-point" data-point-day="'+item.d+'" d="M'+x.toFixed(1)+' '+(sold-4).toFixed(1)+' L'+(x+4).toFixed(1)+' '+sold.toFixed(1)+' L'+x.toFixed(1)+' '+(sold+4).toFixed(1)+' L'+(x-4).toFixed(1)+' '+sold.toFixed(1)+' Z" fill="#fff" stroke="#f47721" stroke-width="2"/>';}).join('');
 const hits=series.map((item,i)=>{const first=i===0?L:(xx(i-1)+xx(i))/2,last=i===series.length-1?W-R:(xx(i+1)+xx(i))/2;return '<rect data-trk-day="'+item.d+'" tabindex="0" role="button" aria-label="Ngày '+item.d+': Online '+item.on+' HĐ, Bán mới '+item.sold+' HĐ" x="'+first.toFixed(1)+'" width="'+(last-first).toFixed(1)+'" y="'+T+'" height="'+(B-T)+'" fill="transparent"><title>Ngày '+item.d+': Online '+item.on+' HĐ · Bán mới '+item.sold+' HĐ</title></rect>';}).join('');
 return '<svg class="trk-plot trk-combined-plot" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="So sánh Online thực tế và HĐ bán mới theo ngày, cùng thang số hợp đồng"><text x="8" y="18" fill="#71859c" font-size="14">HĐ</text>'+grids+'<path d="'+areaPath('on')+'" fill="#1684e6" opacity=".08"/><path d="'+areaPath('sold')+'" fill="#f47721" opacity=".06"/>'+lines+'<line class="trk-focus-line" x1="0" x2="0" y1="'+T+'" y2="'+B+'" stroke="#7a91ab" stroke-width="1" stroke-dasharray="3 3" style="display:none"/>'+points+labels+'<text x="'+(W/2)+'" y="260" text-anchor="middle" fill="#71859c" font-size="14">Ngày trong tháng</text>'+hits+'</svg>';
}
function tile(label,value,detail,style,extra=''){return '<div class="trk-stat '+(style||'')+'"><span>'+label+'</span><strong>'+value+'</strong><small>'+detail+'</small>'+extra+'</div>'}
const delta=totalOn-totalSold,sign=delta>0?'+':'';
const tiles='<div class="trk-stat-row">'+
 tile('Online thực tế','<button type="button" class="trk-online-number" data-tracking-online-total aria-haspopup="dialog" aria-controls="trackingOnlineDialog" title="Xem toàn bộ HĐ Online trong tháng phân tích">'+fmt(totalOn)+' HĐ</button>','Trong tháng phân tích','trk-blue trk-online-summary','<div class="trk-created-side">'+onlineCreatedDetail+'</div>')+
 tile('HĐ bán mới',fmt(totalSold)+' HĐ','Tạo trong tháng, đã loại HĐ hủy','trk-orange')+
 tile('Chênh Online – Bán mới',sign+fmt(delta)+' HĐ','Chênh trong kỳ, không phải HĐ tồn',delta<0?'trk-orange':'trk-blue')+
 tile('Online cao nhất/ngày',highestOn.on+' HĐ','Ngày '+String(highestOn.d).padStart(2,'0')+'/'+m.slice(5,7),'trk-neutral')+'</div>';
const legend=(key,label,total)=>'<div class="trk-legend-item '+(key==='on'?'trk-online':'trk-sold')+'"><span class="trk-color-line" aria-hidden="true"></span><strong>'+label+'</strong><span class="trk-section-total">Tổng <b>'+fmt(total)+' HĐ</b></span></div>';
const plotSection=()=>'<section class="trk-section trk-combined"><div class="trk-section-top"><div class="trk-combined-legend">'+legend('on','Online thực tế',totalOn)+legend('sold','HĐ bán mới',totalSold)+'</div><small class="trk-day-count">'+series.length+' ngày theo dõi</small></div><div class="trk-aligned-scroll"><div class="trk-aligned-content"><div class="trk-plot-scroll">'+graph()+'</div>'+allTable+'</div></div></section>';
const tableCells=k=>series.map(x=>'<td data-day="'+x.d+'">'+fmt(x[k])+'</td>').join('');
const tableHead=series.map(x=>'<th data-day="'+x.d+'">'+String(x.d).padStart(2,'0')+'</th>').join('');
const tableColumns='<colgroup><col style="width:7%">'+series.map(()=>'<col style="width:'+88/series.length+'%">').join('')+'<col style="width:5%"></colgroup>';
const allTable='<div class="trk-table-title"><strong>Chi tiết số liệu theo ngày</strong><small>Đầy đủ '+series.length+' ngày · Cuộn ngang nếu dùng màn hình hẹp</small></div>'+
 '<div class="trk-table-scroll"><table class="trk-day-table">'+tableColumns+'<thead><tr><th>Ngày</th>'+tableHead+'<th>Tổng</th></tr></thead>'+
 '<tbody><tr class="trk-row-online"><th>Online</th>'+tableCells('on')+'<td>'+fmt(totalOn)+'</td></tr>'+
 '<tr class="trk-row-sold"><th>Bán mới</th>'+tableCells('sold')+'<td>'+fmt(totalSold)+'</td></tr></tbody></table></div>';
$('anaTrend').innerHTML=tiles+'<div class="trk-description"><span class="trk-hint">Online và Bán mới trên cùng biểu đồ, cùng thang số HĐ.</span><strong id="ibbTrkFocus">Rê chuột vào điểm bất kỳ để xem kết quả của ngày.</strong></div>'+
 plotSection();
const focusNode=$('ibbTrkFocus');focusNode.setAttribute('aria-live','polite');
const focusDay=d=>{
  const x=series.find(a=>a.d===d);if(!x)return;
  const difference=x.on-x.sold;
  const cursor=$('anaTrend').querySelector('.trk-focus-line'),position=xx(series.indexOf(x)).toFixed(1);cursor.style.display='';cursor.setAttribute('x1',position);cursor.setAttribute('x2',position);
  $('anaTrend').querySelectorAll('[data-point-day]').forEach(point=>point.classList.toggle('is-selected',Number(point.dataset.pointDay)===d));
  focusNode.textContent='Ngày '+String(d).padStart(2,'0')+'/'+m.slice(5,7)+': Online '+x.on+' HĐ · Bán mới '+x.sold+' HĐ · Chênh '+(difference>0?'+':'')+difference+' HĐ';
  $('anaTrend').querySelectorAll('.trk-day-table [data-day]').forEach(td=>td.classList.toggle('trk-highlighted',Number(td.dataset.day)===d));
};
$('anaTrend').querySelectorAll('[data-trk-day]').forEach(node=>{
  const d=Number(node.dataset.trkDay);
  node.addEventListener('pointerenter',()=>focusDay(d));node.addEventListener('focus',()=>focusDay(d));node.addEventListener('click',()=>focusDay(d));node.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();const next=$('anaTrend').querySelector('[data-trk-day="'+(d+(event.key==='ArrowRight'?1:-1))+'"]');next?.focus();}});
});

const slots=['8h - 10h','10h - 12h','13h30 - 15h30','15h30 - 17h30'];const slotCounts=slots.map(t=>[t,subset.filter(x=>ns[x.id]?.expected===day&&ns[x.id]?.timeSlot===t&&x.created<=day&&(!x.date||x.date>day)).length]);const slotTotal=slotCounts.reduce((a,b)=>a+b[1],0);
const overdue=overdueContracts(subset,day),visibleOverdue=overdue.filter(row=>window.IBB5_ROLE?.canView(row)??false);
$('anaOld').textContent=fmt(overdue.length);
overdueView={rows:visibleOverdue,total:overdue.length,day,notes:ns};renderOverdueList();
const onlineSubset=subset.filter(x=>x.date?.slice(0,7)===m);$('anaPrepaid').textContent=onlineSubset.length?formatPercent(prepaidShare(onlineSubset).percent):'—';$('anaCam').textContent=IBB_CALC.unique(IBB_CALC.camOnline(onlineSubset,IBB_CALC.monthEnd(m)));
const shareTeam=$('anaShareTeam').value,shareLabel=shareTeam?'Bầy '+shareTeam:'Toàn phòng';
const onlineMonth=filterStaffTeam(all,shareTeam).filter(x=>x.date?.slice(0,7)===m),counts=new Map();onlineMonth.forEach(x=>counts.set(x.staff||'Chưa gán',1+(counts.get(x.staff||'Chưa gán')||0)));barRows('anaStaffBars',[...counts].sort((a,b)=>b[1]-a[1]),onlineMonth.length,true);
$('anaShareScope').textContent='HĐ Internet Online thực tế trong tháng · Tỷ trọng trong '+shareLabel.toLocaleLowerCase('vi-VN');
const departmentOnline=all.filter(x=>x.date?.slice(0,7)===m).length,departmentShare=departmentOnline?formatPercent(onlineMonth.length/departmentOnline*100):'—';
$('anaShareTotal').innerHTML=esc(shareLabel)+' · Tổng Online: '+fmt(onlineMonth.length)+' HĐ · Đóng góp phòng: <span data-metric-percent="ratio">'+departmentShare+'</span>';
$('anaShareTotal').title=fmt(onlineMonth.length)+' / '+fmt(departmentOnline)+' HĐ NET Online toàn phòng trong tháng';
const chan=new Map();let annotated=0;subset.filter(x=>x.created?.slice(0,7)===m).forEach(x=>{const source=ns[x.id]?.source||x.sourceExcel||'';if(source&&salesChannel(x,ns)!=='Chưa cập nhật'){annotated++;chan.set(source,1+(chan.get(source)||0))}});renderChannelShareChart($('anaChannelBars'),[...chan]);$('anaChannelNote').textContent='Có nguồn: '+annotated+' HĐ. Tỷ trọng = HĐ từng kênh / tổng HĐ có nguồn. Chưa cập nhật nguồn không được tự gán vào kênh.';
$('anaChannelMonth').value=m;
const channelTeam=$('anaChannelTeam').value,channelLabel=channelTeam?'Bầy '+channelTeam:'Toàn phòng';
const comparison=compareChannelSources(all,ns,m,day?.slice(0,7)===m?day:reportDay(),staff,STAFF_ROSTER,channelTeam),monthly=comparison.current,channels=comparison.channels,cellCount=channels.length+3;
missingSourceContext={rows:all,month:m,cutoff:comparison.cutoff,staff,team:channelTeam,roster:monthly.groups.flatMap(group=>group.rows)};
const signed=value=>(value>0?'+':'')+fmt(value),direction=value=>value>0?'ana-source-up':value<0?'ana-source-down':'ana-source-flat';
const countCell=(value,channel,previousCounts)=>{const change=comparison.available&&channel!=='Chưa cập nhật'?(value||0)-(previousCounts[channel]||0):null,count=monthly.available?fmt(value||0):'—';const readout=channel==='Chưa cập nhật'&&value>0?'<button type="button" class="ana-missing-source" data-missing-channel aria-label="Xem '+fmt(value)+' HĐ chưa cập nhật nguồn">'+count+'</button>':'<span class="ana-source-count">'+count+'</span>';return '<td data-channel="'+esc(channel)+'" title="'+(comparison.previous.available?'Cùng kỳ tháng trước: '+fmt(previousCounts[channel]||0)+' HĐ':'Chưa có dữ liệu tháng trước')+'">'+readout+(change===null||change===0?'':'<small class="ana-source-change '+direction(change)+'">'+signed(change)+' HĐ</small>')+'</td>';};
const comparisonCells=record=>{const c=record.comparison;return '<td data-source-metric="current">'+(monthly.available?fmt(c.current):'—')+'</td><td data-source-metric="delta" class="'+direction(c.delta)+'">'+(c.delta===null?'—':signed(c.delta)+' HĐ')+'</td>';};
const range=date=>'01/'+date.slice(5,7)+'–'+date.slice(8)+'/'+date.slice(5,7);
$('anaMonthlyScope').textContent=channelLabel+(staff?' · '+staff:'')+' · HĐ NET lên mới hoặc Online, tình trạng Bình thường · '+range(comparison.cutoff)+'/'+m.slice(0,4)+' so với '+range(comparison.previousCutoff)+'/'+comparison.previousMonth.slice(0,4);
$('anaMonthlyTotal').textContent=channelLabel+' · HĐ lên mới / Online có nguồn: '+(monthly.available?fmt(comparison.comparison.current):'—')+' HĐ · Tăng/giảm so với cùng kỳ T−1: '+(comparison.comparison.delta===null?'—':signed(comparison.comparison.delta)+' HĐ');
$('anaMonthlyHead').innerHTML='<tr><th>Sale / Kênh bán</th>'+channels.map(channel=>'<th data-channel="'+esc(channel)+'">'+esc(channel)+'</th>').join('')+'<th>HĐ lên mới / Online có nguồn tháng này</th><th>Tăng/giảm so với T−1</th></tr>';
$('anaMonthlyRows').innerHTML=monthly.groups.map(group=>group.rows.map(person=>'<tr data-acc="'+esc(person.acc)+'"><th scope="row">'+esc(person.acc)+'</th>'+channels.map(channel=>countCell(person.counts[channel],channel,person.previousCounts)).join('')+comparisonCells(person)+'</tr>').join('')+'<tr class="ana-channel-team" data-source-team="'+esc(group.team)+'"><th scope="row">'+(group.team?'TỔNG BẦY '+group.team:'CHƯA PHÂN BẦY')+'</th>'+channels.map(channel=>countCell(group.counts[channel],channel,group.previousCounts)).join('')+comparisonCells(group)+'</tr>').join('')||'<tr><td colspan="'+cellCount+'">Không có nhân sự phù hợp.</td></tr>';
$('anaMonthlyFoot').innerHTML='<tr class="ana-channel-grand"><th>'+(channelTeam?'TỔNG BẦY '+channelTeam:'TỔNG PHÒNG')+(staff?' (đang lọc)':'')+'</th>'+channels.map(channel=>countCell(monthly.counts[channel],channel,comparison.previous.counts)).join('')+comparisonCells(comparison)+'</tr>';
$('anaMonthlyNote').textContent=(monthly.available?fmt(monthly.missing)+' HĐ chưa cập nhật nguồn được tách riêng, không cộng vào tổng có nguồn.':'Chưa có dữ liệu NET tháng '+m+'.')+' Mỗi ô hiển thị số HĐ tháng này và tăng/giảm so với cùng kỳ T−1; rê chuột để xem số kỳ trước. '+(comparison.previous.available?'':'Chưa có dữ liệu NET tháng '+comparison.previousMonth+': tăng/giảm hiển thị —.')+' Nguồn nhân viên cập nhật được ưu tiên; tính NET lên mới hoặc Online trong kỳ, tình trạng Bình thường theo dữ liệu mới nhất; mỗi mã HĐ chỉ tính một lần.';
missingSourceDetails.refresh();
}
$('anaChannelMonth').addEventListener('change',()=>{const month=$('anaChannelMonth').value;if(!month){$('anaChannelMonth').value=$('anaMonth').value;return;}$('anaMonth').value=month;render();});
['anaShareTeam','anaChannelTeam'].forEach(id=>$(id).addEventListener('change',render));
document.addEventListener('ibb5-snapshot-updated',()=>{const selected=$('anaStaff').value;$('anaStaff').innerHTML='<option value="">Toàn phòng</option>';names().forEach(acc=>$('anaStaff').add(new Option(acc,acc)));if(selected&&![...$('anaStaff').options].some(option=>option.value===selected))$('anaStaff').add(new Option(selected,selected));$('anaStaff').value=selected;});
const sel=$('anaStaff');names().forEach(x=>{const o=document.createElement('option');o.value=x;o.textContent=x;sel.appendChild(o)});['anaMonth','anaStaff','anaDay'].forEach(id=>$(id).addEventListener('change',render));document.addEventListener('click',e=>{if(e.target?.closest?.('#pendingContracts button'))setTimeout(render,80)});window.addEventListener('storage',render);render();})();

// ---- Original script 10 id="pending-schedule-js" ----
(function(){
const people=Object.fromEntries(STAFF_ROSTER.map(person=>[person.acc.toLowerCase(),{...person}]));
const slots=['8h - 10h','10h - 12h','13h30 - 15h30','15h30 - 17h30'];
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const readNotes=()=>{if(window.IBB5_PENDING_NOTES)return window.IBB5_PENDING_NOTES;try{return JSON.parse(localStorage.getItem('ibb5_pending_followup_v1')||'{}')}catch(e){return {}}};
const canonical=v=>String(v||'').trim().toLowerCase();
function render(){
const day=$('psDay')?.value;if(!day)return;
const cutoff=$('pendAsOf')?.value||day;
const ns=readNotes();
const net=typeof DATA==='undefined'?[]:operationalData().filter(x=>x.type==='Internet'&&x.id);
const distinct=[...new Map(net.map(x=>[x.id,x])).values()];
const netUpdatedAt=latestNetUpdate(window.IBB5_IMPORT_META),now=Date.now();
const rows=scheduledOnlineContracts(distinct,ns,cutoff,day,{netUpdatedAt,now,includeOverdue:true});
const states=new Map(rows.map(row=>[row.id,scheduledAppointmentStatus(ns[row.id],day,netUpdatedAt,now)]));
const overdue=new Set(rows.filter(row=>states.get(row.id).overdue).map(row=>row.id));
const remaining=ids=>ids.filter(id=>!overdue.has(id)).length;
const appointmentTag=id=>'<span class="ps-id'+(overdue.has(id)?' ps-overdue':states.get(id).awaitingRefresh?' ps-awaiting-refresh':'')+'" data-schedule-id="'+esc(id)+'" title="'+(overdue.has(id)?'Quá mốc hẹn; NET cập nhật sau mốc vẫn chưa Online. Chỉ hiển thị, không tính vào số còn theo dõi.':states.get(id).awaitingRefresh?'Đã qua mốc hẹn; đang chờ nguồn NET cập nhật sau mốc để xác nhận.':'HĐ còn theo dõi')+'">'+esc(id)+'</span>';
const counts=Array(5).fill(0);const grouped=new Map();
for(const x of rows){const person=people[canonical(x.staff)]||{team:0,name:x.staff||'Chưa xác định',acc:x.staff||'—'};const key=canonical(x.staff)||'unknown';if(!grouped.has(key))grouped.set(key,{...person,values:Array.from({length:5},()=>[])});let idx=slots.indexOf(ns[x.id]?.timeSlot);if(idx<0)idx=4;grouped.get(key).values[idx].push(x.id);if(!overdue.has(x.id))counts[idx]++;}
const awaiting=[...states.values()].filter(state=>state.awaitingRefresh).length;
$('psSummary').textContent='Ngày '+day.split('-').reverse().join('/')+' · '+(rows.length-overdue.size)+' HĐ còn theo dõi · '+overdue.size+' HĐ quá hẹn chỉ hiển thị · '+counts[4]+' HĐ chưa có mốc hẹn'+(awaiting?' · '+awaiting+' HĐ qua mốc, chờ NET cập nhật':'');
const scheduleNote=$('pendingSchedule').querySelector('.ps-note');if(scheduleNote)scheduleNote.textContent='Đỏ: đã quá giờ kết thúc mốc hẹn và nguồn NET cập nhật sau mốc vẫn chưa Online tại ngày chốt. HĐ đỏ vẫn hiển thị để đối chiếu, không tính vào tổng còn theo dõi. Giờ Việt Nam; HĐ chưa chọn mốc vẫn tính vào tổng.';

let html='';const sum=Array(5).fill(0);
for(let team=1;team<=3;team++){
 const members=[...grouped.values()].filter(p=>p.team===team).sort((a,b)=>a.name.localeCompare(b.name,'vi'));
 const subtot=Array(5).fill(0);
 for(const p of members){p.values.forEach((v,i)=>subtot[i]+=remaining(v));html+='<tr><td><div class="ps-person">'+esc(p.acc)+'</div></td><td class="ps-count">'+p.values.reduce((total,ids)=>total+remaining(ids),0)+'</td>'+p.values.map(ids=>'<td class="ps-ids">'+(ids.length?ids.map(appointmentTag).join(''):'—')+'</td>').join('')+'</tr>';}
 subtot.forEach((v,i)=>sum[i]+=v);
 html+='<tr class="ps-team"><td>TỔNG BẦY '+team+'</td><td>'+subtot.reduce((a,b)=>a+b,0)+'</td>'+subtot.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
}
const unknown=[...grouped.values()].filter(p=>!p.team);
for(const p of unknown){p.values.forEach((v,i)=>sum[i]+=remaining(v));html+='<tr><td><div class="ps-person">'+esc(p.acc)+'</div></td><td class="ps-count">'+p.values.reduce((total,ids)=>total+remaining(ids),0)+'</td>'+p.values.map(ids=>'<td class="ps-ids">'+(ids.length?ids.map(appointmentTag).join(''):'—')+'</td>').join('')+'</tr>';}
html+='<tr class="ps-total"><td>TỔNG PHÒNG</td><td>'+(rows.length-overdue.size)+'</td>'+sum.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
$('psRows').innerHTML=html;
// Nhân sự không có HĐ Online dự kiến còn theo dõi trong ngày: toàn phòng, mọi nhân sự đều xem được (giống bảng lịch hẹn).
const viewer=window.IBB5_ROLE?.current?.()||{},noneBox=$('psNoContract');
if(noneBox){
 const idle=STAFF_ROSTER.filter(p=>p.team).map(p=>{const g=grouped.get(canonical(p.acc));return {...p,left:g?g.values.reduce((n,ids)=>n+remaining(ids),0):0,overdueOnly:!!g};}).filter(p=>!p.left);
 const show=viewer.role!=='ctv';noneBox.hidden=!show;
 if(show)noneBox.innerHTML='<div class="ps-none-head"><b>Nhân sự không có HĐ Online dự kiến trong ngày</b><span>'+idle.length+' NS</span></div>'+(idle.length?[1,2,3].map(team=>{const list=idle.filter(p=>p.team===team).sort((a,b)=>a.acc.localeCompare(b.acc,'vi'));return list.length?'<div class="ps-none-team"><span class="ps-none-label">Bầy '+team+' ('+list.length+')</span>'+list.map(p=>'<span class="ps-none-person" title="'+esc(p.name)+(p.overdueOnly?' · chỉ còn HĐ quá mốc hẹn':'')+'">'+esc(p.acc)+(p.overdueOnly?' <i>quá hẹn</i>':'')+'</span>').join('')+'</div>':'';}).join(''):'<p class="ps-none-empty">Tất cả nhân sự đều có HĐ Online dự kiến trong ngày.</p>');}
const labels=['Mã Acc / Bầy','Số HĐ',...slots,'Chưa chọn mốc'];$('psRows').querySelectorAll('tr').forEach(row=>[...row.cells].forEach((cell,i)=>{
cell.dataset.label=labels[i];
if(i===6)cell.hidden=true;
// Appointment tags remain visible even when overdue and excluded from totals.
if(i>=2)cell.classList.toggle('ps-empty-slot',!cell.querySelector('[data-schedule-id]')&&['0','—',''].includes(cell.textContent.trim()));
}));
}
$('psDay').addEventListener('change',()=>{const date=$('pendDailyDate');if(date){date.value=$('psDay').value;date.dispatchEvent(new Event('change',{bubbles:true}));}render()});
$('pendDailyDate')?.addEventListener('change',()=>{$('psDay').value=$('pendDailyDate').value;render()});
$('pendAsOf')?.addEventListener('change',render);
document.addEventListener('click',e=>{if(e.target.closest?.('#pendingContracts button'))setTimeout(render,60)});
document.addEventListener('ibb5-shared-updated',()=>queueMicrotask(render));
document.addEventListener('ibb5-snapshot-updated',()=>queueMicrotask(render));
window.addEventListener('storage',render);
window.addEventListener('hashchange',render);
setInterval(()=>{if(document.getElementById('pendingContracts').classList.contains('page-active')){render();$('pendDailyDate')?.dispatchEvent(new Event('change'));}},30000);
window.addEventListener('focus',()=>{render();$('pendDailyDate')?.dispatchEvent(new Event('change'));});
render();
})();

// ---- Original script 11  ----

(function(){
let overlay,copyTable,scrollBox,headSignature='';
function init(){
 const source=document.querySelector('#performance .perf-table');if(!source)return;
 overlay=document.createElement('div');overlay.id='perfStickyClone';overlay.setAttribute('aria-label','Bộ lọc tiêu đề bảng nhân sự');
 copyTable=document.createElement('table');copyTable.appendChild(source.tHead.cloneNode(true));overlay.appendChild(copyTable);document.body.appendChild(overlay);
 scrollBox=source.closest('.tablewrap');
 function sync(){
  const section=document.getElementById('performance');const header=source.tHead;
  if(headSignature!==header.innerHTML){headSignature=header.innerHTML;copyTable.replaceChildren(header.cloneNode(true));copyTable.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));}
  copyTable.querySelectorAll('.perf-column-filter').forEach(select=>{select.value=header.querySelector('[data-perf-field="'+select.dataset.perfField+'"]').value;});
  if(!section.classList.contains('page-active')){overlay.style.display='none';return}
  const rect=source.getBoundingClientRect(),headRect=header.getBoundingClientRect();
  const visible=headRect.top<0 && rect.bottom>headRect.height && rect.right>0 && rect.left<innerWidth;
  if(!visible){overlay.style.display='none';return}
  const cells=[...header.rows[0].cells],clones=[...copyTable.tHead.rows[0].cells];
  const viewport=scrollBox.getBoundingClientRect(),left=Math.max(0,viewport.left);
  overlay.style.display='block';overlay.style.left=left+'px';overlay.style.width=Math.min(scrollBox.clientWidth,innerWidth-left)+'px';
  copyTable.style.width=rect.width+'px';
  cells.forEach((c,i)=>{const w=c.getBoundingClientRect().width;clones[i].style.width=w+'px';clones[i].style.minWidth=w+'px';clones[i].style.maxWidth=w+'px'});
  overlay.style.height=headRect.height+'px';copyTable.style.transform='translateX('+(-(scrollBox?.scrollLeft||0))+'px)';
  if(clones[0]){clones[0].style.transform='translateX('+(scrollBox.scrollLeft||0)+'px)';clones[0].style.position='relative';clones[0].style.zIndex='2';}
 }
 addEventListener('scroll',sync,{passive:true});addEventListener('resize',sync,{passive:true});scrollBox?.addEventListener('scroll',sync,{passive:true});
 overlay.addEventListener('change',event=>{const select=event.target.closest('.perf-column-filter');if(!select)return;const original=source.tHead.querySelector('[data-perf-field="'+select.dataset.perfField+'"]');original.value=select.value;original.dispatchEvent(new Event('change',{bubbles:true}));});
 new MutationObserver(sync).observe(source.tHead,{childList:true,subtree:true,characterData:true});
 const observer=new MutationObserver(sync);observer.observe(document.getElementById('performance'),{attributes:true,attributeFilter:['class']});sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();


// ---- Original script 13  ----

(function(){
const $=id=>document.getElementById(id);
const STORAGE='ibb5_three_source_snapshot_v1';
const TYPES=[['ibbUploadNet','Internet'],['ibbUploadCam','Camera'],['ibbUploadTv','Truyền hình']];
const esc=(s)=>String(s??'').trim();
const strip=(s)=>esc(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ');
function isoDate(x){
 if(x==null||x==='')return '';
 if(typeof x==='number'||/^\d{5}(?:\.\d+)?$/.test(String(x))){const n=Number(x);if(n>20000&&n<100000)return new Date(Math.round((n-25569)*86400000)).toISOString().slice(0,10)}
 const t=String(x).trim();let m=t.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[1]+'-'+m[2]+'-'+m[3];m=t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');return '';
}
function netCancellationTime(value){
 const date=isoDate(value);
 if(!validDay(date))return '';
 const text=String(value).trim();
 if(/^\d{5}\.\d+$/.test(text)){
  const serial=Number(text);
  const seconds=Math.round((serial-Math.floor(serial))*86400);
  return seconds?date+'T'+new Date(seconds*1000).toISOString().slice(11,19):date;
 }
 const clock=text.match(/[T ](\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/);
 return clock&&Number(clock[1])<24?date+'T'+clock[1].padStart(2,'0')+':'+clock[2]+':'+(clock[3]||'00'):date;
}
function colIndex(a){let n=0;for(const c of a)n=n*26+(c.charCodeAt(0)-64);return n-1}
async function parseXlsx(file){
 const zip=await JSZip.loadAsync(await file.arrayBuffer());const xml=(name)=>zip.file(name)?.async('string');
 const sharedDoc=await xml('xl/sharedStrings.xml');const parser=new DOMParser();const shared=sharedDoc?[...parser.parseFromString(sharedDoc,'application/xml').getElementsByTagName('si')].map(n=>n.textContent):[];
 let sheetFile=zip.file('xl/worksheets/sheet1.xml');if(!sheetFile)sheetFile=Object.values(zip.files).find(f=>/^xl\/worksheets\/sheet\d+\.xml$/.test(f.name));if(!sheetFile)throw Error('Không tìm thấy bảng dữ liệu trong '+file.name);
 const doc=parser.parseFromString(await sheetFile.async('string'),'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Không đọc được XML của '+file.name);
 const out=[];for(const row of doc.getElementsByTagName('row')){const values=[];for(const c of row.getElementsByTagName('c')){const ref=c.getAttribute('r')||'';const letter=ref.match(/^[A-Z]+/)?.[0];if(!letter)continue;const t=c.getAttribute('t');const raw=c.getElementsByTagName('v')[0]?.textContent;const v=t==='inlineStr'?c.getElementsByTagName('is')[0]?.textContent:(t==='s'?shared[Number(raw)]:(raw??''));values[colIndex(letter)]=v??''}if(values.some(v=>esc(v)))out.push(values)}
 return out;
}
function transform(raw,type,fileName){
 const headerIdx=raw.findIndex(r=>r.some(c=>strip(c)==='hop dong')&&r.some(c=>strip(c).includes('ngay tao hd')));
 if(headerIdx<0)throw Error('File '+fileName+' không có cột Hợp đồng hoặc Ngày tạo HĐ');
 const headers=raw[headerIdx].map(strip),find=(...terms)=>headers.findIndex(h=>terms.some(t=>h===t||h.includes(t)));
 const idx={id:find('hop dong'),created:find('ngay tao hd'),date:find('ngay online'),customer:find('ten khach hang'),staff:find('acc nhan vien ban'),room:find('phong kinh doanh'),status:find('tinh trang'),package:find('goi dich vu'),branch:find('cn quan ly'),prepaid:find('so thang tra truoc'),netClbh:headers.findIndex(h=>h==='clbh net thoi diem hien tai'),source:find('nguon ban'),netCancelledAt:headers.includes('ngay huy dich vu')?headers.indexOf('ngay huy dich vu'):headers.findIndex(h=>/^(?:ngay(?: gio)?|thoi gian|thoi diem) (?:huy|cham dut)(?: (?:dich vu|hd|hop dong|net))?$/.test(h))};
 if(idx.id<0||idx.created<0||idx.date<0||idx.staff<0)throw Error('File '+fileName+' thiếu cột mã HĐ, ngày tạo, ngày Online hoặc Acc nhân viên');
 if(type==='Internet'&&idx.netClbh<0)throw Error('File NET thiếu cột CLBH Net Thời điểm hiện tại');
 const seen=new Map();for(const r of raw.slice(headerIdx+1)){const id=esc(r[idx.id]).toUpperCase();if(!id||id==='HOP DONG'||id==='TONG')continue;const created=isoDate(r[idx.created]),date=isoDate(r[idx.date]);if(!created&&!date)continue;const rec={type,id,created,date,staff:esc(r[idx.staff]),customer:idx.customer<0?'':esc(r[idx.customer]),room:idx.room<0?'':esc(r[idx.room]),status:idx.status<0?'':esc(r[idx.status]),package:idx.package<0?'':esc(r[idx.package]),branch:idx.branch<0?'':esc(r[idx.branch]),prepaid:idx.prepaid<0?'':Number(r[idx.prepaid]||0),sourceExcel:idx.source<0?'':esc(r[idx.source]),netClbh:type==='Internet'?esc(r[idx.netClbh]):undefined,netCancelledAt:type==='Internet'?netCancellationTime(r[idx.netCancelledAt]):undefined,vvip:type==='Truyền hình'?/^v\.?vip$/i.test(String(r[7]??'').trim().replace(/\s+/g,'')):undefined};const previous=seen.get(id);if(!previous||(rec.date&&!previous.date)||(rec.date&&previous.date&&rec.date>previous.date)||(!rec.date&&!previous.date))seen.set(id,rec)}
 if(!seen.size)throw Error('File '+fileName+' không có hợp đồng hợp lệ');return [...seen.values()];
}
function updateStatus(){const m=window.IBB5_IMPORT_META,el=$('ibbImportStatus');if(!el)return;if(m?.files){el.textContent=Object.entries(m.files).map(([k,v])=>k+': '+v.count+' HĐ'+(v.name?' ('+v.name+')':'')).join(' · ');}}
const fmtVietnamTime=v=>{if(!v)return '—';const d=new Date(v);if(Number.isNaN(d.getTime()))return '—';return new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d)};
function authenticatedUploadAccount(){
 // Only accept a session supplied by an actual authentication integration.
 // IBB5_ROLE and ibbUser are preview controls, NOT authenticated identities.
 try{
   if(window.IBB5_CURRENT_PROFILE)return window.IBB5_CURRENT_PROFILE.acc||window.IBB5_CURRENT_PROFILE.email||'';const auth=window.IBB5_AUTH;
   const session=auth && typeof auth.getSession==='function' ? auth.getSession() : null;
   if(session && session.verified===true && typeof session.acc==='string' && session.acc.trim())return session.acc.trim();
 }catch(e){console.warn('Không thể đọc phiên đăng nhập xác thực:',e)}
 return '';
}
const auditEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function updateAudit(){
 const meta=window.IBB5_IMPORT_META||{},audit=meta.audit||{},sources=['Internet','Camera','Truyền hình'];
 $('ibbAuditRows').innerHTML=sources.map(type=>{
  const file=meta.files?.[type]||{},latest=audit.sources?.includes(type),acc=latest&&audit.identityVerified?audit.acc:file.acc;
  const updated=latest?(audit.updated||file.updated):file.updated;
  return '<article class="ibb-sync-file" data-source="'+auditEscape(type)+'"><div><span class="ibb-sync-file-source">'+(type==='Internet'?'NET · Internet':auditEscape(type))+'</span><strong class="ibb-sync-file-name">'+auditEscape(file.name||'Chưa nhập file')+'</strong><small>'+(Number.isInteger(file.count)?file.count.toLocaleString('vi-VN')+' HĐ trong file':'Chưa có thông tin file')+'</small></div><div><span class="ibb-sync-audit-label">Acc cập nhật</span><strong class="ibb-sync-file-account">'+auditEscape(acc||'Chưa ghi nhận')+'</strong></div><div><span class="ibb-sync-audit-label">Cập nhật gần nhất · Giờ Việt Nam</span><strong class="ibb-sync-file-time">'+auditEscape(fmtVietnamTime(updated))+'</strong></div></article>';
 }).join('');
 const count=sources.filter(type=>meta.files?.[type]?.updated||audit.sources?.includes(type)&&audit.updated).length;
 $('ibbAuditBadge').textContent=count?'Đã ghi nhận '+count+' nguồn':'Chưa có lịch sử cập nhật';
}

async function run(){const files=TYPES.map(([input,type])=>({type,file:$(input).files[0]})).filter(v=>v.file),msg=$('ibbImportMessage'),btn=$('ibbImportBtn');if(!canImportData(window.IBB5_CURRENT_PROFILE)){msg.textContent='Chỉ Trưởng phòng và Trưởng Bầy được cập nhật dữ liệu.';return;}if(!files.length){msg.textContent='Chọn ít nhất 1 file .xlsx trước khi cập nhật.';return;}btn.disabled=true;msg.textContent='Đang đọc và kiểm tra '+files.length+' file...';try{
 const parsed=[];for(const x of files){const rows=transform(await parseXlsx(x.file),x.type,x.file.name);parsed.push({...x,rows})}
 const previous=Array.isArray(window.IBB5_IMPORTED_DATA)?window.IBB5_IMPORTED_DATA:DATA;
 const replaced=new Set(parsed.map(x=>x.type));const merged=mergeNetSnapshot({data:previous,cancelledNet:window.IBB5_CANCELLED_NET||[]},{data:[...previous.filter(x=>!replaced.has(x.type)),...parsed.flatMap(x=>x.rows)]}),combined=merged.data;
 const prior=window.IBB5_IMPORT_META||{};const stamp=new Date().toISOString();const meta={files:{...(prior.files||{})},updated:stamp,audit:{acc:authenticatedUploadAccount()||'Chưa xác thực đăng nhập',identityVerified:!!authenticatedUploadAccount(),updated:stamp,sources:parsed.map(x=>x.type)}};for(const x of parsed)meta.files[x.type]={name:x.file.name,count:x.rows.length,updated:meta.updated,acc:meta.audit.acc,...(x.type==='Internet'?{ids:x.rows.map(row=>row.id)}:{})};
 if(window.IBB5_SYNC)await window.IBB5_SYNC.snapshot({data:combined,meta,cancelledNet:merged.cancelledNet},parsed.map(x=>x.type));else localStorage.setItem(STORAGE,JSON.stringify({data:combined,meta,cancelledNet:merged.cancelledNet}));msg.textContent='Đã cập nhật '+parsed.map(x=>x.type+': '+x.rows.length+' HĐ').join(' · ')+(window.IBB5_SYNC?' lên hệ thống dùng chung.':'')+(window.IBB5_SYNC?' Dashboard đã được đồng bộ.':' Đang làm mới Dashboard...');
 if(!window.IBB5_SYNC)location.reload();
 }catch(e){msg.textContent='Không thể cập nhật: '+e.message+' (dữ liệu cũ vẫn giữ nguyên)';console.error(e);}finally{btn.disabled=false;}}
const allowImport=canImportData(window.IBB5_CURRENT_PROFILE);for(const [id]of TYPES)$(id).disabled=!allowImport;$('ibbImportBtn').disabled=!allowImport;if(!allowImport)$('ibbImportMessage').textContent='Chỉ Trưởng phòng và Trưởng Bầy được cập nhật dữ liệu.';
$('ibbImportBtn')?.addEventListener('click',run);document.addEventListener('ibb5-snapshot-updated',()=>{updateStatus();updateAudit();});updateStatus();updateAudit();
// Date controls are initialized together using the Vietnamese calendar.

})();


// ---- Original script 14 id="price-module-js" ----
(()=>{'use strict';
const $=id=>document.getElementById(id), API='https://apis.fpt.vn/ecp/public', paths={provinces:'/v1/locations/provinces/list',wards:'/v1/locations/wards/list',packages:'/v1.1/packages/list',detail:'/v1.1/packages/get'};
const manualPolicies=new Map();let quoteRequest=0;
const state={mode:'lookup',provinces:[{id:511,text:'Đà Nẵng'}],wards:[],list:[],compare:[],category:'Tất cả',details:{},selected:null,manual:false,request:0};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v).toLocaleString('vi-VN')+'đ':'Chưa rõ';
const setMessage=(t,error=false)=>{$('priceMessage').textContent=t;$('priceMessage').classList.toggle('error',error);};
const setStatus=t=>$('priceStatus').textContent=t;
const envelope=j=>{if(Array.isArray(j))return j;if(j&&j.success===false)throw Error(j.error?.message||'API trả lỗi');if(j&&j.data!=null)return j.data;throw Error('Phản hồi API không đúng định dạng');};
async function post(path,body){let controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{let r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json','Accept':'*/*','client-id':'fptvn'},body:JSON.stringify(body),signal:controller.signal,mode:'cors'});if(!r.ok)throw Error('HTTP '+r.status);return envelope(await r.json());}finally{clearTimeout(timeout);}}
const loc=()=>({province_id:Number($('priceProvince').value),ward_id:Number($('priceWard').value)});
const cacheKey=(kind,id)=>'ibb5-price-v2-'+kind+'-'+id;
function cacheGet(key,maxAge){try{let d=JSON.parse(sessionStorage.getItem(key));if(d&&Date.now()-d.t<maxAge)return d.val;}catch(e){}return null;}
function cachePut(key,val){try{sessionStorage.setItem(key,JSON.stringify({t:Date.now(),val}));}catch(e){}}
const locationPickers=new Map();
function fill(id,items,placeholder){const el=$(id);el.replaceChildren();el.add(new Option(placeholder||'Vui lòng lựa chọn',''));(items||[]).forEach(x=>el.add(new Option(x.text,x.id)));el.value='';locationPickers.get(id)?.refresh(placeholder);}

async function provinces(){
  fill('priceProvince',[],'Đang tải tỉnh/thành...');
  fill('priceWard',[],'Chọn tỉnh/thành trước');
  fill('priceWard2',[],'Chọn tỉnh/thành trước');
  try{
    let d=cacheGet(cacheKey('provinces','all'),86400000)||await post(paths.provinces,{address_level:'Level2'});
    if(!Array.isArray(d))throw Error('Danh sách tỉnh không hợp lệ');
    state.provinces=d;cachePut(cacheKey('provinces','all'),d);
    fill('priceProvince',d,'Chọn tỉnh / thành phố');
    setStatus('Chờ chọn khu vực');
    setMessage('Chọn tỉnh/thành phố, sau đó chọn phường/xã để tự động tra giá.');
  }catch(e){
    fill('priceProvince',state.provinces,'Chọn tỉnh / thành phố');
    setStatus('Chưa kết nối');
    setMessage('Không tải được danh sách tỉnh: '+e.message+'. Có thể sử dụng JSON dự phòng.',true);
  }
}
async function wards(){
  const id=$('priceProvince').value;
  const token=++state.request;
  state.list=[];state.compare=[];state.wards=[];render();
  fill('priceWard',[] ,id?'Đang tải phường/xã...':'Chọn tỉnh/thành trước');
  fill('priceWard2',[],id?'Đang tải phường/xã...':'Chọn tỉnh/thành trước');
  if(!id){setStatus('Chờ chọn khu vực');setMessage('Vui lòng chọn tỉnh/thành phố.');return;}
  setStatus('Đang tải phường/xã...');
  try{
    let key=cacheKey('wards',id);
    let d=cacheGet(key,86400000)||await post(paths.wards,{location_id:Number(id),address_level:'Level2'});
    if(!Array.isArray(d))throw Error('Danh sách phường không hợp lệ');
    if(token!==state.request||$('priceProvince').value!==id)return;
    state.wards=d;cachePut(key,d);
    fill('priceWard',d,'Chọn phường / xã');
    fill('priceWard2',d,'Chọn phường / xã so sánh');
    setStatus('Chờ chọn phường/xã');
    setMessage('Đã tải '+d.length+' phường/xã. Chọn phường/xã để tự động tra giá.');
  }catch(e){
    if(token!==state.request)return;
    fill('priceWard',[],'Chưa tải được phường/xã');
    fill('priceWard2',[],'Chưa có dữ liệu');
    setStatus('Lỗi kết nối');
    setMessage('Không tải được danh sách phường/xã: '+e.message+'. Có thể nạp JSON ở mục phía dưới.',true);
  }
}
function bucket(g){let text=((g.name||'')+' '+(g.code||'')).toLowerCase();if(/biz|doanh nghi[eệ]p|super300|super500/.test(text))return 'Doanh nghiệp';if(/camera|combo.*cam/.test(text))return 'Combo Camera';if(/v\.vip|truyền hình|truyen hinh|combo/.test(text))return 'Combo Truyền hình';if(/game|f-game/.test(text))return 'Game thủ';if(/wifi ?7|speedx|lux/.test(text))return 'WiFi 7 / tốc độ cao';if(/meta|sky f[12]|giga f1/.test(text))return 'Gia đình';return 'Internet cá nhân';}
const displayed=()=>state.list.filter(g=>g&&g.type==='internet'&&(state.category==='Tất cả'||bucket(g)===state.category)&&((g.name||'')+' '+(g.code||'')).toLowerCase().includes($('priceSearch').value.trim().toLowerCase())).sort((a,b)=>{const price=x=>{const v=x?.price?.price;return v===null||v===undefined||v===''||!Number.isFinite(Number(v))?Infinity:Number(v)};return price(a)-price(b)||String(a.name||'').localeCompare(String(b.name||''),'vi',{sensitivity:'base'});});
function specs(g){return (g.product_spec_characteristics||[]).map(x=>({name:x.name||'',value:x.value||''}));}
function renderGroups(){let names=['Tất cả',...new Set(state.list.filter(x=>x?.type==='internet').map(bucket))];$('priceGroups').innerHTML=names.map(n=>'<button type="button" class="price-group '+(n===state.category?'active':'')+'" data-group="'+esc(n)+'">'+esc(n)+' ('+(n==='Tất cả'?state.list.filter(x=>x.type==='internet').length:state.list.filter(x=>x.type==='internet'&&bucket(x)===n).length)+')</button>').join('');}
function render(){renderGroups();let list=displayed();if(!state.list.length){$('priceResults').innerHTML='<div class="price-empty">Chưa có dữ liệu giá được tải. Bấm “Làm mới giá” hoặc nạp phản hồi JSON.</div>';return;}
if(state.mode==='compare'){let c=state.compare||[],codes=new Map(c.filter(x=>x.type==='internet').map(x=>[x.code,x]));$('priceResults').innerHTML='<div class="price-comparison"><table><thead><tr><th>Gói cước</th><th>'+esc($('priceWard').selectedOptions[0]?.text||'Phường 1')+'</th><th>'+esc($('priceWard2').selectedOptions[0]?.text||'Phường 2')+'</th><th>Chênh lệch</th></tr></thead><tbody>'+list.map(g=>{let peer=codes.get(g.code),a=Number(g.price?.price),b=Number(peer?.price?.price);return '<tr><td><b>'+esc(g.name)+'</b></td><td>'+money(g.price?.price)+'</td><td>'+(peer?money(peer.price?.price):'Không có gói')+'</td><td class="price-diff">'+(peer&&Number.isFinite(a)&&Number.isFinite(b)?money(Math.abs(a-b))+(a===b?' · Bằng nhau':a>b?' · Phường 1 cao hơn':' · Phường 2 cao hơn'):'—')+'</td></tr>';}).join('')+'</tbody></table></div>';return;}
$('priceResults').innerHTML=list.length?list.map(g=>{let sp=specs(g),pick=(needle)=>sp.find(x=>x.name.toLowerCase().includes(needle))?.value;return '<article class="price-card"><h3>'+esc(g.name)+'</h3><div class="price-amount">'+money(g.price?.price)+' <small>/ tháng</small></div><div class="price-specs"><div><span>Tải xuống</span><b>'+esc(pick('download')||'—')+'</b></div><div><span>Tải lên</span><b>'+esc(pick('upload')||'—')+'</b></div><div><span>Thiết bị kết nối</span><b>'+esc(pick('thiết bị')||'—')+'</b></div></div><div style="font-size:11px;color:#7c8fa4">'+esc(g.tagline||'')+'</div><button type="button" data-detail="'+esc(g.code)+'">Xem chi tiết chính sách ›</button><button type="button" class="price-quote-btn" data-quote="'+esc(g.code)+'">Tạo báo giá với gói này</button></article>';}).join(''):'<div class="price-empty">Không tìm thấy gói phù hợp với bộ lọc.</div>';
}
async function loadPackages(){let w=$('priceWard').value;if(!w){setMessage('Vui lòng tải và chọn phường/xã trước.',true);return;}let token=++state.request, key=cacheKey('packages',$('priceProvince').value+'-'+w);setStatus('Đang tải giá...');try{let d=cacheGet(key,900000)||await post(paths.packages,{page_size:100,location:loc()});if(!Array.isArray(d))throw Error('Danh sách gói không hợp lệ');if(token!==state.request)return;state.list=d;state.manual=false;state.category='Tất cả';cachePut(key,d);if(state.mode==='compare'){let w2=$('priceWard2').value;if(!w2)throw Error('Chưa chọn phường so sánh');let key2=cacheKey('packages',$('priceProvince').value+'-'+w2);state.compare=cacheGet(key2,900000)||await post(paths.packages,{page_size:100,location:{province_id:loc().province_id,ward_id:Number(w2)}});cachePut(key2,state.compare);}render();setStatus('Đã tải từ API');setMessage('Tìm thấy '+d.filter(x=>x.type==='internet').length+' gói Internet tại '+$('priceWard').selectedOptions[0]?.text+'.');$('priceFetched').textContent='Lấy giá lúc '+new Date().toLocaleTimeString('vi-VN');}catch(e){if(token!==state.request)return;setStatus('Lỗi kết nối');setMessage('Không thể tải giá trực tiếp: '+e.message+'. API có thể chỉ cho phép CORS từ fpt.vn. Hãy nạp JSON hoặc triển khai API proxy được ủy quyền.',true);render();}}
const toUTC=s=>{if(!s)return NaN;if(/Z$|[+-]\d\d:?\d\d$/.test(s))return Date.parse(s);return Date.parse(String(s).replace(' ','T')+'Z');};
function active(p){let now=Date.now(),start=toUTC(p.effective_from),end=toUTC(p.effective_to);return p.status==='active'&&(!Number.isFinite(start)||start<=now)&&(!Number.isFinite(end)||end>=now);}
function policyScore(data,monthly){let arr=(data?.product_offering_price||[]).filter(x=>x.billing_type_name);let n=arr.filter(x=>x.summary?.fee_price?.price!=null).length;let pass=arr.find(x=>String(x.billing_type_name).toLowerCase().includes('sau')&&Number(x.contract_length_months)===1);return [arr.length,n,pass&&monthly?Math.abs(Number(pass.summary?.service_price?.price)-monthly)<1:!!pass];}
async function packagePolicy(code,location,monthly){const cache=cacheKey('detail',location.province_id+'-'+location.ward_id+'-'+code);let best=cacheGet(cache,900000),score=best?policyScore(best,monthly):[0,0,false];if(!best||score[0]===0||score[1]<score[0]||!score[2]){for(let i=0;i<4;i++){let d=await post(paths.detail,{code,location}),ss=policyScore(d,monthly);if(!best||ss[1]>score[1]||ss[1]===score[1]&&ss[0]>score[0]){best=d;score=ss;}if(ss[0]>0&&ss[1]===ss[0]&&ss[2])break;}}if(!best)throw Error('Không có dữ liệu chính sách');state.details[code]=best;cachePut(cache,best);return best;}
async function loadDetail(code){state.selected=code;let g=state.list.find(x=>x.code===code),monthly=Number(g?.price?.price||0);$('priceDialog').hidden=false;$('priceDetails').innerHTML='<h2>'+esc(g?.name||code)+'</h2><p>Đang lấy chính sách, phí hòa mạng và thanh toán...</p>';try{const best=await packagePolicy(code,loc(),monthly);renderDetail(g,best);}catch(e){$('priceDetails').innerHTML='<h2>'+esc(g?.name||code)+'</h2><p style="color:#bd3a39">Không lấy được chính sách: '+esc(e.message)+'</p><p>Bạn có thể nạp phản hồi JSON của packages/get từ phần nhập JSON để xem chi tiết.</p>';}}
function renderDetail(g,d){let monthly=Number(g?.price?.price),pol=(d.product_offering_price||[]).filter(x=>x.billing_type_name&&active(x)),all=(d.product_offering_price||[]).filter(x=>x.billing_type_name);if(!pol.length)pol=[];let rows=pol.map(x=>{let len=Number(x.contract_length_months),svc=x.summary?.service_price?.price,fee=x.summary?.fee_price?.price,dev=x.summary?.device_price?.price;let avg=Number.isFinite(Number(svc))&&len>0?money(Number(svc)/len):'Chưa rõ',paid=monthly>0&&svc!=null?Number(svc)/monthly:NaN,free=Number.isFinite(paid)&&len>0?Math.max(0,len-paid):NaN;return '<tr><td>'+esc(x.billing_type_name)+'</td><td>'+esc(len||'—')+' tháng</td><td>'+money(svc)+'</td><td>'+avg+'</td><td>'+(Number.isFinite(free)?free.toLocaleString('vi-VN',{maximumFractionDigits:2}):'—')+'</td><td>'+money(fee)+'</td><td>'+money(dev)+'</td></tr>';}).join('');$('priceDetails').innerHTML='<h2>'+esc(g?.name||state.selected)+'</h2><p>Giá niêm yết theo tháng: <b>'+money(g?.price?.price)+'</b> · '+esc($('priceWard').selectedOptions[0]?.text||'')+'</p><p>'+esc(g?.tagline||'')+'</p><div style="overflow:auto"><table class="price-policy-table"><thead><tr><th>Hình thức</th><th>Thời hạn</th><th>Tiền dịch vụ</th><th>Bình quân/tháng</th><th>Tháng tặng (ước tính)</th><th>Phí hòa mạng</th><th>Tiền thiết bị</th></tr></thead><tbody>'+rows+'</tbody></table></div><p>'+(pol.length?'':'Không có chính sách còn hiệu lực được xác nhận.')+' Nếu phí thiếu dữ liệu, hiển thị “Chưa rõ”, không hiểu là miễn phí.</p>';}
function manual(){try{let j=JSON.parse($('priceJson').value),d=envelope(j),type=$('priceJsonType').value;if(type==='provinces'){if(!Array.isArray(d))throw Error('Cần mảng tỉnh');state.provinces=d;fill('priceProvince',d);}else if(type==='wards'){if(!Array.isArray(d))throw Error('Cần mảng phường');state.wards=d;fill('priceWard',d);fill('priceWard2',d);}else if(type==='packages'){if(!Array.isArray(d))throw Error('Cần mảng gói');state.list=d;state.category='Tất cả';render();}else{let g=state.list.find(x=>x.code===state.selected);if(!g)throw Error('Hãy mở một gói cước trước');manualPolicies.set(cacheKey('detail',loc().province_id+'-'+loc().ward_id+'-'+g.code),d);renderDetail(g,d);$('priceDialog').hidden=false;}state.manual=true;setStatus('Dữ liệu JSON thủ công');setMessage('Đã nhập dữ liệu '+type+' từ JSON thủ công. Không xác nhận đây là giá hiện hành.');}catch(e){setMessage('Không đọc được JSON: '+e.message,true);}}
function boot(){if(!$('priceProvince'))return;for(const id of ['priceProvince','priceWard','priceWard2'])locationPickers.set(id,locationPicker(id));document.querySelectorAll('#lookup .price-tab').forEach(b=>b.addEventListener('click',()=>{state.mode=b.dataset.mode;document.querySelectorAll('#lookup .price-tab').forEach(x=>x.classList.toggle('active',x===b));$('priceWard2Wrap').hidden=state.mode!=='compare';render();if(state.mode==='compare'&&$('priceWard').value)loadPackages();if(state.mode==='province')setMessage('Chế độ “Giá cả tỉnh”: hãy chọn từng phường để xem giá chính xác. API không cung cấp bảng giá toàn tỉnh trong một lần gọi.');}));$('priceReload').addEventListener('click',()=>loadPackages());$('priceProvince').addEventListener('change',()=>wards());$('priceWard').addEventListener('change',()=>{state.request++;state.list=[];state.compare=[];render();if($('priceWard').value)loadPackages();});$('priceWard2').addEventListener('change',()=>{if(state.mode==='compare'&&$('priceWard').value)loadPackages();});$('priceSearch').addEventListener('input',render);$('priceGroups').addEventListener('click',e=>{let b=e.target.closest('[data-group]');if(b){state.category=b.dataset.group;render();}});$('priceResults').addEventListener('click',async e=>{let q=e.target.closest('[data-quote]');if(q){const product=state.list.find(item=>String(item.code)===q.dataset.quote);if(product){const value=product.price?.price,area=loc(),request=state.request,quoteToken=++quoteRequest,province=$('priceProvince').selectedOptions[0]?.text||'',ward=$('priceWard').selectedOptions[0]?.text||'',manual=state.manual;let policies=[],policyError='';q.disabled=true;q.textContent='Đang lấy chính sách…';try{const detail=manual?manualPolicies.get(cacheKey('detail',area.province_id+'-'+area.ward_id+'-'+product.code)):await packagePolicy(product.code,area,Number(value));policies=quotePolicies(detail);}catch(error){policyError=error.message;}finally{q.disabled=false;q.textContent='Tạo báo giá với gói này';}if(quoteToken!==quoteRequest||location.hash!=='#lookup'||request!==state.request||area.province_id!==loc().province_id||area.ward_id!==loc().ward_id)return;document.dispatchEvent(new CustomEvent('ibb5-quote-product',{detail:{name:product.name||'',code:product.code||'',price:value!==''&&value!=null&&Number.isFinite(Number(value))?Number(value):null,province,ward,policies,policyError,specs:[product.tagline,...specs(product).map(item=>item.name+': '+item.value)].filter(Boolean).join('\n'),manual,at:new Date().toISOString()}}));}return;}let b=e.target.closest('[data-detail]');if(b)loadDetail(b.dataset.detail);});$('priceClose').addEventListener('click',()=>{$('priceDialog').hidden=true;});$('priceDialog').addEventListener('click',e=>{if(e.target===$('priceDialog'))$('priceDialog').hidden=true;});$('priceUseJson').addEventListener('click',manual);provinces();}window.addEventListener('pageshow',e=>{if(e.persisted){$('priceProvince').value='';locationPickers.get('priceProvince')?.refresh();fill('priceWard',[],'Chọn tỉnh/thành trước');fill('priceWard2',[],'Chọn tỉnh/thành trước');state.list=[];state.compare=[];render();setStatus('Chờ chọn khu vực');}});if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();

// ---- Original script 15  ----

/* IBB5 image export. Isolated UI-only feature, does not modify any business calculations. */
(function(){
'use strict';
function toast(msg){let el=document.getElementById('ibbShotToast');if(!el){el=document.createElement('div');el.id='ibbShotToast';el.className='ibb-shot-toast';document.body.appendChild(el);}el.textContent=msg;el.style.display='block';setTimeout(()=>{el.style.display='none';},5000);}
function inlineCopy(source, target){
 if(source.nodeType===1){
  if(source.hasAttribute('data-capture-ui')){target.remove();return;}
  const style=window.getComputedStyle(source);
  for(let i=0;i<style.length;i++){const k=style[i];try{target.style.setProperty(k,style.getPropertyValue(k),style.getPropertyPriority(k));}catch(e){}}
  if(source instanceof HTMLInputElement){target.setAttribute('value',source.value);target.setAttribute('readonly','readonly');}
  if(source instanceof HTMLSelectElement){const idx=source.selectedIndex;Array.from(target.options||[]).forEach((o,i)=>o.selected=(i===idx));}
  if(source.tagName==='CANVAS'){
   try{let img=document.createElement('img');img.src=source.toDataURL('image/png');img.width=source.width;img.height=source.height;target.replaceWith(img);return;}catch(e){}
  }
  if(source.classList.contains('ibb-capture-only-title')){target.style.setProperty('display','block','important');target.style.setProperty('margin','0 0 14px');}
 }
 const ss=Array.from(source.childNodes),tt=Array.from(target.childNodes);
 for(let i=ss.length-1;i>=0;i--) {if(tt[i]) inlineCopy(ss[i],tt[i]);}
}
async function exportPNG(id, filename){
 const node=document.getElementById(id);if(!node)throw new Error('Không tìm thấy khu vực báo cáo');
 await document.fonts.ready;
 if(id==='qDocument')await Promise.all([...node.querySelectorAll('img')].map(image=>image.decode()));
 const perfShot=id==='perfTableCapture',perfTable=perfShot?node.querySelector('table'):null;
 const rect=node.getBoundingClientRect(),w=Math.ceil(Math.max(node.scrollWidth,rect.width,perfTable?.scrollWidth||0,id==='marketCapture'?node.querySelector('table').scrollWidth:0,id==='dpTableCapture'?node.querySelector('table').scrollWidth+2:0)),h=Math.ceil(Math.max(node.scrollHeight,rect.height,perfTable?(perfTable.scrollHeight+85):0));
 if(!w||!h||w>8000||h>12000)throw new Error('Kích thước khu vực không phù hợp để chụp');
 const clone=node.cloneNode(true);inlineCopy(node,clone);
 clone.setAttribute('xmlns','http://www.w3.org/1999/xhtml');
 clone.style.setProperty('width',w+'px','important');clone.style.setProperty('min-height',h+'px','important');clone.style.setProperty('height','auto','important');
 clone.style.setProperty('margin','0','important');clone.style.setProperty('background-color','#ffffff','important');clone.style.setProperty('overflow','visible','important');
 if(id==='qDocument')clone.style.setProperty('zoom','1','important');
 if(id==='dpTableCapture'){
  const scroll=clone.querySelector('.dp-scroll');scroll.style.setProperty('overflow','visible','important');scroll.style.setProperty('max-height','none','important');scroll.style.setProperty('width',(w-2)+'px','important');
  clone.querySelectorAll('th,td').forEach(cell=>{cell.style.setProperty('position','static','important');});
 }
 if(perfShot){
  clone.style.setProperty('max-height','none','important');
  clone.style.setProperty('max-width','none','important');
  const table=clone.querySelector('table');table.style.setProperty('width',w+'px','important');
  clone.querySelectorAll('th,td').forEach(cell=>cell.style.setProperty('position','static','important'));
  const heading=document.createElement('div');heading.style.cssText='padding:12px 14px;font:700 18px Segoe UI,sans-serif;color:#173b60;background:white;box-sizing:border-box;height:80px';
  const team=document.getElementById('perfTeam'),search=document.getElementById('perfSearch').value;
  heading.textContent='HIỆU SUẤT NHÂN SỰ';
  const scope=document.createElement('div');scope.style.cssText='font-size:13px;font-weight:400;margin-top:7px';
  scope.textContent=team.options[team.selectedIndex].text+' · Đến '+document.getElementById('to').value+(search?' · Tìm: '+search:'');heading.appendChild(scope);clone.prepend(heading);
 }
 if(id==='pendingSchedule'){
  clone.querySelectorAll('.pending-schedule-scroll,.pending-schedule-list,.pending-schedule-layout').forEach(part=>{part.style.setProperty('overflow','visible','important');part.style.setProperty('max-height','none','important');});
  clone.querySelectorAll('th,td').forEach(cell=>cell.style.setProperty('position','static','important'));
 }
 if(id==='marketCapture'){clone.querySelector('.mk-scroll').style.setProperty('overflow','visible','important');clone.querySelectorAll('th').forEach(cell=>cell.style.setProperty('position','static','important'));}
 // Avoid duplicate generated/decorative pseudo-elements in SVG export.
 const xml=new XMLSerializer().serializeToString(clone);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>';
 // Data URLs keep SVG foreignObject captures exportable in Chromium.
 const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Trình duyệt không hỗ trợ chụp PNG với nội dung hiện tại'));img.src=url;});
  const canvas=document.createElement('canvas');const scale=2;canvas.width=w*scale;canvas.height=h*scale;const ctx=canvas.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw new Error('Không thể xuất ảnh PNG');
  const a=document.createElement('a');const out=URL.createObjectURL(png);a.href=out;a.download=filename+'_'+(id==='marketCapture'?document.getElementById('mkDate').value:id==='pendingSchedule'?document.getElementById('psDay').value:id==='dpTableCapture'?(document.getElementById('dpView').value==='day'?document.getElementById('dpDay').value:document.getElementById('dpMonth').value):id==='qDocument'?reportDay():new Date().toISOString().slice(0,10))+'.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(out),6000);
 }finally{URL.revokeObjectURL(url);}
}
document.addEventListener('click',async function(e){const btn=e.target.closest('[data-shot]');if(!btn)return;e.preventDefault();if(btn.disabled)return;const old=btn.textContent;btn.disabled=true;btn.textContent='Đang tạo PNG…';try{await exportPNG(btn.dataset.shot,btn.dataset.file);toast('Đã tạo ảnh PNG cho khu vực được chọn.');}catch(err){console.error('IBB5 screenshot error:',err);toast('Không chụp được PNG trong trình duyệt này: '+(err.message||err));}finally{btn.disabled=false;btn.textContent=old;}});
})();


// ---- Original script 16 id="daily-perf-script" ----
/* IBB5: Daily and monthly employee sales/online matrix; existing KPIs untouched. */
(()=>{'use strict';
const el=id=>document.getElementById(id), norm=s=>String(s||'').trim().toLowerCase(), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||'&quot;')),fmt=n=>Number(n||0).toLocaleString('vi-VN');
const monthEnd=m=>m+'-'+String(new Date(+m.slice(0,4),+m.slice(5),0).getDate()).padStart(2,'0');
const order=['dng.vypv','dng.oanhlth3','dng.chuonghm','dng.nguyentp10','dng.trinp','dng.dathx4','dng.hoantt','dng.nhannt137','dng.namnh170','dng.hoantb6','dng.manlm3','dng.tienna2','dng.hannvn','dng.bachnd7','dng.doanlt4','dng.lanmh2','dng.datbth'];
const root=el('ibbDayPerf');if(!root)return;
el('dpView').insertAdjacentHTML('afterend','<select id="dpMetric" aria-label="Chọn loại HĐ hiển thị" title="Loại hợp đồng"><option value="both">Bán & Online</option><option value="sold">Chỉ HĐ bán</option><option value="online">Chỉ HĐ Online</option></select>');
const metricKinds=metric=>metric==='sold'?['sold']:metric==='online'?['online']:['sold','online'];
const metricLabel=kind=>kind==='sold'?'Bán':kind==='expected'?'Online dự kiến còn lại':'Online';
let current={};
function fromReportDate(){const base=el('to')?.value||reportDay(),m=base.slice(0,7),end=monthEnd(m);el('dpMonth').value=m;el('dpDay').min=m+'-01';el('dpDay').max=end;el('dpDay').value=base.startsWith(m)?base:end;}
function distinctNet(){return dailyPerformanceContracts(operationalData(),IBB_CALC.notes());}
function calculate(){const m=el('dpMonth').value,day=el('dpDay').value,mode=el('dpView').value,team=el('dpTeam')?.value||'',search=norm(el('dpSearch')?.value||''),room=el('room')?.value||'';
 const max=+monthEnd(m).slice(-2),days=Array.from({length:max},(_,i)=>i+1),people=PERSONNEL.filter(p=>(!team||String(p.team)===team)&&(!search||norm(p.name+' '+p.acc).includes(search))).sort((a,b)=>{if(+a.team!==+b.team)return +a.team-+b.team;const x=order.indexOf(norm(a.acc)),y=order.indexOf(norm(b.acc));return (x<0?999:x)-(y<0?999:y)});
 const persons=new Map(people.map(p=>[norm(p.acc),{...p,team:String(p.team),sold:Array(max).fill(0),online:Array(max).fill(0),expected:Array(max).fill(0)}]));
 // Use precisely the same personnel roster and team membership as the main Hiệu suất nhân sự table.
 const contracts=distinctNet().filter(x=>(!room||x.room===room)&&persons.has(norm(x.staff)));
 for(const x of contracts){
  if(room&&x.room!==room)continue;
  const acc=norm(x.staff);if(!acc)continue;const p=persons.get(acc);
  if(!p)continue;
  if(x.created?.slice(0,7)===m&&+x.created.slice(-2)>=1&&+x.created.slice(-2)<=max)p.sold[+x.created.slice(-2)-1]++;
  if(x.date?.slice(0,7)===m&&+x.date.slice(-2)>=1&&+x.date.slice(-2)<=max)p.online[+x.date.slice(-2)-1]++;
 }
 const appointmentRows=operationalData().filter(row=>(!room||row.room===room)&&persons.has(norm(row.staff)));
 const expectedContracts={};for(const n of days){const expectedDay=m+'-'+String(n).padStart(2,'0');const eligible=scheduledOnlineContracts(appointmentRows,IBB_CALC.notes(),el('pendAsOf')?.value||day,expectedDay,{netUpdatedAt:latestNetUpdate(window.IBB5_IMPORT_META)});expectedContracts[expectedDay]=eligible;for(const row of eligible)persons.get(norm(row.staff)).expected[n-1]++;}
 return {m,day,mode,team,search,days,contracts,expectedContracts,metric:el('dpMetric').value,rows:[...persons.values()]};
}
const total=(arr,days)=>({expected:days.map((_,i)=>arr.reduce((s,p)=>s+(p.expected[i]||0),0)),sold:days.map((_,i)=>arr.reduce((s,p)=>s+(p.sold[i]||0),0)),online:days.map((_,i)=>arr.reduce((s,p)=>s+(p.online[i]||0),0))});
function rowHtml(p,mode,idx,days){
 const cell=(kind,value,warn)=>'<td class="dp-'+kind+(warn&&value<1?' dp-below-one':'')+'"'+(warn&&value<1?' title="Chưa có HĐ '+(kind==='sold'?'bán mới':kind==='expected'?'Online dự kiến màu xanh':'Online')+' trong ngày"':'')+'>'+value+'</td>';
 const kinds=metricKinds(current.metric);
 if(mode==='day')return kinds.map(kind=>cell(kind,p[kind][idx]||0,!!p.acc)).join('')+cell('expected',p.expected[idx]||0,!!p.acc);
 return days.map((day,i)=>{const warn=!!p.acc&&(current.m+'-'+String(day).padStart(2,'0')<=reportDay());return kinds.map(kind=>cell(kind,p[kind][i]||0,warn)).join('')}).join('');
}
function kpi(title,val,cl=''){return `<div class="dp-kpi ${cl}"><small>${esc(title)}</small><strong>${esc(val)}</strong></div>`}
function visibleContracts(records){return records.filter(row=>window.IBB5_ROLE?.canView(row)??false);}
function renderContracts(v){
 const container=el('dpContractDetails');el('dpReportContent').classList.toggle('dp-day-layout',v.mode==='day');container.hidden=v.mode!=='day';
 if(v.mode!=='day'){container.innerHTML='';return;}
 const date=value=>value?value.split('-').reverse().join('/'):'—';
 const lists=[{key:'sold',title:'HĐ đã lên',rows:v.contracts.filter(row=>row.created===v.day)},{key:'online',title:'HĐ đã Online',rows:v.contracts.filter(row=>row.date===v.day)}].filter(list=>metricKinds(v.metric).includes(list.key));
 container.classList.toggle('dp-single-kind',lists.length===1);
 container.innerHTML=lists.map(list=>{const visible=visibleContracts(list.rows).sort((a,b)=>norm(a.staff).localeCompare(norm(b.staff))||String(a.id).localeCompare(String(b.id)));
 return '<section class="dp-contract-card dp-contract-'+list.key+'"><div class="dp-contract-head"><h4>'+list.title+' <span>'+visible.length+' HĐ</span></h4><small>'+esc(date(v.day))+(visible.length!==list.rows.length?' · Hiển thị '+visible.length+'/'+list.rows.length+' HĐ theo quyền tài khoản':'')+'</small></div><table><thead><tr><th>Mã HĐ / Acc</th><th>Khách hàng / Thông tin</th></tr></thead><tbody>'+visible.map(row=>'<tr data-contract-id="'+esc(String(row.id).trim().toUpperCase())+'"><td><b>'+esc(String(row.id).trim().toUpperCase())+'</b><small class="dp-contract-acc">'+esc(row.staff||'—')+'</small></td><td>'+esc(row.customer||row.customerName||row.customer_name||'—')+'<small>Ngày tạo: '+esc(date(row.created))+' · Online: '+esc(row.date?date(row.date):'Chưa Online')+'</small></td></tr>').join('')+(visible.length?'':'<tr><td colspan="2" class="dp-contract-empty">Không có hợp đồng phù hợp trong phạm vi tài khoản.</td></tr>')+'</tbody></table></section>';
 }).join('');
}
function render(){
 const v=calculate();current=v;const {m,day,mode,team,search,days,rows,metric}=v,kinds=metricKinds(metric);
 root.classList.toggle('dp-single-metric',metric!=='both');root.classList.toggle('dp-single-day',metric!=='both'&&mode==='day');
 el('dpDateWrap').style.display=mode==='day'?'':'none';
 const idx=+day.slice(-2)-1,which=mode==='day'?[idx]:days.map((_,i)=>i);
 const sum=(p,k)=>which.reduce((n,i)=>n+(p[k][i]||0),0);
 const sold=rows.reduce((n,p)=>n+sum(p,'sold'),0),on=rows.reduce((n,p)=>n+sum(p,'online'),0),active=rows.filter(p=>sum(p,'sold')>0).length,activeOnline=rows.filter(p=>sum(p,'online')>0).length;
 const period=mode==='day'?day.split('-').reverse().join('/'):'tháng '+m.slice(5)+'/'+m.slice(0,4);
 const high=days.map((n,i)=>({n,val:rows.reduce((s,p)=>s+p.online[i],0)})).reduce((a,b)=>b.val>a.val?b:a,{n:1,val:0});
 el('dpKpis').innerHTML=kpi('HĐ bán mới · '+period,fmt(sold)+' HĐ','sold')+kpi('HĐ Online · '+period,fmt(on)+' HĐ','online')+kpi(mode==='day'?'Nhân sự có bán mới':'Ngày Online cao nhất',mode==='day'?active+' NV':'Ngày '+high.n+' · '+high.val+' HĐ',mode==='day'?'staff-sold':'')+kpi('Nhân sự có HĐ Online',activeOnline+' NV','staff-online');
 if(metric!=='both'){
  const isSold=metric==='sold',peak=days.map((n,i)=>({n,val:rows.reduce((s,p)=>s+p[metric][i],0)})).reduce((a,b)=>b.val>a.val?b:a,{n:1,val:0});
  el('dpKpis').innerHTML=kpi((isSold?'HĐ bán mới':'HĐ Online')+' · '+period,fmt(isSold?sold:on)+' HĐ',metric)+kpi(isSold?'Nhân sự có bán mới':'Nhân sự có HĐ Online',(isSold?active:activeOnline)+' NV',isSold?'staff-sold':'staff-online')+(mode==='month'?kpi(isSold?'Ngày bán cao nhất':'Ngày Online cao nhất','Ngày '+peak.n+' · '+peak.val+' HĐ'):'');
 }
 root.querySelector('.dp-legend .dp-orange').closest('span').hidden=metric==='online';root.querySelector('.dp-legend .dp-blue').closest('span').hidden=metric==='sold';
 el('dpScope').textContent=(team?'Bầy '+team:'Toàn phòng')+(search?' · đang lọc nhân sự':'')+' · '+period+' · '+(metric==='both'?'Bán & Online':metric==='sold'?'Chỉ HĐ bán':'Chỉ HĐ Online');
 // Only the Acc column is fixed; daily columns scroll horizontally.
 el('dpTableHead').innerHTML='<tr><th class="dp-staff" rowspan="2">Mã Acc</th>'+
  (mode==='day'?`<th colspan="${kinds.length+1}">${metric==='both'?'NGÀY ':''}${day.split('-').reverse().join('/')}</th>`:days.map(n=>`<th colspan="${kinds.length}" title="Ngày ${String(n).padStart(2,'0')}/${m.slice(5)}/${m.slice(0,4)}">${metric==='both'?'Ngày '+String(n).padStart(2,'0'):String(n).padStart(2,'0')+'/'+m.slice(5)}</th>`).join(''))+'</tr><tr>'+
  (mode==='day'?kinds.map(kind=>'<th>'+metricLabel(kind)+'</th>').join('')+'<th class="dp-expected-header" title="Chỉ đếm HĐ màu xanh còn theo dõi, không tính HĐ đỏ quá hẹn">Online dự kiến còn lại</th>':days.map(()=>kinds.map(kind=>'<th>'+metricLabel(kind)+'</th>').join('')).join(''))+'</tr>';
 let body='';const person=p=>`<td class="dp-staff dp-staff-acc-only"><strong>${esc(p.acc||p.name)}</strong></td>`;
 for(const t of team?[team]:['1','2','3']){
  const members=rows.filter(p=>p.team===t);for(const p of members)body+='<tr>'+person(p)+rowHtml(p,mode,idx,days)+'</tr>';
  body+=`<tr class="dp-subtotal"><td class="dp-staff">TỔNG BẦY ${t}</td>`+rowHtml(total(members,days),mode,idx,days)+'</tr>';
 }
 body+=`<tr class="dp-grand"><td class="dp-staff">${team?'TỔNG BẦY '+team:'TỔNG PHÒNG'} (${rows.length} NS)</td>`+rowHtml(total(rows,days),mode,idx,days)+'</tr>';
 el('dpTableBody').innerHTML=body;renderContracts(v);
 // VISUAL ONLY: explicit column grid prevents browser/zoom from stretching the pinned Mã Acc column.
 const baseDay=mode==='day'?(metric==='both'?70:110):(metric==='both'?50:64),cols=mode==='day'?kinds.length+1:days.length*kinds.length,tableW=146+cols*baseDay;
 el('dpColGroup').innerHTML=mode==='day'?'<col style="width:42%">'+Array(cols).fill('<col style="width:'+(58/cols)+'%">').join(''):'<col style="width:146px">'+Array(cols).fill('<col style="width:'+baseDay+'px">').join('');
 el('dpTable').style.width=mode==='day'?'100%':tableW+'px'; el('dpTable').style.minWidth=mode==='day'?'0':tableW+'px';
 el('dpNote').textContent='Cố định cột Mã Acc khi kéo ngang · Cấu trúc Bầy và danh sách nhân sự trùng bảng Hiệu suất nhân sự · Mỗi mã HĐ NET chỉ tính một lần · '+(mode==='day'?'Ngày '+period:'Đủ '+days.length+' ngày trong tháng')+' · Chủ nhật vẫn ghi nhận số bán và Online thực tế.';
}
function exportCSV(){const v=current;const {m,day,mode,team,days,rows,metric}=v;if(!rows)return;const kinds=metricKinds(metric);
 const table=[mode==='day'?['Bầy','Nhân sự','Mã Acc','Ngày',...kinds.map(kind=>kind==='sold'?'Bán mới':metricLabel(kind)),...kinds.map(kind=>kind==='sold'?'Mã HĐ đã lên':'Mã HĐ đã Online'),'Online dự kiến còn lại','Mã HĐ Online dự kiến còn lại']:['Bầy','Nhân sự','Mã Acc',...days.flatMap(d=>kinds.map(kind=>d+' '+metricLabel(kind)))]];
 function push(team,name,acc,r){const idx=+day.slice(-2)-1;table.push(mode==='day'?[team,name,acc,day,...kinds.map(kind=>r[kind][idx]||0),...kinds.map(kind=>acc?visibleContracts(kind==='expected'?(v.expectedContracts[day]||[]):v.contracts).filter(row=>norm(row.staff)===norm(acc)&&(kind==='expected'||row[kind==='sold'?'created':'date']===day)).map(row=>String(row.id).trim().toUpperCase()).join(' | '):''),r.expected[idx]||0,acc?visibleContracts(v.expectedContracts[day]||[]).filter(row=>norm(row.staff)===norm(acc)).map(row=>String(row.id).trim().toUpperCase()).join(' | '):'']:[team,name,acc,...days.flatMap((_,i)=>kinds.map(kind=>r[kind][i]||0))]);}
 for(const t of team?[team]:['1','2','3']){const people=rows.filter(p=>p.team===t);people.forEach(p=>push('Bầy '+t,p.name,p.acc,p));push('Bầy '+t,'TỔNG BẦY '+t,'',total(people,days));}
 push('Tổng',team?'TỔNG BẦY '+team:'TỔNG PHÒNG','',total(rows,days));
 const csv='\ufeff'+table.map(row=>row.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='IBB5_Ban_Online_'+(mode==='day'?day:m)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
fromReportDate();render();
el('dpMonth').addEventListener('change',()=>{const m=el('dpMonth').value;if(!m)return;el('dpDay').min=m+'-01';el('dpDay').max=monthEnd(m);el('dpDay').value=monthEnd(m);render()});
['dpDay','dpView','dpTeam','dpMetric','room'].forEach(id=>el(id)?.addEventListener('change',render));
el('dpSearch')?.addEventListener('input',render);
el('to')?.addEventListener('change',()=>{fromReportDate();render()});
el('dpExport').addEventListener('click',exportCSV);
window.addEventListener('storage',render);
['pendAsOf'].forEach(id=>el(id)?.addEventListener('change',render));
['ibb5-shared-updated','ibb5-snapshot-updated'].forEach(event=>document.addEventListener(event,()=>queueMicrotask(render)));
window.addEventListener('focus',render);
setInterval(()=>{if(!document.hidden&&el('performance').classList.contains('page-active'))render();},30000);
window.IBB5_RENDER_DAILY_PERFORMANCE=render;
})();


// ---- Original script 17 id="ibbc-report-script" ----

/* HĐ hủy: count terminated NET source contracts, grouped by NET creation month. */
(()=>{'use strict';
const $=id=>document.getElementById(id),root=$('cancelled');if(!root)return;
const storeKey='ibb5_pending_followup_v1';
const norm=s=>String(s??'').trim().toLocaleLowerCase('vi-VN');
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const whole=n=>Number(n||0).toLocaleString('vi-VN');
const datestr=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(s);
const ORDER=['dng.vypv','dng.oanhlth3','dng.chuonghm','dng.nguyentp10','dng.trinp','dng.dathx4','dng.hoantt','dng.nhannt137','dng.namnh170','dng.hoantb6','dng.manlm3','dng.tienna2','dng.hannvn','dng.bachnd7','dng.doanlt4','dng.lanmh2','dng.datbth'];
let current=null;
const monthInputs=[...root.querySelectorAll('#ibbcMonth input[type="checkbox"]')];
const selectedMonths=()=>monthInputs.filter(input=>input.checked).map(input=>Number(input.value));
function selectMonths(months){monthInputs.forEach(input=>{input.checked=months.includes(Number(input.value));});}
function monthSummary(){const months=selectedMonths();$('ibbcMonthSummary').textContent=months.length===12?'Cả năm':months.length<=3?'Tháng '+months.join(', '):'Đã chọn '+months.length+' tháng';$('ibbcMonthSummary').title='Tháng '+months.join(', ');monthInputs.forEach(input=>{input.disabled=months.length===1&&input.checked;});}

function netRows(){return cancellationReportRows(dashboardData(),window.IBB5_CANCELLED_NET).filter(includeInDashboardReports);}
function roster(){return PERSONNEL.slice().filter(p=>p.acc).sort((a,b)=>{
  const ta=Number(a.team)||99,tb=Number(b.team)||99;if(ta!==tb)return ta-tb;
  const ia=ORDER.indexOf(norm(a.acc)),ib=ORDER.indexOf(norm(b.acc));return (ia<0?999:ia)-(ib<0?999:ib);
});}
function getYears(){const years=new Set([new Date().getFullYear(),Number(($('to')?.value||reportDay().slice(0,7)).slice(0,4))]);for(const x of netRows()){const y=Number((x.created||'').slice(0,4));if(y>=2020&&y<=2100)years.add(y)}return [...years].sort((a,b)=>b-a)}
function refreshYears(){const e=$('ibbcYear'),old=e.value,ys=getYears();e.innerHTML=ys.map(y=>`<option value="${y}">${y}</option>`).join('');const follow=Number(($('to')?.value||'').slice(0,4));e.value=ys.includes(Number(old))?old:ys.includes(follow)?String(follow):String(ys[0]);}
function build(){const year=Number($('ibbcYear').value),team=$('ibbcTeam').value,months=selectedMonths(),month=months.length===1?months[0]:null,all=netRows(),people=roster(),allMap=new Map(people.map(p=>[norm(p.acc),p]));
 const visible=people.filter(p=>!team||String(p.team)===team);
 const rows=new Map(visible.map(p=>[norm(p.acc),{acc:p.acc,team:String(p.team),sold:Array(12).fill(0),cancel:Array(12).fill(0)}]));
 const notMapped={acc:'KHÔNG KHỚP MÃ ACC',team:'?',sold:Array(12).fill(0),cancel:Array(12).fill(0)};
 let invalidMonth=0,unmatched=0,yearCancellations=0;
 for(const r of all){const cancelled=isTerminatedNetContract(r),acc=norm(r.staff),p=allMap.get(acc);
  if(!datestr(r.created)){if(cancelled)invalidMonth++;continue;}
  if(Number(r.created.slice(0,4))!==year)continue;
  const ix=Number(r.created.slice(5,7))-1;if(ix<0||ix>=12||!months.includes(ix+1))continue;
  if(team && String(p?.team)!==team)continue;
  const entry=rows.get(acc)||(!team?notMapped:null);if(!entry)continue;
  if(!p)unmatched++;
  entry.sold[ix]++;
  if(cancelled){entry.cancel[ix]++;yearCancellations++;}
 }
 return {year,team,month,months,annual:months.length===12,totalLabel:months.length===12?'Tổng năm':'Tổng các tháng chọn',columns:months.map(month=>month-1),rows,visible,notMapped,unmatched,invalidMonth,yearCancellations};
}
function aggregated(rs){return {sold:Array.from({length:12},(_,i)=>rs.reduce((s,x)=>s+x.sold[i],0)),cancel:Array.from({length:12},(_,i)=>rs.reduce((s,x)=>s+x.cancel[i],0))};}
const cancelledDetails=installCancelledContractDetails({getRows:netRows,getPeople:roster,canView:row=>window.IBB5_ROLE?.canView(row)??false,getNotes:()=>window.IBB5_PENDING_NOTES||{}});
const nsum=arr=>arr.reduce((s,x)=>s+x,0);
const rate=(n,d)=>d>0?formatPercent(n/d*100):'—';
const fmtValue=(r,i,kind)=>kind==='count'?whole(r.cancel[i]):rate(r.cancel[i],r.sold[i]);
const fmtTotal=(r,kind)=>kind==='count'?whole(nsum(r.cancel)):rate(nsum(r.cancel),nsum(r.sold));
function renderOne(kind,v){
  const head=$(kind==='count'?'ibbcCountHead':'ibbcRateHead'),body=$(kind==='count'?'ibbcCountBody':'ibbcRateBody');
  root.classList.toggle('ibbc-month-view',v.months.length<=3);root.style.setProperty('--ibbc-month-columns',v.columns.length);
  head.innerHTML='<tr><th class="ibbc-team-head" rowspan="2">Bầy</th><th class="ibbc-acc-head" rowspan="2">Mã Acc</th><th class="ibbc-superhead" colspan="'+v.columns.length+'">'+(kind==='count'?'Số lượng HĐ Hủy':'Tỷ lệ HĐ Hủy')+' · '+(!v.annual?'Tháng '+v.months.join(', ')+'/':'')+v.year+'</th>'+(v.columns.length>1?'<th rowspan="2" class="ibbc-total">'+v.totalLabel+'</th>':'')+'</tr><tr>'+v.columns.map(i=>`<th class="ibbc-month">Tháng ${i+1}</th>`).join('')+'</tr>';
  const groupNums=v.team?[v.team]:['1','2','3'];let html='',exportRows=[];
  const vrow=(r,scope={})=>{const value=(month,label)=>kind==='count'?`<button type="button" class="ibbc-count-link" data-ibbc-month="${month}" data-ibbc-acc="${safe(scope.acc||'')}" data-ibbc-team="${safe(scope.team||v.team||'')}" aria-label="Xem ${label} HĐ hủy">${label}</button>`:label;return v.columns.map(i=>`<td class="ibbc-month ${kind==='count'&&r.cancel[i]?'ibbc-cancel-val':''}">${value(i+1,fmtValue(r,i,kind))}</td>`).join('')+(v.columns.length>1?`<td class="ibbc-total">${value('all',fmtTotal(r,kind))}</td>`:'');};
  const exportRow=(t,acc,r)=>{exportRows.push([t,acc,...v.columns.map(i=>fmtValue(r,i,kind)),...(v.columns.length>1?[fmtTotal(r,kind)]:[])]);};
  for(const t of groupNums){const people=v.visible.filter(p=>String(p.team)===t),rr=people.map(p=>v.rows.get(norm(p.acc))).filter(Boolean),sum=aggregated(rr);
    people.forEach((p,i)=>{const r=v.rows.get(norm(p.acc));html+=`<tr>${i===0?`<td class="ibbc-team" rowspan="${people.length}">Bầy ${safe(t)}</td>`:''}<td class="ibbc-acc">${safe(p.acc)}</td>${vrow(r,{acc:p.acc})}</tr>`;exportRow('Bầy '+t,p.acc,r)});
    html+=`<tr class="ibbc-subtotal"><td class="ibbc-merged" colspan="2">TỔNG BẦY ${safe(t)}</td>${vrow(sum,{team:t})}</tr>`;exportRow('Bầy '+t,'TỔNG BẦY '+t,sum);
  }
  // Bỏ dòng "CHƯA KHỚP ACC" ở cả 2 bảng và file CSV.
  // Vẫn giữ bản ghi chưa khớp trong tổng phòng để không thay đổi số liệu/công thức.
  const totals=aggregated([...v.rows.values(),...(!v.team?[v.notMapped]:[])]);
  html+=`<tr class="ibbc-grand"><td colspan="2" class="ibbc-merged">${v.team?'TỔNG BẦY '+v.team:'TỔNG PHÒNG'}</td>${vrow(totals)}</tr>`;
  exportRow(v.team?'Bầy '+v.team:'Toàn phòng',v.team?'TỔNG BẦY '+v.team:'TỔNG PHÒNG',totals);
  body.innerHTML=html;return {totals,exportRows};
}
function render(){if(!$('ibbcYear')?.value)return;const v=build();
  const count=renderOne('count',v),rateTab=renderOne('rate',v),total=count.totals;
  monthSummary();const period=v.annual?'năm '+v.year:'tháng '+v.months.join(', ')+'/'+v.year;
  $('ibbcCountLabel').textContent='HĐ hủy trong '+period;$('ibbcNetLabel').textContent='Tổng HĐ NET tạo trong '+period;$('ibbcRateNote').textContent='HĐ hủy / HĐ NET tạo trong '+period;
  $('ibbcCount').textContent=whole(nsum(total.cancel));$('ibbcNet').textContent=whole(nsum(total.sold));$('ibbcRate').textContent=rate(nsum(total.cancel),nsum(total.sold));
  $('ibbcStaff').textContent=whole([...v.rows.values()].filter(x=>nsum(x.cancel)>0).length);
  let warning=[];if(v.invalidMonth)warning.push(whole(v.invalidMonth)+' HĐ có tình trạng Đã chấm dứt hợp đồng nhưng thiếu Ngày tạo hợp lệ nên chưa thể phân tháng');
  if(v.unmatched&&!v.team)warning.push(whole(v.unmatched)+' HĐ NET có mã Acc chưa nằm trong danh sách nhân sự; vẫn được tính vào TỔNG PHÒNG nhưng không hiển thị thành dòng riêng');
  $('ibbcMissing').hidden=!warning.length;$('ibbcMissing').textContent=warning.join(' · ');
  current={...v,countRows:count.exportRows,rateRows:rateTab.exportRows};
  cancelledDetails.refresh();
}
function exportFile(kind){if(!current)return;const rows=kind==='count'?current.countRows:current.rateRows,heading=['Bầy','Mã Acc',...current.columns.map(i=>'Tháng '+(i+1)),...(current.columns.length>1?[current.totalLabel]:[])];
const csv='\ufeff'+[heading,...rows].map(arr=>arr.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='IBB5_HD_Huy_'+(kind==='count'?'So_Luong_':'Ty_Le_')+current.year+(!current.annual?'_Thang_'+current.months.join('-'):'')+(current.team?'_Bay_'+current.team:'')+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function followMonth(){const value=$('to').value||reportDay();refreshYears();$('ibbcYear').value=value.slice(0,4);selectMonths([Number(value.slice(5,7))]);render();}
followMonth();$('to').addEventListener('change',followMonth);
$('ibbcMonth').addEventListener('toggle',()=>{if(!$('ibbcMonth').open)return;const menu=root.querySelector('.ibbc-month-options');menu.style.transform='';const bounds=menu.getBoundingClientRect(),shift=bounds.left<8?8-bounds.left:bounds.right>innerWidth-8?innerWidth-8-bounds.right:0;menu.style.transform='translateX('+shift+'px)';});
$('ibbcMonth').addEventListener('change',render);$('ibbcAllMonths').onclick=()=>{selectMonths(Array.from({length:12},(_,i)=>i+1));render();};$('ibbcTrackingMonth').onclick=followMonth;
document.addEventListener('click',event=>{if(!$('ibbcMonth').contains(event.target))$('ibbcMonth').open=false;});$('ibbcMonth').addEventListener('keydown',event=>{if(event.key==='Escape'){$('ibbcMonth').open=false;$('ibbcMonth').querySelector('summary').focus();}});
['ibbcYear','ibbcTeam'].forEach(id=>$(id).addEventListener('change',render));
$('ibbcRefresh').addEventListener('click',render);
root.querySelectorAll('[data-ibbc-export]').forEach(b=>b.addEventListener('click',()=>exportFile(b.dataset.ibbcExport)));
root.addEventListener('click',event=>{const button=event.target.closest('[data-ibbc-month]');if(!button||!current)return;cancelledDetails.open({year:current.year,months:button.dataset.ibbcMonth==='all'?current.months:[Number(button.dataset.ibbcMonth)],acc:button.dataset.ibbcAcc,team:button.dataset.ibbcTeam});});
document.addEventListener('ibb5-shared-updated',render);
// Same-page save in HD Ton updates localStorage before this document-level click listener runs.
document.addEventListener('click',e=>{if(e.target.closest('#pendRows .p-save'))render()});
window.addEventListener('storage',e=>{if(!e.key||e.key===storeKey||e.key==='ibb5_three_source_snapshot_v1')render()});
document.addEventListener('click',e=>{if(e.target.closest('a[href="#cancelled"]')){refreshYears();render();}});
window.IBB5_RENDER_CANCELLED_REPORT=render;
})();


installContactDirectory(CONTACT_DATA);

// Every device starts on today's Vietnamese calendar date, independent of data age.
for(const id of ['from','to','ckMonth','anaMonth','anaDay','pendAsOf','pendDailyDate','psDay','dpMonth','dpDay']){const input=document.getElementById(id);if(!input)continue;input.value=input.type==='month'?reportDay().slice(0,7):id==='from'?reportDay().slice(0,7)+'-01':reportDay();input.dispatchEvent(new Event('change',{bubbles:true}));}
document.addEventListener('ibb5-shared-updated',()=>{commitDB=window.IBB5_SHARED_STATE.commitments;update();window.dispatchEvent(new Event('storage'));});
window.IBB5_MONTHLY_TARGET=(month,acc)=>getCommit(month,'__ALL__').staff[acc]??null;
export function showDailyEncouragement(profile,noel=true){
 const person=PERSONNEL.find(person=>String(person.acc).trim().toLowerCase()===String(profile?.acc||'').trim().toLowerCase());
 if(showNewYearGreeting(reportDay(),profile?.acc,person?.name||profile?.full_name||profile?.acc))return true;
 if(noel&&showNoelGreeting(reportDay(),person?.name||profile?.full_name||profile?.acc,()=>showDailyEncouragement(profile,false)))return true;
 if(person){const day=reportDay();return showStaffEncouragement({profile,name:person.name,data:operationalData(),day,notes:IBB_CALC.notes(),target:getCommit(day.slice(0,7),'__ALL__').staff[person.acc]??null});}
 return false;
}
export function getContractNotificationContext(){return {rows:dashboardData(),notes:IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false,asOf:reportDay(),netUpdatedAt:latestNetUpdate(window.IBB5_IMPORT_META)};}
export function openPendingContract(id){
 const row=dashboardData().find(row=>row.type==='Internet'&&row.id===id);if(!row||!(window.IBB5_ROLE?.canView(row)??false))return false;
 document.dispatchEvent(new CustomEvent('ibb5-open-pending-contract',{detail:{id}}));return true;
}

renderQuoteBuilder(document.getElementById('pricing'),window.IBB5_CURRENT_PROFILE);
let salesPlaybookLoad;
function loadSalesPlaybook(){
 if(location.hash!=='#scripts'||salesPlaybookLoad)return;
 const root=document.getElementById('scripts');
 root.innerHTML='<p class="note" role="status">Đang mở sổ tay kịch bản…</p>';
 salesPlaybookLoad=import('./salesPlaybook.js').then(({renderSalesPlaybook})=>renderSalesPlaybook(root)).catch(()=>{
  salesPlaybookLoad=null;root.innerHTML='<p class="note" role="status">Chưa tải được kịch bản. Anh kiểm tra kết nối rồi thử lại nhé.</p><button type="button">Thử lại</button>';root.querySelector('button').onclick=loadSalesPlaybook;
 });
}
window.addEventListener('hashchange',loadSalesPlaybook);window.addEventListener('popstate',loadSalesPlaybook);
// Sidebar navigation uses pushState, which does not emit hashchange.
document.querySelectorAll('.sidebar .nav a[href="#scripts"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadSalesPlaybook)));
loadSalesPlaybook();

let regulationsLoading;
function loadRegulations(){
 if(location.hash!=='#regulations'||regulationsLoading)return;
 regulationsLoading=import('./regulations.js').then(({renderRegulations})=>renderRegulations(document.getElementById('regulations'))).catch(()=>{regulationsLoading=null;document.getElementById('regulations').textContent='Chưa mở được quy trình. Anh tải lại trang để thử lại.';});
}
window.addEventListener('hashchange',loadRegulations);window.addEventListener('popstate',loadRegulations);
document.querySelectorAll('.sidebar .nav a[href="#regulations"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadRegulations)));
loadRegulations();

renderWeeklyReports(document.getElementById('weeklyReportsRoot'), {getData:()=>dashboardData().map(row=>row.type==='Truyền hình'&&row.vvip==null?{...row,vvip:IBB_TV_META[row.id]?.vvip===true}:row),getNotes:()=>IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false});

installDashboardAssistant({getData:()=>dashboardData().map(row=>row.type==='Truyền hình'&&row.vvip==null?{...row,vvip:IBB_TV_META[row.id]?.vvip===true}:row),getNotes:()=>IBB_CALC.notes(),canView:row=>window.IBB5_ROLE?.canView(row)??false,getProfile:()=>window.IBB5_CURRENT_PROFILE,getCommitments:()=>window.IBB5_SHARED_STATE?.commitments||commitDB,getMorningBriefInput:asOf=>window.IBB5_MORNING_BRIEF_INPUT(asOf)});

installRemainingSchedule({after:document.getElementById('pendRows').closest('.pending-box'),getData:dashboardData,getNotes:()=>IBB_CALC.notes(),canView:()=>!!window.IBB5_CURRENT_PROFILE});

if(document.getElementById('digitalWorker'))renderDigitalWorker(document.getElementById('digitalWorker'),window.IBB5_CURRENT_PROFILE||{});

if(document.getElementById('channels'))renderGrowth(document.getElementById('channels'),window.IBB5_CURRENT_PROFILE||{});

renderProspects(document.getElementById('prospects'),window.IBB5_CURRENT_PROFILE||{});

renderDailyCommitments(document.getElementById('dailyCommitments'));

installMetricProgress();

installTableZoom();

let channelDocumentsLoading;
function loadChannelDocuments(){
 if(location.hash!=='#channelDocuments'||channelDocumentsLoading)return;
 const root=document.getElementById('channelDocuments');
 channelDocumentsLoading=import('./channelDocuments.js').then(({renderChannelDocuments})=>renderChannelDocuments(root)).catch(()=>{channelDocumentsLoading=null;root.textContent='Chưa mở được tài liệu. Anh/chị tải lại trang để thử lại.';});
}
window.addEventListener('hashchange',loadChannelDocuments);window.addEventListener('popstate',loadChannelDocuments);
document.querySelectorAll('.sidebar .nav a[href="#channelDocuments"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadChannelDocuments)));
loadChannelDocuments();

let mailTemplatesLoading;
function loadMailTemplates(){
 if(location.hash!=='#mail'||mailTemplatesLoading)return;
 const root=document.getElementById('mail');
 mailTemplatesLoading=import('./mailTemplates.js').then(({renderMailTemplates})=>renderMailTemplates(root,{profile:window.IBB5_CURRENT_PROFILE||{},contacts:CONTACT_DATA})).catch(()=>{mailTemplatesLoading=null;root.textContent='Chưa tải được mẫu email. Anh/chị tải lại trang để thử lại.';});
}
window.addEventListener('hashchange',loadMailTemplates);window.addEventListener('popstate',loadMailTemplates);
document.querySelectorAll('.sidebar .nav a[href="#mail"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadMailTemplates)));
loadMailTemplates();

let materialsLoading;
function loadMaterials(){
 if(location.hash!=='#materials'||materialsLoading)return;
 const root=document.getElementById('materials');
 materialsLoading=import('./materials.js').then(({renderMaterials})=>renderMaterials(root,window.IBB5_CURRENT_PROFILE||{})).catch(()=>{materialsLoading=null;root.textContent='Chưa mở được vật phẩm. Anh/chị tải lại trang để thử lại.';});
}
window.addEventListener('hashchange',loadMaterials);window.addEventListener('popstate',loadMaterials);
document.querySelectorAll('.sidebar .nav a[href="#materials"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadMaterials)));
loadMaterials();

// Kho kịch bản IBB5 (menu chính): TP soạn, nhân viên xem/sao chép; CTV không có mục này
let scriptLibraryLoading;
function loadScriptLibrary(){
 if(location.hash!=='#scriptLibrary'||scriptLibraryLoading)return;
 const root=document.getElementById('scriptLibrary');if(!root)return;
 scriptLibraryLoading=import('./scriptLibrary.js').then(({installScriptLibrary})=>installScriptLibrary(root,s=>root.append(s))).catch(()=>{scriptLibraryLoading=null;root.textContent='Chưa mở được Kho kịch bản. Anh/chị tải lại trang để thử lại.';});
}
window.addEventListener('hashchange',loadScriptLibrary);window.addEventListener('popstate',loadScriptLibrary);
document.querySelectorAll('.sidebar .nav a[href="#scriptLibrary"]').forEach(link=>link.addEventListener('click',()=>queueMicrotask(loadScriptLibrary)));
loadScriptLibrary();

