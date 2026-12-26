import { installZaloMapsOffice } from './zaloMapsOffice.js';
import { canUseDigitalWorker } from './digitalWorkerAccess.js';
import './digitalWorker.css';
import './digitalWorkerMobile.css';
// VP Digital Worker: chỉ còn văn phòng AI Zalo Maps. Phần giao lệnh / tác vụ / máy kết nối đã bỏ khỏi trang (19/12/2026, chưa ai dùng);
// API digital-worker và bảng worker_* vẫn giữ. Kết quả chiến dịch + phản hồi nằm ở Kênh khai thác → AI Zalo.
export function renderDigitalWorker(root, me) {
  // Tiêu đề trang nằm ngay trong khung văn phòng, cạnh robot (anh Tường chốt 23/12/2026)
  root.innerHTML = me.role === 'ctv' ? '<div class="dw-heading"><div><span class="dw-eyebrow">IBB5 · ĐIỀU HÀNH TỪ XA</span><h2>VP Digital Worker</h2></div></div>' : '';
  // Mọi nhân sự xem văn phòng cả phòng; kết nối máy/Telegram chỉ người được mở quyền thao tác
  if (me.role !== 'ctv') installZaloMapsOffice(root, section => root.append(section), { canOperate: canUseDigitalWorker(me) });
}
