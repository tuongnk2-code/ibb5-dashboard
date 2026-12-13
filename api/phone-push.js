import {requireProfile} from './_supabaseAdmin.js';
import {validatePushSubscription,validPushEndpoint} from '../js/pushSubscriptionModel.js';
const check=result=>{if(result.error)throw result.error;return result.data;};
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try{
  const auth=await requireProfile(req);if(auth.error)return res.status(auth.status).json({error:auth.error});const {admin,caller}=auth;
  // Chẩn đoán chỉ đọc cho Trưởng phòng: ai đã bật thông báo, bộ gửi chạy lần cuối lúc nào. Không trả khóa hay endpoint.
  if(req.method==='GET'&&req.query?.status==='devices'){
   if(caller.role!=='manager')return res.status(403).json({error:'Chỉ Trưởng phòng xem được trạng thái thiết bị.'});
   const settings=check(await admin.from('push_settings').select('lease_until').eq('singleton',true).maybeSingle());
   const subs=check(await admin.from('push_subscriptions').select('user_id,endpoint,created_at,last_sent_at,failures,next_attempt_at,test_requested_at,test_delivered_at,last_alert_sent_at'));
   const people=check(await admin.from('profiles').select('id,acc,full_name,role'));
   const host=endpoint=>{try{return new URL(endpoint).hostname.replace(/^.*?(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com)$/,'$1');}catch{return 'khác';}};
   const latest=(rows,key)=>rows.map(r=>r[key]).filter(Boolean).sort().at(-1)||null;
   const devices=people.filter(p=>p.role!=='ctv').map(p=>{const mine=subs.filter(s=>s.user_id===p.id);return {acc:p.acc||p.full_name||'Chưa gán Acc',role:p.role,devices:mine.length,services:[...new Set(mine.map(s=>host(s.endpoint)))],lastSent:latest(mine,'last_sent_at'),lastAlert:latest(mine,'last_alert_sent_at'),testRequested:latest(mine,'test_requested_at'),testDelivered:latest(mine,'test_delivered_at'),failures:Math.max(0,...mine.map(s=>s.failures)),nextAttempt:latest(mine,'next_attempt_at'),since:latest(mine,'created_at')};}).sort((a,b)=>b.devices-a.devices||String(a.acc).localeCompare(String(b.acc)));
   return res.status(200).json({workerLastRun:settings?.lease_until||null,serverTime:new Date().toISOString(),devices});
  }
  if(req.method==='GET'){const config=check(await admin.from('push_settings').select('public_key').eq('singleton',true).maybeSingle());let registered=false;if(req.query?.endpoint){if(!validPushEndpoint(req.query.endpoint))return res.status(400).json({error:'Thiết bị không hợp lệ.'});registered=!!check(await admin.from('push_subscriptions').select('id').eq('user_id',caller.id).eq('endpoint',req.query.endpoint).maybeSingle());}return res.status(200).json({enabled:!!config,publicKey:config?.public_key||null,registered});}
  if(req.method!=='POST'){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Phương thức không hỗ trợ.'});}
  const input=req.body||{};
  if(input.action==='subscribe'){
   let subscription;try{subscription=validatePushSubscription(input.subscription);}catch(error){return res.status(400).json({error:error.message});}
   const existing=check(await admin.from('push_subscriptions').select('id,user_id').eq('endpoint',subscription.endpoint).maybeSingle());
   if(existing?.user_id!==caller.id){const count=await admin.from('push_subscriptions').select('id',{count:'exact',head:true}).eq('user_id',caller.id);if(count.error)throw count.error;if(count.count>=10)return res.status(409).json({error:'Tài khoản đã bật thông báo trên 10 thiết bị. Vui lòng tắt ở thiết bị cũ trước.'});}
   const record={...subscription,user_id:caller.id};
   if(existing?.user_id!==caller.id)Object.assign(record,{created_at:new Date().toISOString(),last_comment_at:new Date().toISOString(),last_alert_signature:'',last_alert_day:null,last_alert_sent_at:null,alert_count:0,test_requested_at:null,test_delivered_at:null,failures:0,next_attempt_at:new Date().toISOString()});
   check(await admin.from('push_subscriptions').upsert(record,{onConflict:'endpoint'}));return res.status(200).json({ok:true});
  }
  if(!['unsubscribe','test'].includes(input.action)||!validPushEndpoint(input.endpoint))return res.status(400).json({error:'Yêu cầu không hợp lệ.'});
  if(input.action==='unsubscribe'){check(await admin.from('push_subscriptions').delete().eq('user_id',caller.id).eq('endpoint',input.endpoint));return res.status(200).json({ok:true});}
  const existing=check(await admin.from('push_subscriptions').select('id,test_requested_at').eq('user_id',caller.id).eq('endpoint',input.endpoint).maybeSingle());
  if(!existing)return res.status(404).json({error:'Chưa bật thông báo trên thiết bị này.'});
  if(existing.test_requested_at&&Date.now()-Date.parse(existing.test_requested_at)<60000)return res.status(429).json({error:'Anh/chị chờ một phút trước khi gửi thử tiếp.'});
  check(await admin.from('push_subscriptions').update({test_requested_at:new Date().toISOString(),next_attempt_at:new Date().toISOString()}).eq('id',existing.id).eq('user_id',caller.id));return res.status(202).json({ok:true});
 }catch(error){console.error('phone-push:',error.code||error.name);return res.status(503).json({error:'Chưa kết nối được dịch vụ thông báo điện thoại. Vui lòng thử lại.'});}
}
