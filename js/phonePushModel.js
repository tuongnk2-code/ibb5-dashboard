import {canSeeReport,reportDay} from './dailyReportModel.js';
import {contractAlerts} from './contractAlertModel.js';
import {unreadContractAlerts} from './contractAlertReadModel.js';
import {briefTimeFor} from './morningBriefModel.js';
import {STAFF_ROSTER} from './staffRoster.js';
const BRIEF_BODY={manager:'Bản tin toàn phòng đã sẵn sàng: kết quả hôm qua, nhân sự cần kèm và việc trọng tâm hôm nay. Bấm để xem.',lead:'Bản tin của bầy đã sẵn sàng: kết quả hôm qua và việc trọng tâm của bầy hôm nay. Bấm để xem.',staff:'Bản tin của bạn đã sẵn sàng: kết quả hôm qua và việc trọng tâm hôm nay. Bấm để xem.'};
// Bản tin sáng: mỗi thiết bị một thông báo/ngày, từ giờ bản tin (TP 08:45, TB/NV 07:45) tới trước 12:00, gửi cả Chủ nhật; không gửi CTV.
// Nội dung không chứa số liệu hay tên khách hàng vì hiện trên màn hình khóa.
export function morningBriefPushDecision(subscription,person,now=Date.now()){
 if(!person||!['manager','lead','staff'].includes(person.role))return null;
 if(person.role!=='manager'&&!STAFF_ROSTER.some(s=>norm(s.acc)===norm(person.acc)))return null;
 const date=new Date(now),today=reportDay(date);
 if(subscription.last_brief_day===today)return null;
 const hm=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 if(hm<briefTimeFor(person.role)||hm>='12:00')return null;
 return {payload:{title:'IBB5 · Bản tin sáng',body:BRIEF_BODY[person.role],kind:'brief'},update:{last_brief_day:today}};
}
const norm=value=>String(value||'').trim().toLowerCase();
export function scopedContractAlerts(profile,state,now=Date.now()){
 return contractAlerts({...state,now,asOf:reportDay(new Date(now)),canView:row=>canSeeReport(profile,{id:norm(profile.acc)&&norm(profile.acc)===norm(row.staff)?profile.id:'other',acc:row.staff,role:'staff'})});
}
export function phoneAlertState(profile,state,now=Date.now(),reads={}){
 const alerts=unreadContractAlerts(scopedContractAlerts(profile,state,now),state.notes,reads);
 return {count:alerts.total,signature:JSON.stringify(Object.entries(alerts.groups).map(([kind,rows])=>[kind,rows.map(r=>r.id).sort()]))};
}
export function phonePushDecision(subscription,{alerts,unread=0,tasks=0,ccs=0,latest=null,now=Date.now()}){
 const today=reportDay(new Date(now)),hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',hourCycle:'h23'}).format(new Date(now)));
 const test=subscription.test_requested_at&&Date.parse(subscription.test_requested_at)>Date.parse(subscription.test_delivered_at||'1970-01-01');
 const comment=latest&&Date.parse(latest)>Date.parse(subscription.last_comment_at);
 const businessHours=hour>=8&&hour<20;
 const alert=businessHours&&alerts.count>0&&(alerts.signature!==subscription.last_alert_signature||subscription.last_alert_day!==today)&&(!subscription.last_alert_sent_at||now-Date.parse(subscription.last_alert_sent_at)>=30*60000);
 if(!test&&!comment&&!alert)return null;
 const badge=unread+tasks+ccs+alerts.count;
 return {payload:{title:test?'IBB5 · Thông báo thử':'IBB5 · Thông báo mới',body:test?'Thông báo điện thoại đã hoạt động trên thiết bị này.':(tasks?tasks+' việc mới được giao. ':'')+(ccs?ccs+' việc Cc để nắm thông tin. ':'')+(unread?unread+' phản hồi chưa đọc. ':'')+(alerts.count?alerts.count+' HĐ cần xử lý. ':'')+'Mở IBB5 để xem chi tiết.',badge,kind:test?'test':'summary'},update:{...(comment?{last_comment_at:latest}:{}),...(test?{test_delivered_at:subscription.test_requested_at}:{}),...((alert||test||comment)?{last_alert_signature:alerts.signature,last_alert_day:today,last_alert_sent_at:new Date(now).toISOString(),alert_count:alerts.count}:{})}};
}

export function viewedContractHistory(profile,state,reads){
 const rows=new Map((state.rows||[]).filter(row=>row.type==='Internet').map(row=>[row.id,row]));
 return reads.flatMap(read=>{const row=rows.get(read.contract_id);if(!row||!canSeeReport(profile,{id:norm(profile.acc)&&norm(profile.acc)===norm(row.staff)?profile.id:'other',acc:row.staff,role:'staff'}))return [];let kinds=[];try{kinds=Object.keys(JSON.parse(read.signature).kinds||{});}catch{}return [{contract_id:read.contract_id,staff:row.staff||'',customer:row.customer||'',viewed_at:read.viewed_at,kinds}];}).sort((a,b)=>Date.parse(b.viewed_at)-Date.parse(a.viewed_at)).slice(0,100);
}
