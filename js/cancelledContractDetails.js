import {isTerminatedNetContract} from './cancellationArchive.js';
import './cancelledContractDetails.css';
const norm=v=>String(v||'').trim().toLowerCase();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=v=>v?esc(String(v).slice(0,10).split('-').reverse().join('/')):'—';
export function installCancelledContractDetails({getRows,getPeople,canView,getNotes=()=>({})}){
 const dialog=document.createElement('dialog');dialog.id='cancelledContractDialog';dialog.className='cancel-detail-dialog';dialog.setAttribute('aria-labelledby','cancelledContractTitle');dialog.innerHTML='<header><h3 id="cancelledContractTitle"></h3><button type="button">Đóng</button></header><p data-cancel-scope></p><div class="tablewrap"><table><thead><tr><th>Mã HĐ</th><th>Mã Acc</th><th>Họ Và Tên</th><th>Ngày tạo HĐ</th><th>Ngày Online</th><th>Ngày hủy theo NET</th><th>Tình trạng</th><th>Lý do / ghi chú đã lưu</th></tr></thead><tbody></tbody></table></div>';document.body.append(dialog);
 let scope=null,previous=null;
 function draw(){if(!scope)return;const people=getPeople(),teams=new Map(people.map(p=>[norm(p.acc),String(p.team)])),notes=getNotes()||{};
  const all=getRows().filter(r=>isTerminatedNetContract(r)&&/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(r.created||'')&&Number(r.created.slice(0,4))===scope.year&&scope.months.includes(Number(r.created.slice(5,7)))&&(!scope.acc||norm(r.staff)===norm(scope.acc))&&(!scope.team||teams.get(norm(r.staff))===scope.team));
  const rows=all.filter(canView).sort((a,b)=>String(a.staff).localeCompare(String(b.staff),'vi')||String(a.created).localeCompare(String(b.created))||String(a.id).localeCompare(String(b.id)));
  const label=scope.acc|| (scope.team?'Bầy '+scope.team:'Toàn phòng');dialog.querySelector('h3').textContent='HĐ hủy · '+label+' · '+rows.length+' HĐ';dialog.querySelector('[data-cancel-scope]').textContent='Tháng tạo HĐ: '+scope.months.join(', ')+'/'+scope.year+(rows.length!==all.length?' · Hiển thị '+rows.length+'/'+all.length+' HĐ theo quyền tài khoản':'');
  dialog.querySelector('tbody').innerHTML=rows.map(r=>{const note=notes[r.id]||{};return `<tr data-cancel-contract="${esc(r.id)}"><td><strong>${esc(r.id)}</strong></td><td>${esc(r.staff||'—')}</td><td>${esc(r.customer||'—')}</td><td>${day(r.created)}</td><td>${day(r.date)}</td><td>${r.netCancelledAt?day(r.netCancelledAt):'Chưa có ngày hủy trong NET'}</td><td>${esc(r.status)}</td><td>${esc(note.cancelReason||note.action||'—')}</td></tr>`;}).join('')||'<tr><td colspan="8">Không có hợp đồng phù hợp trong phạm vi được xem.</td></tr>';
 }
 dialog.querySelector('header button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(previous?.isConnected)previous.focus();});
 return {open(value){scope={...value,months:[...value.months]};previous=document.activeElement;draw();if(!dialog.open)dialog.showModal();},refresh(){if(dialog.open)draw();}};
}
