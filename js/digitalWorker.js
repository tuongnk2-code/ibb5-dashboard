import { installZaloMapsOffice } from './zaloMapsOffice.js';
import './digitalWorker.css';
import './digitalWorkerMobile.css';
// VP Digital Worker: chỉ còn văn phòng AI Zalo Maps. Phần giao lệnh / tác vụ / máy kết nối đã bỏ khỏi trang (19/12/2026, chưa ai dùng);
// API digital-worker và bảng worker_* vẫn giữ. Kết quả chiến dịch + phản hồi nằm ở Kênh khai thác → Zalo - Maps.
export function renderDigitalWorker(root, me) {
  root.innerHTML = '<div class="dw-heading"><div><span class="dw-eyebrow">IBB5 · ĐIỀU HÀNH TỪ XA</span><h2>VP Digital Worker</h2></div></div>';
  // Nhân viên thấy của mình, Trưởng phòng thấy toàn phòng (CTV dùng ctvView.js, chỉ xem)
  if (me.role !== 'ctv') installZaloMapsOffice(root, section => root.append(section));
}
