import { validDay, reportDay } from './dailyReportModel.js';
export const MATERIAL_ITEMS=['20050464 - Mũ bảo hiểm','20051741 - Áo mưa'];
export const MATERIAL_BUCKET='sales-channel-documents';
export const MATERIAL_PHOTO_LIMIT=3*1024*1024;
export const MATERIAL_STATES={requested:'Chờ xuất',issued:'Đang hoàn ứng',completed:'Đã hoàn ứng',rejected:'Từ chối'};
export function materialTotals(data){const receipts=data.receipts||[];const approved=receipts.filter(r=>r.status==='approved').reduce((n,r)=>n+r.quantity,0),pending=receipts.filter(r=>r.status==='pending').reduce((n,r)=>n+r.quantity,0);const issued=data.issuedQuantity||0;return {issued,approved,pending,remaining:issued-approved,available:issued-approved-pending};}
const text=(value,label,max=500)=>{if(typeof value!=='string'||value.trim().length>max||!value.trim())throw Error('Cần nhập '+label+'.');return value.trim();};
const quantity=v=>{const n=Number(v);if(!Number.isInteger(n)||n<1||n>10000)throw Error('Số lượng phải từ 1 đến 10.000.');return n;};
export function materialRequest(input,now=new Date()){
 const due=input.due||'';if(due&&(!validDay(due)||due<reportDay(now)))throw Error('Hạn hoàn ứng phải từ hôm nay.');
 const count=quantity(input.quantity);return {item:text(input.item,'vật phẩm',180),quantity:count,due,note:String(input.note||'').slice(0,1500),status:'issued',issuedQuantity:count,issuedAt:now.toISOString(),receipts:[],photos:[],createdAt:now.toISOString()};
}
export function changeMaterial(data,input,{manager=false,owner=false,actor='',now=new Date()}={}){
 const result=structuredClone(data),stamp=now.toISOString();
 if(input.action==='issue'){
  if(!manager||data.status!=='requested')throw Error('Chỉ Trưởng phòng xác nhận phiếu chờ xuất.');
  result.issuedQuantity=quantity(input.quantity);if(result.issuedQuantity>data.quantity)throw Error('Số xuất không được vượt số đề nghị.');result.status='issued';result.issuedAt=stamp;result.issuedBy=actor;
 }else if(input.action==='reject-request'){
  if(!manager||data.status!=='requested')throw Error('Phiếu không thể từ chối.');result.status='rejected';result.reviewNote=text(input.note,'lý do từ chối',1000);result.reviewedBy=actor;result.reviewedAt=stamp;
 }else if(input.action==='receipt'){
  if(!owner||data.status!=='issued')throw Error('Chỉ nhân sự nhận vật phẩm được gửi hoàn ứng.');
  if(result.receipts.length>=500)throw Error('Phiếu đã đạt giới hạn 500 lần hoàn ứng.');
  const count=quantity(input.quantity);if(count>materialTotals(data).available)throw Error('Số hoàn ứng vượt số còn có thể phân bổ.');
  if(!validDay(input.date)||input.date>reportDay(now)||input.date<reportDay(new Date(data.issuedAt)))throw Error('Ngày tặng phải từ ngày xuất đến hôm nay.');
  const contract=text(input.contract,'mã HĐ',60).toUpperCase();if(!/^[A-Z0-9_-]+$/.test(contract))throw Error('Mã HĐ không hợp lệ.');
  const cccd=String(input.cccd??'').trim();if(cccd&&!/^\d{12}$/.test(cccd))throw Error('CCCD KH phải gồm đúng 12 chữ số.');
  if(!Array.isArray(input.photoIds)||input.photoIds.length<1||input.photoIds.length>5||new Set(input.photoIds).size!==input.photoIds.length||input.photoIds.some(id=>!data.photos.some(p=>p.id===id&&p.status==='ready')))throw Error('Cần 1–5 ảnh minh chứng đã tải thành công.');
  const allocated=new Set(result.receipts.filter(r=>r.status!=='rejected').map(r=>r.contract));if(allocated.has(contract))throw Error('HĐ này đã được ghi nhận trong phiếu.');
  result.receipts.push({id:input.receiptId,contract,customer:text(input.customer,'Họ Và Tên',180),cccd,phone:text(input.phone,'SĐT',30),address:text(input.address,'địa chỉ',500),quantity:count,date:input.date,photoIds:input.photoIds,note:String(input.note||'').slice(0,1500),status:'pending',submittedAt:stamp,submittedBy:actor});
 }else if(['approve','reject'].includes(input.action)){
  if(!manager)throw Error('Chỉ Trưởng phòng được duyệt hoàn ứng.');const receipt=result.receipts.find(r=>r.id===input.receiptId);if(!receipt||receipt.status!=='pending')throw Error('Hoàn ứng không còn chờ duyệt.');
  receipt.status=input.action==='approve'?'approved':'rejected';receipt.reviewNote=input.action==='reject'?text(input.note,'lý do yêu cầu bổ sung',1000):'';receipt.reviewedAt=stamp;receipt.reviewedBy=actor;
  if(materialTotals(result).remaining===0)result.status='completed';
 }else throw Error('Thao tác vật phẩm không hợp lệ.');
 return result;
}
