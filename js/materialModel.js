import { validDay, reportDay, teamOf } from './dailyReportModel.js';
export const MATERIAL_ITEMS=['20050464 - Mũ bảo hiểm','20051741 - Áo mưa'];
export const MATERIAL_BUCKET='sales-channel-documents';
export const MATERIAL_PHOTO_LIMIT=3*1024*1024;
export const MATERIAL_STATES={requested:'Chờ TB duyệt',issued:'Đang hoàn ứng',completed:'Đã hoàn ứng',rejected:'Từ chối'};
export function materialTotals(data){const receipts=data.receipts||[];const approved=receipts.filter(r=>r.status==='approved').reduce((n,r)=>n+r.quantity,0),pending=receipts.filter(r=>r.status==='pending').reduce((n,r)=>n+r.quantity,0);const issued=data.issuedQuantity||0;return {issued,approved,pending,remaining:issued-approved,available:issued-approved-pending};}
// Hoàn ứng gửi đủ HĐ, thông tin KH và ảnh được ghi nhận Đã hoàn ứng ngay, không cần duyệt (từ 14/12/2026).
// Hoàn ứng cũ còn ở trạng thái chờ duyệt được chuyển sang đã hoàn khi đọc phiếu.
export function settleMaterial(data){
 if(!data?.receipts?.some(r=>r.status==='pending'))return data;const result=structuredClone(data);
 for(const r of result.receipts)if(r.status==='pending'){r.status='approved';r.reviewedAt=r.submittedAt;r.reviewedBy='Tự động';r.auto=true;}
 if(result.status==='issued'&&materialTotals(result).remaining<=0)result.status='completed';return result;
}
const text=(value,label,max=500)=>{if(typeof value!=='string'||value.trim().length>max||!value.trim())throw Error('Cần nhập '+label+'.');return value.trim();};
const quantity=v=>{const n=Number(v);if(!Number.isInteger(n)||n<1||n>10000)throw Error('Số lượng phải từ 1 đến 10.000.');return n;};
// Bầy do Trưởng phòng kiêm Trưởng bầy: phiếu ứng của bầy này do TP duyệt.
export const MANAGER_LED_TEAMS=[2];
// Người duyệt phiếu ứng: Trưởng bầy của nhân sự. TB/TP tự ứng, bầy TP kiêm nhiệm, hoặc bầy chưa có TB thì TP duyệt.
export function materialApprovers(owner,profiles){
 const managers=profiles.filter(p=>p.role==='manager'),team=owner?teamOf(owner):null;
 if(!owner||owner.role!=='staff'||!team||MANAGER_LED_TEAMS.includes(team))return managers;
 const leads=profiles.filter(p=>p.role==='lead'&&p.id!==owner.id&&teamOf(p)===team);return leads.length?leads:managers;
}
export const canApproveMaterial=(caller,owner,profiles)=>caller?.role==='manager'||materialApprovers(owner,profiles).some(p=>p.id===caller?.id);
export function materialRequest(input,now=new Date(),{approved=false,actor='',ownerIsActor=true}={}){
 const due=input.due||'';if(due&&(!validDay(due)||due<reportDay(now)))throw Error('Hạn hoàn ứng phải từ hôm nay.');
 const count=quantity(input.quantity),stamp=now.toISOString(),base={item:text(input.item,'vật phẩm',180),quantity:count,due,note:String(input.note||'').slice(0,1500),receipts:[],photos:[],createdAt:stamp};
 if(!approved)return {...base,status:'requested',issuedQuantity:0,approval:{status:'pending',requestedAt:stamp}};
 return {...base,status:'issued',issuedQuantity:count,issuedAt:stamp,issuedBy:actor,approval:{status:'approved',by:actor,at:stamp,auto:true,seenAt:ownerIsActor?stamp:null}};
}
export function changeMaterial(data,input,{manager=false,approver=manager,owner=false,actor='',now=new Date()}={}){
 const result=structuredClone(data),stamp=now.toISOString();
 if(input.action==='issue'){
  if(!approver)throw Error('Chỉ Trưởng bầy của nhân sự hoặc Trưởng phòng được duyệt phiếu ứng.');if(data.status!=='requested')throw Error('Phiếu không còn chờ duyệt.');
  result.issuedQuantity=quantity(input.quantity??data.quantity);if(result.issuedQuantity>data.quantity)throw Error('Số duyệt không được vượt số đề nghị.');result.status='issued';result.issuedAt=stamp;result.issuedBy=actor;result.approval={...(data.approval||{}),status:'approved',by:actor,at:stamp,seenAt:null};
 }else if(input.action==='reject-request'){
  if(!approver)throw Error('Chỉ Trưởng bầy của nhân sự hoặc Trưởng phòng được từ chối phiếu ứng.');if(data.status!=='requested')throw Error('Phiếu không thể từ chối.');result.status='rejected';result.reviewNote=text(input.note,'lý do từ chối',1000);result.reviewedBy=actor;result.reviewedAt=stamp;result.approval={...(data.approval||{}),status:'rejected',by:actor,at:stamp,note:result.reviewNote,seenAt:null};
 }else if(input.action==='approve-existing'){
  // Phiếu tạo trước khi có bước duyệt (đã xuất, chưa có thông tin duyệt): TB/TP xác nhận duyệt.
  if(!approver)throw Error('Chỉ Trưởng bầy của nhân sự hoặc Trưởng phòng được duyệt phiếu ứng.');if(data.approval||!['issued','completed'].includes(data.status))throw Error('Phiếu không còn chờ duyệt.');result.approval={status:'approved',by:actor,at:stamp,legacy:true,seenAt:null};
 }else if(input.action==='approval-seen'){
  if(!owner)throw Error('Chỉ nhân sự ứng được đánh dấu đã xem.');if(['approved','rejected'].includes(result.approval?.status)&&!result.approval.seenAt)result.approval.seenAt=stamp;
 }else if(input.action==='receipt'){
  if(!owner||data.status!=='issued')throw Error('Chỉ nhân sự nhận vật phẩm được gửi hoàn ứng.');
  if(result.receipts.length>=500)throw Error('Phiếu đã đạt giới hạn 500 lần hoàn ứng.');
  const count=quantity(input.quantity);if(count>materialTotals(data).available)throw Error('Số hoàn ứng vượt số còn có thể phân bổ.');
  if(!validDay(input.date)||input.date>reportDay(now)||input.date<reportDay(new Date(data.issuedAt)))throw Error('Ngày tặng phải từ ngày xuất đến hôm nay.');
  const contract=text(input.contract,'mã HĐ',60).toUpperCase();if(!/^[A-Z0-9_-]+$/.test(contract))throw Error('Mã HĐ không hợp lệ.');
  const cccd=String(input.cccd??'').trim();if(cccd&&!/^\d{12}$/.test(cccd))throw Error('CCCD KH phải gồm đúng 12 chữ số.');
  if(!Array.isArray(input.photoIds)||input.photoIds.length<1||input.photoIds.length>5||new Set(input.photoIds).size!==input.photoIds.length||input.photoIds.some(id=>!data.photos.some(p=>p.id===id&&p.status==='ready')))throw Error('Cần 1–5 ảnh minh chứng đã tải thành công.');
  const allocated=new Set(result.receipts.filter(r=>r.status!=='rejected').map(r=>r.contract));if(allocated.has(contract))throw Error('HĐ này đã được ghi nhận trong phiếu.');
  result.receipts.push({id:input.receiptId,contract,customer:text(input.customer,'Họ Và Tên',180),cccd,phone:text(input.phone,'SĐT',30),address:text(input.address,'địa chỉ',500),quantity:count,date:input.date,photoIds:input.photoIds,note:String(input.note||'').slice(0,1500),status:'approved',submittedAt:stamp,submittedBy:actor,reviewedAt:stamp,reviewedBy:'Tự động',auto:true});
  if(materialTotals(result).remaining<=0)result.status='completed';
 }else if(['approve','reject'].includes(input.action)){
  if(!manager)throw Error('Chỉ Trưởng phòng được duyệt hoàn ứng.');const receipt=result.receipts.find(r=>r.id===input.receiptId);if(!receipt||receipt.status!=='pending')throw Error('Hoàn ứng không còn chờ duyệt.');
  receipt.status=input.action==='approve'?'approved':'rejected';receipt.reviewNote=input.action==='reject'?text(input.note,'lý do yêu cầu bổ sung',1000):'';receipt.reviewedAt=stamp;receipt.reviewedBy=actor;
  if(materialTotals(result).remaining===0)result.status='completed';
 }else throw Error('Thao tác vật phẩm không hợp lệ.');
 return result;
}
