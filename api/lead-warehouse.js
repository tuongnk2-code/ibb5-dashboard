import { createHash } from 'node:crypto';
import { requireManager,requireProfile } from './_supabaseAdmin.js';
import { outreachIngest,outreachManager,deviceIngest } from './_outreach.js';
import { gateTick,telegramWebhook,deviceApi,zaloMapsUser } from './_zaloMaps.js';
import { scriptsApi } from './_zaloMapsScripts.js';
import { growthUser,growthPublic,growthLookupResult,growthCron } from './_growth.js';
import { canUseDigitalWorker,canViewDigitalWorker,canOperateDigitalOffice,canUseAssignedBusiness } from '../js/digitalWorkerAccess.js';
import { cleanWarehouseLead,warehouseIdentity,warehouseSearch,foldLead,LEAD_VERIFICATION } from '../js/leadWarehouseModel.js';
const uuid=v=>typeof v==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
const checked=r=>{if(r.error)throw r.error;return r.data;};
export function createWarehouseHandler(authenticate=requireManager){return async(req,res)=>{
 res.setHeader('Cache-Control','no-store');const fail=(status,error)=>res.status(status).json({error});const mode=req.query?.mode;if(mode==='outreach-ingest')return outreachIngest(req,res);if(mode==='tg')return telegramWebhook(req,res).catch(e=>{console.error('tg:',e.code||e.message);res.status(200).json({ok:false});});if(mode==='device')return deviceApi(req,res,{ingest:deviceIngest,growthLookup:growthLookupResult});if(mode==='gt')return growthPublic(req,res);if(mode==='gtick')return growthCron(req,res);if(mode==='gatetick')return growthCron(req,res,gateTick);
 try{
  // AI Zalo Maps + Tiếp cận Zalo: mọi nhân sự dùng được, dữ liệu lọc theo người trong từng hàm.
  // CTV chỉ XEM Nhân sự số: GET văn phòng/thống kê/địa bàn và trạng thái kênh; không thao tác, không danh sách khách.
  // Nhân Sự Số (VP Digital Worker, Kênh khai thác): mọi nhân sự (trừ CTV) được XEM (26/12/2026); VP Digital Worker (zm) mọi nhân sự thao tác được (29/12/2026), Kênh khai thác thao tác chỉ Trưởng phòng + Acc được mở quyền. Máy GM Scanner và Telegram dùng mode riêng, không bị ảnh hưởng.
  if(mode==='scripts'){const a=await requireProfile(req);if(a.error)return fail(a.status,a.error);return await scriptsApi(req,res,a.admin,a.caller);}
  if(mode==='growth'||mode==='zm'||mode==='outreach'){const a=await requireProfile(req);if(a.error)return fail(a.status,a.error);const care=mode==='growth'&&req.method==='POST'&&req.body?.op==='care'&&canUseAssignedBusiness(a.caller);const office=mode==='zm'&&canOperateDigitalOffice(a.caller);if(!canUseDigitalWorker(a.caller)&&!care&&!office){if(!canViewDigitalWorker(a.caller))return fail(403,'Bạn không có quyền xem mục Nhân Sự Số.');if(req.method!=='GET')return fail(403,'Bạn chỉ có quyền xem mục Kênh khai thác.');if(req.query?.refresh)return fail(403,'Bạn chỉ có quyền xem, không làm mới nguồn tin.');}return await(mode==='growth'?growthUser:mode==='zm'?zaloMapsUser:outreachManager)(req,res,a.admin,a.caller);}
  const auth=await authenticate(req);if(auth.error)return fail(auth.status,auth.error);const {admin,caller}=auth;if(caller.role!=='manager')return fail(403,'Chỉ Trưởng phòng được quản lý kho dữ liệu.');
  if(req.method==='GET'){
   const q=req.query||{};if(q.id){if(!uuid(q.id))return fail(400,'Mã hồ sơ không hợp lệ.');const record=checked(await admin.from('lead_warehouse').select('*').eq('id',q.id).maybeSingle());if(!record)return fail(404,'Không tìm thấy hồ sơ.');const history=checked(await admin.from('lead_warehouse_history').select('revision,action,actor_id,created_at').eq('lead_id',q.id).order('revision',{ascending:false}).limit(30));return res.status(200).json({record,history});}
   const page=Number(q.page??1);if(!Number.isInteger(page)||page<1||page>100000)return fail(400,'Trang không hợp lệ.');
   let query=admin.from('lead_warehouse').select('*',{count:'exact'});
   for(const key of ['province','ward','category','source'])if(q[key]){if(typeof q[key]!=='string'||q[key].length>150)return fail(400,'Bộ lọc không hợp lệ.');query=query.eq('data->>'+key,q[key]);}
   if(q.verification){if(!Object.hasOwn(LEAD_VERIFICATION,q.verification))return fail(400,'Trạng thái không hợp lệ.');query=query.eq('data->>verification',q.verification);}
   if(q.phone){if(!['missing','invalid','vn_mobile','other'].includes(q.phone))return fail(400,'Bộ lọc SĐT không hợp lệ.');query=query.eq('data->>phone_status',q.phone);}
   if(q.q){if(typeof q.q!=='string'||q.q.length>200)return fail(400,'Từ khóa quá dài.');query=query.like('search_text','%'+foldLead(q.q).replace(/[%_\\]/g,' ')+'%');}
   const result=await query.order('updated_at',{ascending:false}).order('id').range((page-1)*50,page*50-1);checked(result);return res.status(200).json({records:result.data,count:result.count,page,pageSize:50});
  }
  if(req.method!=='POST')return fail(405,'Phương thức không hỗ trợ.');const input=req.body||{};if(JSON.stringify(input).length>1000000)return fail(400,'Yêu cầu quá lớn.');
  if(!['create','import','update'].includes(input.action))return fail(400,'Thao tác không hợp lệ.');
  const items=input.action==='import'?input.items:[input];if(!Array.isArray(items)||!items.length||items.length>100)return fail(400,'Mỗi lượt lưu từ 1 đến 100 hồ sơ.');
  const now=new Date().toISOString(),clean=items.map((item,index)=>{if(!uuid(item.id))throw Error('Mã hồ sơ dòng '+(index+1)+' không hợp lệ.');if(input.action==='update'&&(!Number.isInteger(item.revision)||item.revision<1))throw Error('Phiên bản không hợp lệ.');let data;try{data=cleanWarehouseLead(item.data,now);}catch(e){throw Error('Dòng '+(index+1)+': '+e.message);}return {id:item.id,revision:item.revision||0,data,identity:createHash('sha256').update(warehouseIdentity(data)).digest('hex'),search_text:warehouseSearch(data)};});
  const results=checked(await admin.rpc('save_warehouse_leads',{p_actor:caller.id,p_action:input.action,p_items:clean}));return res.status(200).json({results});
 }catch(error){if(error.code==='42501')return fail(403,'Không có quyền quản lý kho dữ liệu.');if(error.code==='40001')return fail(409,'Hồ sơ vừa thay đổi. Tải lại và đối chiếu trước khi lưu.');if(error.code==='23505')return fail(409,'Hồ sơ trùng với một địa điểm đã có. Bản gốc được giữ nguyên.');if(['42P01','PGRST202','PGRST205'].includes(error.code))return fail(503,'Kho dữ liệu chưa được chuẩn bị trên máy chủ.');if(error.code==='P0001'||(!error.code&&error instanceof Error&&error.name!=='TypeError'))return fail(400,error.message);console.error('lead-warehouse:',error.code||error.name);return fail(500,'Chưa truy cập được kho dữ liệu.');}
};}
export default createWarehouseHandler();
