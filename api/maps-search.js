import {requireManager} from './_supabaseAdmin.js';
import {cleanMapsSearch,mapsExternalUrl} from '../js/mapsSearchModel.js';
const fields='places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.googleMapsUri,places.websiteUri,places.businessStatus,places.rating,places.userRatingCount,places.attributions,nextPageToken';
// Per-instance burst guard; set authoritative quotas in the Google Cloud project.
export function createMapsSearchHandler(authenticate=requireManager,request=fetch,keyProvider=()=>process.env.GOOGLE_PLACES_API_KEY||'',now=()=>Date.now()){
 const limits=new Map();return async(req,res)=>{
  res.setHeader('Cache-Control','no-store, private');res.setHeader('Pragma','no-cache');const fail=(status,code,error)=>res.status(status).json({code,error});
  try{
   const auth=await authenticate(req);if(auth.error)return fail(auth.status,'AUTH',auth.error);if(auth.caller.role!=='manager')return fail(403,'FORBIDDEN','Chỉ Trưởng phòng được tra cứu Google Maps.');
   if(req.method==='GET')return res.status(200).json({configured:!!keyProvider(),mode:'live_lookup',requiresKey:true});
   if(req.method!=='POST')return fail(405,'METHOD','Phương thức không hỗ trợ.');const input=req.body||{};if(JSON.stringify(input).length>10000)return fail(400,'INPUT','Yêu cầu quá lớn.');
   let query;try{query=cleanMapsSearch(input);}catch(e){return fail(400,'INPUT',e.message);}
   if(input.confirmed!==true)return fail(400,'CONFIRM','Xác nhận sử dụng hạn mức Google trước khi tìm.');
   const key=input.apiKey||keyProvider();if(!key)return fail(503,'MAPS_KEY_REQUIRED','Chưa có Maps Demo Key / Google Places API key. Nhập khóa Google để tìm địa điểm.');if(typeof key!=='string'||!/^[-_a-zA-Z0-9]{20,200}$/.test(key))return fail(400,'KEY_FORMAT','Khóa Google không đúng định dạng.');
   const time=now();for(const [id,v] of limits)if(time>=v.until)limits.delete(id);const limit=limits.get(auth.caller.id)||{count:0,until:time+60000};if(limit.count>=6||limits.size>1000)return fail(429,'RATE_LIMIT','Chờ một phút trước khi tìm tiếp.');limit.count++;limits.set(auth.caller.id,limit);
   const body={textQuery:query.textQuery,languageCode:'vi',regionCode:'VN',pageSize:20,...(query.pageToken?{pageToken:query.pageToken}:{})};
   let response;try{response=await request('https://places.googleapis.com/v1/places:searchText',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':fields},body:JSON.stringify(body)});}catch{return fail(504,'GOOGLE_TIMEOUT','Chưa nhận được phản hồi Google. Chưa có kết quả; kiểm tra hạn mức trước khi tìm lại.');}
   if(!response.ok){if(response.status===429)return fail(429,'GOOGLE_QUOTA','Google đã giới hạn yêu cầu hoặc hết hạn mức. Kiểm tra dự án Google trước khi tìm lại.');if([401,403].includes(response.status))return fail(502,'GOOGLE_ACCESS','Google chưa cho phép truy vấn. Kiểm tra khóa, bật Places API (New), quyền sử dụng và hạn mức / thanh toán của dự án.');if(response.status===400)return fail(400,'GOOGLE_INPUT','Google không chấp nhận yêu cầu hoặc trang kết quả đã hết hạn. Tìm lại từ đầu; kiểm tra khóa Google nếu lỗi tiếp diễn.');return fail(502,'GOOGLE_ERROR','Google chưa xử lý được yêu cầu. Chưa ghi nhận là không có địa điểm.');}
   let result;try{result=await response.json();}catch{return fail(502,'GOOGLE_RESPONSE','Phản hồi Google chưa hợp lệ.');}if(!result||typeof result!=='object'||(result.places!=null&&!Array.isArray(result.places)))return fail(502,'GOOGLE_RESPONSE','Phản hồi Google chưa hợp lệ.');
   const places=(result.places||[]).slice(0,20).map(p=>({id:String(p.id||''),name:String(p.displayName?.text||''),address:String(p.formattedAddress||''),phone:String(p.nationalPhoneNumber||p.internationalPhoneNumber||''),mapsUrl:mapsExternalUrl(p.googleMapsUri),website:mapsExternalUrl(p.websiteUri),businessStatus:String(p.businessStatus||''),rating:typeof p.rating==='number'?p.rating:null,reviewCount:typeof p.userRatingCount==='number'?p.userRatingCount:null,attributions:Array.isArray(p.attributions)?p.attributions.map(a=>({name:String(a.provider||''),url:mapsExternalUrl(a.providerUri)})):[]}));
   return res.status(200).json({places,nextPageToken:query.page<3&&typeof result.nextPageToken==='string'?result.nextPageToken:'',page:query.page,query:query.textQuery,retrievedAt:new Date(time).toISOString(),source:'Google Maps',storage:'display_only'});
  }catch{return fail(500,'SERVER_ERROR','Chưa kết nối được chức năng tra cứu. Vui lòng thử lại.');}
 };
}
export default createMapsSearchHandler();
