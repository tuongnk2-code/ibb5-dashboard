const safe=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,90)||'Chua_ro';
export function monthlyMaterialReceipts(records,month,ownerId=''){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))throw Error('Vui lòng chọn tháng hoàn ứng.');
 return records.filter(r=>!r.data.deletedAt&&(!ownerId||r.owner_id===ownerId)).flatMap(record=>(record.data.receipts||[]).filter(receipt=>receipt.status==='approved'&&receipt.date?.startsWith(month+'-')).map(receipt=>({record,receipt}))).sort((a,b)=>String(a.record.data.ownerAcc).localeCompare(String(b.record.data.ownerAcc),'vi')||a.receipt.date.localeCompare(b.receipt.date)||a.receipt.contract.localeCompare(b.receipt.contract));
}
export async function buildMaterialArchive(entries,{month,getPhoto,onProgress=()=>{},maxBytes=250*1024*1024,outputType='blob'}={}){
 if(!entries.length)throw Error('Không có hoàn ứng đã duyệt trong tháng đã chọn.');
 const [{default:JSZip},XLSX]=await Promise.all([import('jszip'),import('xlsx')]),zip=new JSZip();
 const rows=[['STT','Họ Và Tên','SĐT KH','CCCD KH','Địa chỉ','Mã HĐ','Loại quà','Số lượng quà','Ngày nhận','Nhân sự','Số ảnh','Ảnh đầu tiên','Thời gian duyệt','Người duyệt']],images=[['STT','Nhân sự','Mã HĐ','Tên ảnh','Mở ảnh']];
 const total=entries.reduce((n,e)=>n+(e.receipt.photoIds||[]).length,0);let done=0,bytes=0;const links=[],imageLinks=[];
 for(let index=0;index<entries.length;index++){
  const {record,receipt:r}=entries[index],paths=[];if(!r.photoIds?.length)throw Error('HĐ '+r.contract+' chưa có ảnh minh chứng.');
  const folder='Hinh_anh/'+safe(record.data.ownerAcc)+'/'+String(index+1).padStart(3,'0')+'_'+safe(r.contract);
  for(let i=0;i<r.photoIds.length;i++){
   const id=r.photoIds[i],meta=record.data.photos?.find(p=>p.id===id&&p.status==='ready');if(!meta)throw Error('HĐ '+r.contract+' thiếu thông tin ảnh.');
   const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[meta.mime]||'jpg',path=folder+'/anh_'+(i+1)+'.'+ext;
   onProgress({done,total,contract:r.contract});const content=await getPhoto(record.id,id);const data=content instanceof Uint8Array?content:new Uint8Array(await content.arrayBuffer());bytes+=data.byteLength;
   if(bytes>maxBytes)throw Error('Tổng ảnh vượt 250 MB. Chọn từng nhân sự để chia thành các file nhỏ hơn.');
   zip.file(path,data,{compression:'STORE'});paths.push(path);images.push([index+1,record.data.ownerAcc,r.contract,path,'Xem ảnh']);imageLinks.push({row:images.length-1,path});done++;onProgress({done,total,contract:r.contract});
  }
  rows.push([index+1,String(r.customer||''),String(r.phone||''),String(r.cccd||''),r.address,r.contract,record.data.item,r.quantity,r.date.split('-').reverse().join('/'),record.data.ownerAcc,paths.length,'Xem ảnh',r.reviewedAt?new Date(r.reviewedAt).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'',r.reviewedBy||'']);links.push({row:rows.length-1,path:paths[0]});
 }
 const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(rows),photos=XLSX.utils.aoa_to_sheet(images);
 sheet['!cols']=[{wch:6},{wch:26},{wch:16},{wch:18},{wch:48},{wch:18},{wch:35},{wch:14},{wch:15},{wch:22},{wch:10},{wch:15},{wch:25},{wch:22}];photos['!cols']=[{wch:6},{wch:22},{wch:18},{wch:70},{wch:15}];
 for(const link of links)sheet[XLSX.utils.encode_cell({r:link.row,c:11})].l={Target:link.path,Tooltip:'Ảnh minh chứng trong thư mục Hinh_anh'};
 for(const link of imageLinks)photos[XLSX.utils.encode_cell({r:link.row,c:4})].l={Target:link.path};
 XLSX.utils.book_append_sheet(book,sheet,'Bang hoan ung');XLSX.utils.book_append_sheet(book,photos,'Danh sach anh');
 zip.file('Bang_hoan_ung_'+month+'.xlsx',XLSX.write(book,{type:'array',bookType:'xlsx'}));
 zip.file('HUONG_DAN.txt',`HOÀN ỨNG VẬT PHẨM THÁNG ${month}\n\nGồm ${entries.length} HĐ/phiếu hoàn ứng đã duyệt và ${done} ảnh.\nLọc theo ngày tặng/nhận quà của KH, không phải tháng ứng hay tháng duyệt. Không gồm phiếu đã xóa, hồ sơ chờ duyệt hoặc cần bổ sung.\n\nGiải nén toàn bộ file ZIP, giữ bảng Excel cùng thư mục Hinh_anh. Bảng Excel có liên kết mở ảnh, sheet Danh sach anh liệt kê đầy đủ từng ảnh.\nSĐT và CCCD được lưu dưới dạng văn bản để giữ số 0 đầu.\n`);
 onProgress({done,total,packing:true});return zip.generateAsync({type:outputType,compression:'STORE'});
}
