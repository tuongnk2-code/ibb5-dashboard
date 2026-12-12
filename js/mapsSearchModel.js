export function cleanMapsSearch(input){
 const clean=(key,label,max)=>{if(typeof input[key]!=='string'||!input[key].trim()||input[key].trim().length>max)throw Error('Nhập '+label+' hợp lệ.');return input[key].trim();};
 const keyword=clean('keyword','từ khóa',150),province=clean('province','tỉnh / thành',150),ward=clean('ward','phường / xã',150);
 const page=Number(input.page??1);if(!Number.isInteger(page)||page<1||page>3)throw Error('Mỗi truy vấn xem tối đa 3 trang kết quả Google.');
 const pageToken=input.pageToken||'';if(typeof pageToken!=='string'||pageToken.length>5000||(page>1&&!pageToken)||(page===1&&pageToken))throw Error('Trang kết quả không hợp lệ. Hãy tìm lại từ đầu.');
 return {keyword,province,ward,page,pageToken,textQuery:`${keyword} tại ${ward}, ${province}, Việt Nam`};
}
export function mapsExternalUrl(value){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
