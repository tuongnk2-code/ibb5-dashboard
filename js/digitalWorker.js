import { installZaloMapsOffice } from './zaloMapsOffice.js';
import { canOperateDigitalOffice } from './digitalWorkerAccess.js';
import './digitalWorker.css';
import './digitalWorkerMobile.css';
// VP Digital Worker: chỉ còn văn phòng AI Zalo Maps. Phần giao lệnh / tác vụ / máy kết nối đã bỏ khỏi trang (19/12/2026, chưa ai dùng);
// API digital-worker và bảng worker_* vẫn giữ. Kết quả chiến dịch + phản hồi nằm ở Kênh khai thác → AI Zalo.
export function renderDigitalWorker(root, me) {
  // Tiêu đề trang nằm ngay trong khung văn phòng, cạnh robot (anh Tường chốt 23/12/2026)
  root.innerHTML = '';
  // Mọi nhân sự và CTV xem văn phòng cả phòng và tự kết nối máy/Telegram của mình
  installZaloMapsOffice(root, section => root.append(section), { canOperate: canOperateDigitalOffice(me) });
}
