import { getSession } from './auth.js';
import { reportText, reportIdentity } from './dailyReportModel.js';
import { contractAlerts, CONTRACT_ALERT_LABELS } from './contractAlertModel.js';
import { installPhonePush, updatePhoneBadge, clearDisplayedPhoneNotifications } from './phonePush.js';
import { unreadContractAlerts, mergeContractAlertReads } from './contractAlertReadModel.js';
import { installStaffTasks } from './staffTasks.js';
import './reportComments.css';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=value=>value.split('-').reverse().join('/');
const time=value=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
async function api(method,input,signal){
 const session=await getSession();if(!session?.access_token)throw Error('Phiên đăng nhập đã hết hạn.');
 const response=await fetch('/api/report-comments'+(method==='GET'?'?'+new URLSearchParams(input):''),{method,cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(input):undefined});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'Không kết nối được phần bình luận.');return result;
}
const changed=detail=>document.dispatchEvent(new CustomEvent('ibb5-report-comments-updated',{detail}));
export function mountReportComments(root,context,{onReport}={}){
 root.innerHTML='<section class="rc-thread"><h4>Bình luận & phản hồi</h4><p class="rc-note">Phản hồi được gửi vào chuông thông báo của nhân sự và người đã tham gia trao đổi.</p><div class="rc-comments" aria-live="polite"></div><p class="rc-status" role="status"></p><form><label>Nội dung bình luận<textarea maxlength="2000" rows="3" required placeholder="Nhập phản hồi hoặc hướng xử lý cụ thể…"></textarea></label><div class="rc-actions"><button type="submit">Gửi bình luận</button><button type="button" data-rc-reload>Tải lại</button></div></form></section>';
 const comments=root.querySelector('.rc-comments'),status=root.querySelector('.rc-status'),form=root.querySelector('form'),input=root.querySelector('textarea'),button=form.querySelector('[type=submit]');
 let disposed=false,busy=false,loading=false,requestId=crypto.randomUUID(),lastBody='';const controller=new AbortController();
 const notifyRead=async ids=>{if(!ids.length)return;await api('POST',{action:'read',comment_ids:ids});clearDisplayedPhoneNotifications();changed({commentIds:ids});};
 async function load(){
  if(disposed||loading)return;loading=true;status.textContent='Đang tải bình luận…';
  try{
   const result=await api('GET',context,controller.signal);if(disposed)return;
   onReport?.(result);comments.innerHTML=result.comments.map(c=>'<article><header><strong>'+esc(c.author)+'</strong><time>'+esc(time(c.created_at))+'</time></header><p>'+esc(c.body)+'</p></article>').join('')||'<p class="rc-empty">Chưa có bình luận. Anh có thể gửi phản hồi đầu tiên.</p>';
   status.textContent=result.comments.length===200?'Đang hiển thị 200 bình luận gần nhất.':'';
   notifyRead(result.comments.map(c=>c.id)).catch(()=>{if(!disposed)status.textContent='Đã tải bình luận; chưa đồng bộ được trạng thái đã đọc. Bấm Tải lại để thử lại.';});
  }catch(error){if(!disposed)status.textContent=error.message;}
  finally{loading=false;}
 }
 form.onsubmit=async event=>{
  event.preventDefault();const body=input.value.trim();if(busy||!body)return;
  if(body!==lastBody){requestId=crypto.randomUUID();lastBody=body;}
  busy=true;button.disabled=true;input.readOnly=true;status.textContent='Đang gửi…';
  try{await api('POST',{...context,action:'comment',body,request_id:requestId});if(disposed)return;input.value='';lastBody='';requestId=crypto.randomUUID();changed();await load();}
  catch(error){if(!disposed)status.textContent=error.message+' Nội dung vẫn được giữ để anh/chị thử lại.';}
  finally{busy=false;button.disabled=false;input.readOnly=false;}
 };
 root.querySelector('[data-rc-reload]').onclick=load;
 const timer=setInterval(()=>{if(!document.hidden&&!busy&&root.isConnected&&!root.closest('dialog:not([open])'))load();},20000);
 load();
 return ()=>{disposed=true;controller.abort();clearInterval(timer);};
}

export function openReportDiscussion(context){
 const dialog=document.createElement('dialog');dialog.className='rc-dialog';dialog.innerHTML='<header class="rc-dialog-head"><h3>Trao đổi báo cáo</h3><button type="button" aria-label="Đóng bình luận">Đóng</button></header><pre class="rc-report"></pre><div class="rc-mount"></div>';
 document.body.append(dialog);const previous=document.activeElement;dialog.showModal();dialog.querySelector('button').onclick=()=>dialog.close();
 const dispose=mountReportComments(dialog.querySelector('.rc-mount'),context,{onReport:({report,subject})=>{
  dialog.querySelector('h3').textContent=(context.kind==='daily'?'Báo cáo ngày':'Báo cáo thị trường')+' · '+reportIdentity(subject)+' · '+date(context.report_date);
  dialog.querySelector('.rc-report').textContent=context.kind==='daily'?reportText(subject,context.report_date,report.data):'Tham gia: '+report.data.sessions+' · Demo: '+report.data.demos+' · PTTB: '+report.data.pttb+'\nKhu vực: '+(report.data.area||'—')+'\nGhi chú: '+(report.data.note||'—');
 }});
 dialog.addEventListener('close',()=>{dispose();dialog.remove();if(previous?.isConnected)previous.focus();},{once:true});
}

export function installReportNotifications({getContractContext=()=>null,onOpenContract=()=>false}={}){
 if(document.getElementById('reportNotificationButton'))return;
 const anchor=document.getElementById('topLogoutBtn');if(!anchor)return;
 const button=document.createElement('button');button.id='reportNotificationButton';button.type='button';button.className='rc-bell';button.innerHTML='<svg class="rc-bell-icon" aria-hidden="true" viewBox="0 0 64 64"><defs><linearGradient id="rcGold" x1="0" x2="1" y2="1"><stop stop-color="#ffe874"/><stop offset=".5" stop-color="#ffc316"/><stop offset="1" stop-color="#ee8b00"/></linearGradient><linearGradient id="rcLip" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffc62e"/><stop offset="1" stop-color="#e98600"/></linearGradient></defs><path d="M27 12V9a5 5 0 0 1 10 0v3" fill="#ffbd12"/><path d="M12 45c6-7 4-17 7-24 5-13 23-13 28 0 3 7 1 17 7 24Z" fill="url(#rcGold)"/><ellipse cx="33" cy="47" rx="24" ry="9" fill="url(#rcLip)"/><ellipse cx="33" cy="49" rx="20" ry="6" fill="#794200"/><path d="M27 48a6 6 0 0 0 12 0" fill="#ffbb20"/><path d="M22 22q2-6 9-7" fill="none" stroke="#fff4b2" stroke-width="5" stroke-linecap="round" opacity=".8"/><path d="M8 28q-5 6-2 13M57 28q5 6 2 13" fill="none" stroke="#eab438" stroke-width="3" stroke-linecap="round" opacity=".55"/></svg><b hidden>0</b>';button.setAttribute('aria-label','Thông báo báo cáo');
 const dock=document.createElement('div');dock.className='ibb-floating-actions';dock.append(button);const assistant=document.getElementById('ibbAssistantLauncher');if(assistant)dock.append(assistant);document.body.append(dock);
 const dialog=document.createElement('dialog');dialog.className='rc-dialog rc-inbox';dialog.innerHTML='<header class="rc-dialog-head"><h3>Thông báo<span class="rc-title-more"> & nhắc việc</span></h3><button type="button" class="rc-close">Đóng</button></header><div class="rc-inbox-list"></div><p class="rc-status" role="status"></p><button type="button" data-rc-inbox-reload>Tải lại</button>';document.body.append(dialog);
 const list=dialog.querySelector('.rc-inbox-list'),status=dialog.querySelector('.rc-status');let notifications=[],busy=false,pendingLoad=false;const viewedComments=new Set();
 const alertsRoot=document.createElement('section');alertsRoot.className='rc-contract-alerts';list.before(alertsRoot);
 const messagesHeading=document.createElement('h4');messagesHeading.textContent='Bình luận & phản hồi';list.before(messagesHeading);
 const tabs=document.createElement('nav');tabs.className='rc-inbox-tabs';tabs.setAttribute('aria-label','Trạng thái thông báo');tabs.innerHTML='<button type="button" data-inbox-view="unread" aria-pressed="true">Chưa xem</button><button type="button" data-inbox-view="read" aria-pressed="false">Đã xem</button>';alertsRoot.before(tabs);
 const tasks=installStaffTasks({tabs,before:alertsRoot,onChange:()=>updateBadge(),getContracts:getContractContext});
 // Bản tin sáng của Trợ lý IBB5: hiện trên chuông tới khi được mở xem.
 const briefRoot=document.createElement('section');briefRoot.className='rc-morning-brief';briefRoot.hidden=true;alertsRoot.before(briefRoot);
 // Vật phẩm: phiếu ứng cần mình duyệt (Trưởng bầy/TP) và kết quả duyệt phiếu ứng của mình.
 const materialsRoot=document.createElement('section');materialsRoot.className='rc-materials';materialsRoot.hidden=true;alertsRoot.before(materialsRoot);let materialItems=[];const seenMaterials=new Set();
 const materialText=m=>m.kind==='approve'?{title:'Cần duyệt · Ứng vật phẩm',body:m.owner+' ứng '+m.quantity+' '+m.item}:m.kind==='approved'?{title:'Đã được duyệt · Ứng vật phẩm',body:m.quantity+' '+m.item+(m.by?' · Duyệt bởi '+m.by:'')}:{title:'Bị từ chối · Ứng vật phẩm',body:m.quantity+' '+m.item+(m.by?' · '+m.by:'')+(m.note?' · Lý do: '+m.note:'')};
 function drawMaterials(){const shown=materialItems.filter(m=>!seenMaterials.has(m.kind+m.id));materialsRoot.hidden=inboxView!=='unread'||!shown.length;if(materialsRoot.hidden)return;materialsRoot.innerHTML='<h4>Vật phẩm · '+shown.length+'</h4>'+shown.map(m=>{const t=materialText(m);return '<button type="button" class="rc-notification rc-unread" data-material="'+esc(m.id)+'" data-material-kind="'+esc(m.kind)+'"><strong>'+esc(t.title)+'</strong><p>'+esc(t.body)+'</p><small>'+esc(time(m.at))+(m.kind==='approve'?' · Bấm để mở phiếu và duyệt':' · Bấm để xem phiếu')+'</small></button>';}).join('');}
 materialsRoot.onclick=async event=>{const item=event.target.closest('[data-material]');if(!item)return;const id=item.dataset.material,kind=item.dataset.materialKind;if(kind!=='approve'){seenMaterials.add(kind+id);drawMaterials();updateBadge();try{const session=await getSession();await fetch('/api/dashboard-sync',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({kind:'material',action:'approval-seen',id}),signal:AbortSignal.timeout(15000)});}catch{}}dialog.close();window.IBB5_MATERIAL_FOCUS=id;if(location.hash!=='#materials')location.hash='#materials';setTimeout(()=>document.dispatchEvent(new CustomEvent('ibb5-material-focus')),0);};
 const briefState=()=>{try{return window.IBB5_MORNING_BRIEF_STATE?.()||null;}catch{return null;}};
 function drawBrief(){const brief=briefState();briefRoot.hidden=inboxView!=='unread'||!brief?.unread;if(briefRoot.hidden)return;briefRoot.innerHTML='<h4>Bản tin sáng</h4><button type="button" class="rc-notification rc-unread" data-open-brief><strong>'+esc(brief.title)+'</strong><small>Chưa xem · Bấm để mở trong Trợ lý IBB5</small></button>';}
 briefRoot.onclick=event=>{if(!event.target.closest('[data-open-brief]'))return;dialog.close();window.IBB5_OPEN_MORNING_BRIEF?.();};
 document.addEventListener('ibb5-morning-brief-updated',()=>{drawBrief();updateBadge();});
 const history=document.createElement('section');history.className='rc-read-history';history.hidden=true;status.before(history);
 let inboxView='unread',historyNotifications=[],historyBusy=false,historyPending=false;
 async function loadHistory(){if(historyBusy){historyPending=true;return;}historyBusy=true;history.innerHTML='<p>Đang tải thông báo đã xem…</p>';try{const result=await api('GET',{inbox:'mine',view:'read'});historyNotifications=result.notifications||[];const contracts=result.viewedContracts||[];history.innerHTML=(contracts.length?'<h4>HĐ đã xem · '+contracts.length+'</h4><div class="rc-history-contracts">'+contracts.map(row=>'<article><strong>'+esc(row.contract_id)+' · '+esc(row.staff)+'</strong>'+(row.customer?'<p>'+esc(row.customer)+'</p>':'')+'<small>'+esc(row.kinds.map(kind=>CONTRACT_ALERT_LABELS[kind]).filter(Boolean).join(' · '))+'<br>Đã xem: '+esc(time(row.viewed_at))+'</small></article>').join('')+'</div>':'')+(historyNotifications.length?'<h4>Bình luận & phản hồi đã xem</h4>'+historyNotifications.map(n=>'<button type="button" class="rc-notification" data-rc-notification="'+esc(n.id)+'"><strong>'+esc(n.author)+' · '+(n.comment.kind==='daily'?'Báo cáo ngày':'Báo cáo thị trường')+'</strong><span>'+esc(n.subject)+' · '+date(n.comment.report_date)+'</span><p>'+esc(n.comment.body)+'</p><small>Đã xem: '+esc(time(n.read_at))+'</small></button>').join(''):'')+(!contracts.length&&!historyNotifications.length?'<p class="rc-empty">Chưa có thông báo đã xem.</p>':'<p class="rc-note">Hiển thị tối đa 100 phản hồi và 100 HĐ đã xem gần nhất.</p>');}catch(error){history.innerHTML='<p class="rc-status">'+esc(error.message)+'</p>';}finally{historyBusy=false;if(historyPending){historyPending=false;if(dialog.open&&inboxView==='read')queueMicrotask(loadHistory);}}}
 function showView(view){inboxView=view;tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.inboxView===view)));history.hidden=view!=='read';status.textContent='';tasks.show(view);drawBrief();drawMaterials();refreshAlerts();drawMessages();if(view==='read')loadHistory();else load();}
 tabs.onclick=event=>{const b=event.target.closest('[data-inbox-view]');if(b)showView(b.dataset.inboxView);};
 let alerts=null,rawAlerts=null,serverAlerts=null,selectedAlert='',selectedSnapshot=null,alertReadsReady=false,serverReads=[],localReads=[];
 function updateBadge(){
  const unread=notifications.filter(n=>!n.read_at).length,newTasks=tasks.unseen(),briefUnread=briefState()?.unread?1:0,materialCount=materialItems.filter(m=>!seenMaterials.has(m.kind+m.id)).length,total=unread+newTasks+briefUnread+materialCount+(alerts?.total||0),badge=button.querySelector('b');badge.textContent=total>=100?'99+':String(total);badge.hidden=!total;const unreadTab=tabs.querySelector('[data-inbox-view="unread"]');if(total)unreadTab.dataset.count=total>=100?'99+':String(total);else delete unreadTab.dataset.count;
  const label=[...(briefUnread?['Bản tin sáng chưa xem']:[]),...(materialCount?[materialCount+' thông báo vật phẩm']:[]),newTasks+' việc mới được giao',unread+' phản hồi chưa đọc',(alerts?.total||0)+' HĐ có cảnh báo chưa xem'].join(' · ');button.setAttribute('aria-label','Thông báo, '+label);button.title=label;
  updatePhoneBadge(total);
 }
 function drawMessages(){messagesHeading.hidden=list.hidden=inboxView!=='unread'||!notifications.length;list.innerHTML=notifications.map(n=>'<button type="button" class="rc-notification rc-unread" data-rc-notification="'+esc(n.id)+'"><strong>'+esc(n.author)+' · '+(n.comment.kind==='daily'?'Báo cáo ngày':'Báo cáo thị trường')+'</strong><span>'+esc(n.subject)+' · '+date(n.comment.report_date)+'</span><p>'+esc(n.comment.body)+'</p><small>'+time(n.created_at)+' · Chưa đọc</small></button>').join('');}
 function refreshAlerts(){
  const context=getContractContext();rawAlerts=context?contractAlerts(context):null;alerts=context&&alertReadsReady?unreadContractAlerts(serverAlerts||rawAlerts,context.notes,mergeContractAlertReads(serverReads,localReads)):null;alertsRoot.hidden=inboxView!=='unread'||!alerts;updateBadge();if(!alerts)return;
  const groups=Object.entries(alerts.groups).filter(([,rows])=>rows.length);
  alertsRoot.innerHTML='<h4>HĐ cần xem · '+alerts.total+' HĐ</h4>';
  if(!groups.length)alertsRoot.insertAdjacentHTML('beforeend','<p>Hiện không có cảnh báo HĐ chưa xem.</p>');
  alertsRoot.insertAdjacentHTML('beforeend','<div class="rc-alert-groups">'+groups.map(([key,rows])=>'<button type="button" data-contract-alert="'+key+'" aria-pressed="'+(key===selectedAlert)+'"><span>'+CONTRACT_ALERT_LABELS[key]+'</span><b>'+rows.length+' HĐ</b></button>').join('')+'</div>');
  if(!selectedSnapshot)return;
  alertsRoot.insertAdjacentHTML('beforeend','<h4>'+CONTRACT_ALERT_LABELS[selectedSnapshot.kind]+'</h4><div class="rc-alert-contracts">'+selectedSnapshot.rows.map(row=>'<article><strong>'+esc(row.id)+' · '+esc(row.staff||'Chưa gán Acc')+'</strong>'+(row.customer?'<p>'+esc(row.customer)+'</p>':'')+'<small>'+[row.expected?'Hẹn: '+date(row.expected)+(row.timeSlot?' · '+esc(row.timeSlot):''):'Chưa có ngày hẹn',row.online?'Đã Online · Còn thiếu cập nhật':'Chưa ghi nhận Online',row.updated?'Cập nhật: '+esc(time(row.updated)):'Chưa ghi nhận cập nhật'].join('<br>')+'</small><button type="button" data-alert-contract="'+esc(row.id)+'">Mở HĐ để xử lý</button></article>').join('')+'</div>');
 }
 async function acknowledgeContracts(items){
  try{for(let offset=0;offset<items.length;offset+=200){const result=await api('POST',{action:'read-contracts',items:items.slice(offset,offset+200)});localReads.push(...(result.alertReads||[]));refreshAlerts();}clearDisplayedPhoneNotifications();changed();}
  catch(error){status.textContent='Chưa lưu được trạng thái đã xem: '+error.message;}
 }
 dialog.addEventListener('close',()=>{selectedAlert='';selectedSnapshot=null;});
 alertsRoot.onclick=event=>{
  const group=event.target.closest('[data-contract-alert]');if(group){selectedAlert=group.dataset.contractAlert;const rows=alerts.groups[selectedAlert]||[];selectedSnapshot={kind:selectedAlert,rows:[...rows]};const items=rows.map(row=>({id:row.id,signature:alerts.signatures[row.id]}));refreshAlerts();if(items.length)acknowledgeContracts(items);return;}
  const item=event.target.closest('[data-alert-contract]');if(item){refreshAlerts();const allowed=Object.values(rawAlerts?.groups||{}).flat().some(row=>row.id===item.dataset.alertContract);if(allowed&&onOpenContract(item.dataset.alertContract)!==false)dialog.close();}
 };
 async function load(){
  tasks.load();refreshAlerts();if(busy){pendingLoad=true;return;}busy=true;
  try{const result=await api('GET',{inbox:'mine'});notifications=result.notifications.filter(n=>!n.read_at&&!viewedComments.has(n.comment_id));serverReads=result.alertReads||[];serverAlerts=result.contractAlerts||null;alertReadsReady=true;materialItems=result.materials||[];drawMaterials();
   refreshAlerts();
   drawMessages();if(inboxView==='unread')status.textContent=notifications.length===100?'Hiển thị tối đa 100 thông báo chưa đọc.':'';
  }catch(error){status.textContent=error.message;button.title='Chưa tải được thông báo. Bấm để thử lại.';}
  finally{busy=false;if(pendingLoad){pendingLoad=false;queueMicrotask(load);}}
 }
 button.onclick=()=>{if(!dialog.open)dialog.showModal();showView('unread');};dialog.querySelector('header button').onclick=()=>dialog.close();dialog.querySelector('[data-rc-inbox-reload]').onclick=()=>inboxView==='read'?loadHistory():load();
 const phoneRoot=document.createElement('div');phoneRoot.className='rc-head-phone';dialog.querySelector('header .rc-close').before(phoneRoot);installPhonePush(phoneRoot,()=>button.click(),{compact:true});
 // Trưởng phòng xem ai đã bật thông báo điện thoại (chỉ đọc) để nhắc nhân sự bật.
 const devicesBox=document.createElement('details');devicesBox.className='rc-push-devices';devicesBox.hidden=window.IBB5_CURRENT_PROFILE?.role!=='manager';devicesBox.innerHTML='<summary>Thông báo điện thoại của nhân sự</summary><div class="rc-push-devices-body"><p>Đang tải…</p></div>';status.before(devicesBox);
 devicesBox.addEventListener('toggle',async()=>{if(!devicesBox.open)return;const body=devicesBox.querySelector('div');body.innerHTML='<p>Đang tải…</p>';
  try{const session=await getSession();const response=await fetch('/api/phone-push?status=devices',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal:AbortSignal.timeout(15000)}),result=await response.json();if(!response.ok)throw Error(result.error||'Chưa tải được trạng thái thiết bị.');
   const on=result.devices.filter(d=>d.devices>0),off=result.devices.filter(d=>!d.devices);
   body.innerHTML='<p><b>Đã bật: '+on.length+'/'+result.devices.length+'</b> · Bộ gửi chạy lần cuối: '+esc(time(result.workerLastRun))+'</p>'+(on.length?'<p>'+on.map(d=>esc(d.acc)+' ('+d.devices+' máy'+(d.lastSent?' · gửi gần nhất '+esc(time(d.lastSent)):'')+(d.failures?' · lỗi '+d.failures:'')+')').join('<br>')+'</p>':'')+(off.length?'<p><b>Chưa bật (không nhận được thông báo ngoài app):</b><br>'+off.map(d=>esc(d.acc)).join(', ')+'</p><p class="rc-note">Nhắc nhân sự: mở IBB5 từ Màn hình chính → chuông → Bật thông báo điện thoại → Cho phép → Gửi thông báo thử.</p>':'');
  }catch(error){body.innerHTML='<p class="rc-status">'+esc(error.message)+'</p>';}
 });
 const openNotification=event=>{const item=event.target.closest('[data-rc-notification]');if(!item)return;const notification=[...notifications,...historyNotifications].find(n=>n.id===item.dataset.rcNotification);if(notification){dialog.close();const {kind,subject_id,report_date}=notification.comment;openReportDiscussion({kind,subject_id,report_date});}};
 list.onclick=history.onclick=openNotification;
 document.addEventListener('ibb5-report-comments-updated',event=>{for(const id of event.detail?.commentIds||[])viewedComments.add(id);notifications=notifications.filter(n=>!viewedComments.has(n.comment_id));drawMessages();updateBadge();load();if(dialog.open&&inboxView==='read')loadHistory();});window.addEventListener('focus',load);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});setInterval(()=>{if(!document.hidden)load();},20000);load();
 window.addEventListener('pageshow',load);for(const event of ['ibb5-shared-updated','ibb5-snapshot-updated','ibb5-role-change'])document.addEventListener(event,()=>queueMicrotask(load));
}
