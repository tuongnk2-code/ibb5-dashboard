import {randomUUID} from 'node:crypto';
import {canSeeReport,reportDay} from '../js/dailyReportModel.js';
import {materialRequest,changeMaterial,settleMaterial,materialApprovers,canApproveMaterial,MATERIAL_BUCKET,MATERIAL_PHOTO_LIMIT} from '../js/materialModel.js';
const table='inventory_records';
const check=r=>{if(r.error)throw r.error;return r.data;};
const uuid=s=>typeof s==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const publicRow=row=>{const data=settleMaterial(row.data);return {...row,data:{...data,photos:(data.photos||[]).map(({path,...p})=>p)}};};
const ACTIVE=['manager','lead','staff'];
const approverLabel=(owner,all)=>materialApprovers(owner,all).map(p=>p.role==='manager'?'TP'+(p.acc?' '+p.acc:''):p.acc||p.full_name).join(', ')||'TP';
// Thông báo chuông: phiếu ứng chờ mình duyệt và kết quả duyệt phiếu ứng của mình chưa xem.
export async function materialInbox(admin,caller){
 if(!ACTIVE.includes(caller.role))return [];
 const all=check(await admin.from('profiles').select('id,acc,full_name,role')).filter(p=>ACTIVE.includes(p.role)),byId=new Map(all.map(p=>[p.id,p]));
 const pending=check(await admin.from(table).select('id,owner_id,data,created_at').eq('data->>status','requested').order('created_at',{ascending:false}).limit(200));
 // Phiếu tạo trước khi có bước duyệt ứng, đang hoàn ứng và chưa được TB/TP duyệt.
 const legacy=check(await admin.from(table).select('id,owner_id,data,created_at').eq('data->>status','issued').order('created_at',{ascending:false}).limit(500)).filter(r=>!r.data.approval);
 const results=check(await admin.from(table).select('id,owner_id,data,created_at').eq('owner_id',caller.id).order('created_at',{ascending:false}).limit(200));
 const items=[];
 for(const r of pending){const owner=byId.get(r.owner_id);if(!owner||r.data.deletedAt||!materialApprovers(owner,all).some(p=>p.id===caller.id))continue;items.push({id:r.id,kind:'approve',owner:r.data.ownerAcc||owner.acc||'',item:r.data.item,quantity:r.data.quantity,at:r.created_at});}
 for(const r of legacy){const owner=byId.get(r.owner_id);if(!owner||r.data.deletedAt||!materialApprovers(owner,all).some(p=>p.id===caller.id))continue;items.push({id:r.id,kind:'approve',legacy:true,owner:r.data.ownerAcc||owner.acc||'',item:r.data.item,quantity:r.data.issuedQuantity||r.data.quantity,at:r.created_at});}
 for(const r of results){const a=r.data.approval;if(r.data.deletedAt||!a||a.auto||!['approved','rejected'].includes(a.status)||a.seenAt)continue;items.push({id:r.id,kind:a.status,owner:r.data.ownerAcc||'',item:r.data.item,quantity:a.status==='approved'?r.data.issuedQuantity:r.data.quantity,by:a.by||'',note:a.note||'',at:a.at});}
 return items;
}
export async function handleMaterials(req,res,{admin,caller}){
 const fail=(code,error)=>res.status(code).json({error});if(!['manager','lead','staff'].includes(caller.role))return fail(403,'Không có quyền truy cập vật phẩm.');
 const all=check(await admin.from('profiles').select('id,acc,full_name,role')).filter(p=>ACTIVE.includes(p.role)),people=all.filter(p=>canSeeReport(caller,p)),ids=people.map(p=>p.id),profileOf=id=>all.find(p=>p.id===id);
 const body=req.body||{};
 if(req.method==='GET'&&!req.query.id){
  const rows=[];for(let offset=0;;offset+=200){const batch=check(await admin.from(table).select('*').in('owner_id',ids).order('created_at',{ascending:false}).range(offset,offset+199));rows.push(...batch);if(batch.length<200)break;}
  return res.status(200).json({records:rows.filter(r=>!r.data.deletedAt||['manager','lead'].includes(caller.role)).map(r=>{const owner=profileOf(r.owner_id);return {...publicRow(r),approver:owner?approverLabel(owner,all):'TP',canApprove:Boolean(owner)&&!r.data.deletedAt&&(r.data.status==='requested'||(!r.data.approval&&['issued','completed'].includes(r.data.status)))&&canApproveMaterial(caller,owner,all)};}),people,manager:caller.role==='manager'});
 }
 if(req.method==='POST'&&body.action==='create'){
  if(!uuid(body.id))return fail(400,'Mã phiếu không hợp lệ.');const ownerId=body.ownerId||caller.id;if(ownerId!==caller.id&&caller.role!=='manager')return fail(403,'Chỉ được ứng cho chính mình.');const owner=people.find(p=>p.id===ownerId);if(!owner)return fail(403,'Nhân sự ngoài quyền xem.');
  const existing=check(await admin.from(table).select('*').eq('id',body.id).maybeSingle());if(existing)return existing.owner_id===ownerId?res.status(200).json({record:publicRow(existing)}):fail(409,'Mã phiếu đã tồn tại.');
  const actor=caller.acc||(caller.role==='manager'?'TP':caller.id),data=materialRequest(body,new Date(),{approved:canApproveMaterial(caller,owner,all),actor,ownerIsActor:ownerId===caller.id});data.ownerAcc=owner.acc||owner.full_name;data.createdBy=actor;
  const row=check(await admin.from(table).insert({id:body.id,owner_id:ownerId,data,revision:1}).select().single());return res.status(200).json({record:publicRow(row)});
 }
 const id=req.method==='GET'?req.query.id:body.id;if(!uuid(id))return fail(400,'Phiếu không hợp lệ.');
 const row=check(await admin.from(table).select('*').eq('id',id).maybeSingle());if(!row||!ids.includes(row.owner_id))return fail(403,'Không có quyền xem phiếu này.');row.data=settleMaterial(row.data);
 if(req.method==='GET'){
  const photo=row.data.photos?.find(p=>p.id===req.query.photo&&p.status==='ready');if(!photo)return fail(404,'Không tìm thấy ảnh.');const signed=check(await admin.storage.from(MATERIAL_BUCKET).createSignedUrl(photo.path,300));return res.status(200).json({url:signed.signedUrl});
 }
 if(req.method!=='POST')return fail(405,'Phương thức không hỗ trợ.');
 if(row.data.deletedAt&&body.action!=='restore')return fail(409,'Phiếu đã xóa. Khôi phục trước khi cập nhật.');
 const owner=row.owner_id===caller.id,manager=caller.role==='manager',ownerProfile=profileOf(row.owner_id),approver=Boolean(ownerProfile)&&canApproveMaterial(caller,ownerProfile,all);
 async function save(data){const result=check(await admin.from(table).update({data,revision:row.revision+1,updated_at:new Date().toISOString()}).eq('id',id).eq('revision',row.revision).select().maybeSingle());if(!result)return fail(409,'Phiếu vừa thay đổi. Tải lại để kiểm tra.');return res.status(200).json({record:publicRow(result)});}
 if(['delete','restore'].includes(body.action)){
  if(!['manager','lead'].includes(caller.role))return fail(403,'Chỉ TP và Trưởng Bầy được xóa hoặc khôi phục phiếu trong quyền xem.');
  if(body.revision!==row.revision)return fail(409,'Phiếu đã thay đổi. Tải lại trước khi lưu.');
  const data=structuredClone(row.data),now=new Date().toISOString();
  if(body.action==='delete'){data.deletedAt=now;data.deletedBy=caller.acc||caller.id;}else{if(!data.deletedAt)return fail(409,'Phiếu chưa bị xóa.');data.restoredAt=now;data.restoredBy=caller.acc||caller.id;data.deletedAt=null;}
  return save(data);
 }
 if(body.action==='photo-prepare'){
  if(!owner||row.data.status!=='issued')return fail(403,'Chỉ người nhận vật phẩm được thêm ảnh.');
  if(row.data.photos.length>=1000)return fail(400,'Phiếu đã đạt giới hạn ảnh.');
  const mime=String(body.mime||''),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime];if(!ext||!Number.isInteger(body.size)||body.size<1||body.size>MATERIAL_PHOTO_LIMIT)return fail(400,'Ảnh JPG, PNG, WebP tối đa 3 MB.');
  const photoId=randomUUID(),path=`${caller.id}/materials/${id}/${photoId}.${ext}`,upload=check(await admin.storage.from(MATERIAL_BUCKET).createSignedUploadUrl(path,{upsert:false}));
  const data=structuredClone(row.data);data.photos.push({id:photoId,path,mime,size:body.size,status:'uploading'});
  const saved=check(await admin.from(table).update({data,revision:row.revision+1,updated_at:new Date().toISOString()}).eq('id',id).eq('revision',row.revision).select().maybeSingle());if(!saved)return fail(409,'Phiếu thay đổi; thử lại.');
  return res.status(200).json({photoId,path,token:upload.token,bucket:MATERIAL_BUCKET});
 }
 if(body.action==='photo-complete'){
  if(!owner||row.data.status!=='issued')return fail(403,'Không được cập nhật ảnh.');const data=structuredClone(row.data),photo=data.photos.find(p=>p.id===body.photoId);if(!photo)return fail(404,'Ảnh không hợp lệ.');if(photo.status==='ready')return res.status(200).json({record:publicRow(row)});
  const info=check(await admin.storage.from(MATERIAL_BUCKET).info(photo.path));if(Number(info.size??info.metadata?.size)!==photo.size)return fail(400,'Ảnh chưa tải đủ.');
  const signed=check(await admin.storage.from(MATERIAL_BUCKET).createSignedUrl(photo.path,60));const response=await fetch(signed.signedUrl,{headers:{Range:'bytes=0-15'},signal:AbortSignal.timeout(10000)});if(!response.ok||!response.body)return fail(503,'Chưa kiểm tra được ảnh.');const reader=response.body.getReader();let bytes=[];try{while(bytes.length<12){const chunk=await reader.read();if(chunk.done)break;bytes.push(...chunk.value.slice(0,16-bytes.length));}}finally{await reader.cancel();}
  const valid=photo.mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:photo.mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';if(!valid)return fail(400,'Nội dung file không phải ảnh hợp lệ.');photo.status='ready';return save(data);
 }
 if(body.action==='approval-seen'){if(!owner)return fail(403,'Chỉ nhân sự ứng được đánh dấu đã xem.');if(!row.data.approval||row.data.approval.seenAt)return res.status(200).json({record:publicRow(row)});return save(changeMaterial(row.data,body,{owner}));}
 if(!Number.isInteger(body.revision)||body.revision!==row.revision)return fail(409,'Phiếu đã thay đổi. Tải lại trước khi lưu.');
 if(body.action==='receipt'&&!uuid(body.receiptId))return fail(400,'Mã hoàn ứng không hợp lệ.');
 return save(changeMaterial(row.data,body,{manager,approver,owner,actor:caller.acc||(manager?'TP':caller.id)}));
}
