// Quyền nhóm Nhân Sự Số (VP Digital Worker, Kênh khai thác).
// Mặc định chỉ Trưởng phòng (anh Tường chốt 21/12/2026); thêm Acc vào danh sách dưới đây để mở quyền cho từng người.
export const DIGITAL_WORKER_EXTRA_ACCS = [
  'DNG.HoaNTB6', // Nguyễn Thị Bích Hòa (Trưởng bầy 3) — mở quyền 21/12/2026
];
const norm = value => String(value || '').trim().toLowerCase();
// Doanh nghiệp mới: nhân sự (trừ CTV) mở được riêng kênh này để chăm KH Trưởng phòng đã giao cho mình (anh Tường yêu cầu 23/12/2026)
export const canUseAssignedBusiness = profile => !!profile && ['manager', 'lead', 'staff'].includes(profile.role);
export const canUseDigitalWorker = profile => !!profile && (profile.role === 'manager'
  || (profile.role !== 'ctv' && DIGITAL_WORKER_EXTRA_ACCS.some(acc => norm(acc) === norm(profile.acc))));
