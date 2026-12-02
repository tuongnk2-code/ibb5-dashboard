import {randomUUID} from 'node:crypto';
import {canSeeReport,reportDay} from '../js/dailyReportModel.js';
import {materialRequest,changeMaterial,MATERIAL_BUCKET,MATERIAL_PHOTO_LIMIT} from '../js/materialModel.js';
const table='inventory_records';
const check=r=>{if(r.error)throw r.error;return r.data;};
const uuid=s=>typeof s==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const publicRow=row=>({...row,data:{...row.data,photos:(row.data.photos||[]).map(({path,...p})=>p)}});
export async function handleMaterials(req,res,{admin,caller}){
 const fail=(code,error)=>res.status(code).json({error});if(!['manager','lead','staff'].includes(caller.role))return fail(403,'Không có quyền truy cập vật phẩm.');
 const people=check(await admin.from('profiles').select('id,acc,full_name,role')).filter(p=>['manager','lead','staff'].includes(p.role)&&canSeeReport(caller,p)),ids=people.map(p=>p.id);
 const body=req.body||{};
 if(req.method==='GET'&&!req.query.id){
  const rows=[];for(let offset=0;;offset+=200){const batch=check(await admin.from(table).select('*').in('owner_id',ids).order('created_at',{ascending:false}).range(offset,offset+199));rows.push(...batch);if(batch.length<200)break;}
  return res.status(200).json({records:rows.filter(r=>!r.data.deletedAt||['manager','lead'].includes(caller.role)).map(publicRow),people,manager:caller.role==='manager'});
 }
 if(req.method==='POST'&&body.action==='create'){
  if(!uuid(body.id))return fail(400,'Mã phiếu không hợp lệ.');const ownerId=body.ownerId||caller.id;if(ownerId!==caller.id&&caller.role!=='manager')return fail(403,'Chỉ được ứng cho chính mình.');const owner=people.find(p=>p.id===ownerId);if(!owner)return fail(403,'Nhân sự ngoài quyền xem.');
  const existing=check(await admin.from(table).select('*').eq('id',body.id).maybeSingle());if(existing)return existing.owner_id===ownerId?res.status(200).json({record:publicRow(existing)}):fail(409,'Mã phiếu đã tồn tại.');
  const data=materialRequest(body);data.ownerAcc=owner.acc||owner.full_name;data.createdBy=caller.acc||caller.id;data.issuedBy=caller.acc||caller.id;
  const row=check(await admin.from(table).insert({id:body.id,owner_id:ownerId,data,revision:1}).select().single());return res.status(200).json({record:publicRow(row)});
 }
 const id=req.method==='GET'?req.query.id:body.id;if(!uuid(id))return fail(400,'Phiếu không hợp lệ.');
 const row=check(await admin.from(table).select('*').eq('id',id).maybeSingle());if(!row||!ids.includes(row.owner_id))return fail(403,'Không có quyền xem phiếu này.');
 if(req.method==='GET'){
  const photo=row.data.photos?.find(p=>p.id===req.query.photo&&p.status==='ready');if(!photo)return fail(404,'Không tìm thấy ảnh.');const signed=check(await admin.storage.from(MATERIAL_BUCKET).createSignedUrl(photo.path,300));return res.status(200).json({url:signed.signedUrl});
 }
 if(req.method!=='POST')return fail(405,'Phương thức không hỗ trợ.');
 if(row.data.deletedAt&&body.action!=='restore')return fail(409,'Phiếu đã xóa. Khôi phục trước khi cập nhật.');
 const owner=row.owner_id===caller.id,manager=caller.role==='manager';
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
 if(!Number.isInteger(body.revision)||body.revision!==row.revision)return fail(409,'Phiếu đã thay đổi. Tải lại trước khi lưu.');
 if(body.action==='receipt'&&!uuid(body.receiptId))return fail(400,'Mã hoàn ứng không hợp lệ.');
 return save(changeMaterial(row.data,body,{manager,owner,actor:caller.acc||caller.id}));
}
