import './mailTemplates.css';
import { recipientContacts, installRecipientSuggestions } from './mailRecipients.js';

export const MAIL_TEMPLATES=[
 {id:'invoice',name:'Xuất hóa đơn công ty',subject:'XIN HỖ TRỢ XUẤT HÓA ĐƠN CÔNG TY',fields:[['currentService','Hiện trạng KH (ví dụ: đang dùng Viettel / chưa sử dụng Internet)'],['devices','Số thiết bị KH dự kiến sử dụng','number'],['carePackage','Gói cước đã tư vấn lại cho KH']]},
 // Field tuple: [key, label, type, default value, optional]
 {id:'box',name:'Box tái sử dụng',subject:'XIN HỖ TRỢ BOX TÁI SỬ DỤNG',fields:[['contract','Mã HĐ','text','',true],['competitor','Nhà mạng KH đang sử dụng'],['tv','Thiết bị TV nhà KH','text','01 Smart TV đời cũ, không tương thích với ứng dụng FPT Play'],['newBoxPrice','Giá Box mới','text','660.000đ'],['reusePrice','Giá Box tái sử dụng đề xuất','text','330.000đ']]},
 {id:'wifi',name:'Bộ phát Wi-Fi tái sử dụng',subject:'XIN HỖ TRỢ BỘ PHÁT WI-FI TÁI SỬ DỤNG',fields:[['contract','Mã HĐ','text','',true],['payment','Hình thức thanh toán'],['floors','Số tầng nhà KH'],['competitor','Nhà mạng KH đang sử dụng','text','Viettel'],['competitorDevices','Thiết bị nhà mạng cũ đang dùng','text','1 modem chính và 2 Mesh phụ'],['fptOffer','Gói cước FPT đang cung cấp (gói / số thiết bị)'],['upgradePackage','Gói nâng cấp đã tư vấn (gói / số thiết bị)'],['extraPrice','Chi phí mua thêm bộ phát','text','880.000đ']]},
 {id:'lines',name:'Sử dụng song song nhiều line',subject:'CAM KẾT KHÁCH HÀNG SỬ DỤNG SONG SONG NHIỀU LINE',fields:[['contract','Mã HĐ mới','text','',true],['payment','Hình thức thanh toán'],['existing','HĐ / đường truyền KH đang sử dụng']]}
];
const contractHead=v=>v.contract?' HĐ '+v.contract:'';
const BODIES={
 box:v=>`Em đang có hợp đồng: ${v.contract||''}
Tên KH: ${v.customer}
SĐT: ${v.phone}
Địa chỉ: ${v.address}
KH đăng kí sử dụng gói: ${v.package}

Hiện tại, khách hàng đang sử dụng dịch vụ Internet của ${v.competitor} lâu năm và đường truyền tương đối ổn định. Nhà khách hàng có: ${v.tv}.
Em đã care KH phương án:
     + Box mới giá ${v.newBoxPrice}: Khách hàng chưa đồng ý do chi phí đầu tư ban đầu cao.
     + Box tái sử dụng giá ${v.reusePrice}: Khách hàng đồng ý triển khai với mức chi phí này.
Khách hàng chia sẻ hiện đang sử dụng mạng đối thủ ổn định. Nếu không có phương án hỗ trợ phù hợp về chi phí thiết bị, khách hàng sẽ tiếp tục sử dụng dịch vụ hiện tại.
Bên cạnh đó, em đã tư vấn rõ về cam kết sử dụng dịch vụ đầy đủ 24 tháng và khách hàng đồng ý với phương án này.
Do đó, em kính mong anh xem xét hỗ trợ CF Box tái sử dụng với mức giá ${v.reusePrice} cho trường hợp trên, nhằm tạo điều kiện để khách hàng trải nghiệm dịch vụ FPT.
Rất mong anh xem xét và hỗ trợ giúp em trường hợp này.`,
 wifi:v=>`Em có trường hợp khách hàng${contractHead(v)} với thông tin như sau:
Họ tên: ${v.customer}
SĐT: ${v.phone}
Địa chỉ lắp đặt: ${v.address}
Gói cước: ${v.package}
Hình thức thanh toán: ${v.payment}
KH nhà ${v.floors} tầng, hiện đang sử dụng dịch vụ Internet của ${v.competitor} nhưng chất lượng mạng không ổn định nên đang có nhu cầu chuyển sang sử dụng dịch vụ FPT.
Tuy nhiên, khi kỹ thuật đến khảo sát thực tế, nhà khách hàng đang sử dụng ${v.competitorDevices} của ${v.competitor}.
Gói cước FPT đang cung cấp: ${v.fptOffer} thiết bị tại phòng ngủ thì không đảm bảo vùng phủ sóng.
Sau khi nhận thông tin IBB đã care và tư vấn lại cho khách hàng phương án:
+ Đăng kí gói ${v.upgradePackage} thiết bị => Tuy nhiên cước tăng khách hàng không đồng ý.
+ Mua thêm 1 bộ phát với chi phí ${v.extraPrice} => KH đổi ý vì ${v.competitor} đang trang bị miễn phí cho KH.

Để đảm bảo nhu cầu thực tế của KH và tránh khách hàng đổi ý quay lại sử dụng nhà mạng cũ hoặc chuyển sang nhà mạng khác, em xin đề xuất hỗ trợ thêm 01 AP phụ TSD để khách hàng có thể sử dụng đầy đủ dịch vụ theo nhu cầu mà không phát sinh thêm chi phí ngoài dự kiến ban đầu.
Nhờ anh xem xét và hỗ trợ phương án phù hợp cho trường hợp này giúp em ạ.`,
 lines:v=>`Em có trường hợp khách hàng${contractHead(v)} với thông tin như sau:
Họ tên: ${v.customer}
SĐT: ${v.phone}
Địa chỉ lắp đặt: ${v.address}
Gói cước: ${v.package}
Hình thức thanh toán: ${v.payment}

Hiện tại KH đang có nhu cầu muốn dùng thêm 1 đường truyền mới. Qua xác minh thông tin trước khi lên hợp đồng KH có đang sử dụng 1 đường:
+ HĐ: ${v.existing}

Sale đã tư vấn KH đầy đủ, khách hàng cam kết vẫn sử dụng song song hai đường truyền (em xin đính kèm hình ảnh tư vấn với KH + ghi âm KH). Em đã tư vấn đầy đủ về cam kết 24 tháng và cam kết sử dụng song song các đường truyền đầy đủ cho KH.
Nhờ DVKH hỗ trợ nắm thông tin giúp sale để kĩ thuật có thể triển khai cho KH.
Nhờ Kĩ thuật nắm thông tin online giúp em trường hợp này.`
};
export function createMail(templateId,v){
 const t=MAIL_TEMPLATES.find(t=>t.id===templateId);if(!t)throw Error('Mẫu email không hợp lệ.');
 if(templateId==='invoice')return {subject:`${t.subject}${v.contract?' - HĐ '+v.contract:''}`,body:`Kính gửi ${v.greeting||'Anh Duy'},

Hiện em đang có khách hàng:
- Họ và tên: ${v.customer}
- Địa chỉ lắp đặt: ${v.address}
- SĐT khách hàng: ${v.phone}
- Gói cước KH đăng ký: ${v.package}

Ở đây KH ${v.currentService}, với nhu cầu sử dụng của KH tầm khoảng ${v.devices} thiết bị.

Em đã tư vấn các gói doanh nghiệp nhưng khách hàng không đồng ý vì nhu cầu sử dụng ít nên không muốn đăng ký gói doanh nghiệp. Sau đó em có care KH xuống gói ${v.carePackage}.
Vì là công ty nên cần xuất hóa đơn để thực hiện thanh toán theo hình thức công ty cho sau này.

Vậy mong Anh xem xét confirm xuất hóa đơn công ty cho trường hợp này, để khách hàng lựa chọn sử dụng dịch vụ FPT.`};
 return {subject:`${t.subject}${v.contract?' - HĐ '+v.contract:''}`,body:`Kính gửi ${v.greeting},\n\n${BODIES[templateId](v)}`};
}
export function outlookComposeUrl({to,cc,subject,body}){
 const valid=s=>!/[\r\n]/.test(s)&&s.split(/[;,]/).filter(x=>x.trim()).every(x=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x.trim()));
 if(!valid(to)||!valid(cc))throw Error('Kiểm tra địa chỉ email người nhận/CC; phân cách nhiều địa chỉ bằng dấu chấm phẩy.');
 const p=new URLSearchParams({to:to.split(/[;,]/).map(x=>x.trim()).filter(Boolean).join(';'),cc:cc.split(/[;,]/).map(x=>x.trim()).filter(Boolean).join(';'),subject,body});
 // Outlook's compose link decodes percent escapes but can leave form-style '+' spaces literal.
 return 'https://outlook.cloud.microsoft/mail/deeplink/compose?'+p.toString().replace(/\+/g,'%20');
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderMailTemplates(root,{profile={},contacts=[]}={}){
 root.classList.remove('planned-module');
 const field=(key,label,type='text',value='',required=true)=>`<label>${label}<${type==='textarea'?'textarea rows="3"':'input type="'+type+'"'} name="${key}" ${required?'required':''} ${type==='number'?'min="1" step="1"':''} maxlength="${type==='textarea'?2500:500}"${type==='textarea'?'':` value="${esc(value)}"`}>${type==='textarea'?esc(value)+'</textarea>':''}</label>`;
 root.innerHTML=`<div class="heading"><div><h2>Mẫu email</h2><p>Chọn mẫu → Điền thông tin → Xem trước → Mở Outlook để gửi.</p></div><span class="tag">Bản thử · Outlook FPT</span></div><div class="mail-layout"><form class="mail-form"><label>Mẫu email<select name="template">${MAIL_TEMPLATES.map(t=>`<option value="${t.id}">${t.name}</option>`).join('')}</select></label><div class="mail-fields">${field('customer','Tên khách hàng')}${field('phone','SĐT KH','tel')}${field('address','Địa chỉ lắp đặt')}${field('package','Gói cước')}${field('greeting','Kính gửi','text','Anh/Chị')}<input type="hidden" name="sender" value="${esc(profile.full_name||profile.acc||'')}">${field('senderEmail','Email FPT người gửi','email',/@fpt\.(com|net)$/i.test(profile.email||'')?profile.email:'',false)}</div><div class="mail-specific"></div><button class="primary" type="submit">Tạo / cập nhật email</button></form><section class="mail-preview"><h3>Xem trước email</h3><p>Kiểm tra người nhận, nội dung và tài khoản gửi trong Outlook. Tài liệu, hình ảnh đính kèm được thêm tại Outlook.</p>${field('to','Người nhận (To)','text',profile.role==='manager'?'':'TuongNK2@fpt.com',false)}${field('cc','CC · phân cách bằng dấu ;','text','',false)}${field('subject','Tiêu đề')}${field('body','Nội dung email','textarea')}<div class="mail-actions"><button type="button" class="primary" data-mail-open disabled>Mở Outlook để gửi</button><button type="button" data-mail-copy disabled>Sao chép nội dung</button></div><p data-mail-status role="status"></p><p class="note">Chưa kết nối hộp thư: IBB5 không xác nhận email đã gửi. Không có email nào được tự gửi từ màn hình này.</p></section></div>`;
 const form=root.querySelector('form'),preview=root.querySelector('.mail-preview'),status=root.querySelector('[data-mail-status]'),open=root.querySelector('[data-mail-open]'),copy=root.querySelector('[data-mail-copy]');
 preview.querySelector('[name=body]').maxLength=30000;
 const recipients=recipientContacts(contacts);for(const name of ['to','cc'])installRecipientSuggestions(preview.querySelector('[name='+name+']'),recipients);
 copy.textContent='Sao chép có định dạng';
 const formatNote=document.createElement('p');formatNote.className='note';formatNote.textContent='Calibri · 12 pt · Xanh lam sẫm. Để giữ định dạng trong Outlook: bấm Sao chép có định dạng, rồi chọn toàn bộ nội dung thư và dán thay thế (giữ định dạng nguồn).';root.querySelector('.mail-actions').after(formatNote);
 function specific(){const t=MAIL_TEMPLATES.find(t=>t.id===form.elements.template.value);const invoice=t.id==='invoice';const email=form.elements.senderEmail;email.closest('label').hidden=true;email.disabled=true;if(['Anh/Chị','Anh Duy'].includes(form.elements.greeting.value))form.elements.greeting.value=invoice?'Anh Duy':'Anh/Chị';root.querySelector('.mail-specific').innerHTML=t.fields.map(([k,l,type,value,optional])=>field(k,l,type||'text',k==='invoiceAddress'?form.elements.address.value:(value||''),!optional)).join('');if(!open.disabled)status.textContent='Đã đổi mẫu. Bấm Tạo / cập nhật email để thay nội dung xem trước.';open.disabled=copy.disabled=true;}
 form.elements.template.onchange=specific;specific();
 form.onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(form)),draft=createMail(v.template,v);preview.querySelector('[name=subject]').value=draft.subject;preview.querySelector('[name=body]').value=draft.body;open.disabled=copy.disabled=false;status.textContent='Đã tạo nội dung. Kiểm tra và chỉnh sửa trước khi mở Outlook.';};
 async function copyBody(preserveStatus=false){try{const text=preview.querySelector('[name=body]').value;let formatted=false;if(typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){const html='<html><body><div style="font-family:Calibri,Carlito,Arial,sans-serif;font-size:12pt;color:#1f497d;line-height:1.5;white-space:pre-wrap">'+esc(text).replace(/\n/g,'<br>')+'</div></body></html>';await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);formatted=true;}else await navigator.clipboard.writeText(text);if(!preserveStatus)status.textContent=formatted?'Đã sao chép Calibri 12, xanh lam sẫm. Trong Outlook, chọn toàn bộ nội dung thư và dán thay thế, giữ định dạng nguồn.':'Đã sao chép văn bản. Trình duyệt chưa hỗ trợ sao chép định dạng; chọn Calibri 12 và màu xanh lam sẫm trong Outlook.';}catch{preview.querySelector('[name=body]').focus();preview.querySelector('[name=body]').select();if(!preserveStatus)status.textContent='Trình duyệt chưa cho sao chép. Nội dung đã được chọn để anh/chị sao chép thủ công; đặt Calibri 12, xanh lam sẫm trong Outlook.';}}
 copy.onclick=()=>copyBody();
 open.onclick=()=>{try{const v=Object.fromEntries([...preview.querySelectorAll('[name]')].map(el=>[el.name,el.value]));if(!v.subject.trim()||!v.body.trim())throw Error('Vui lòng bổ sung tiêu đề và nội dung.');const url=outlookComposeUrl(v);if(url.length>7500){copyBody(true);window.open('https://outlook.cloud.microsoft/mail/','_blank','noopener,noreferrer');status.textContent='Email dài: đã yêu cầu sao chép nội dung. Mở thư mới trong Outlook, điền To/CC/tiêu đề và dán nội dung từ bản xem trước.';return;}window.open(url,'_blank','noopener,noreferrer');status.textContent='Đã yêu cầu mở Outlook, chưa xác nhận đã gửi. Nếu thư chưa điền đủ, dùng Sao chép nội dung; nếu không mở được, kiểm tra chặn cửa sổ mới.';}catch(error){status.textContent=error.message;}};
}
