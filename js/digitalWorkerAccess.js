// Quyền nhóm Nhân Sự Số (VP Digital Worker, Kênh khai thác).
// VP Digital Worker: toàn bộ nhân sự, trưởng bầy THAO TÁC đầy đủ (anh Tường mở 29/12/2026); CTV dùng như nhân viên (01/01/2027).
// Kênh khai thác: toàn bộ nhân sự và CTV XEM (26/12/2026, 01/01/2027); THAO TÁC chỉ Trưởng phòng + Acc trong danh sách dưới đây.
export const DIGITAL_WORKER_EXTRA_ACCS = [
  'DNG.HoaNTB6', // Nguyễn Thị Bích Hòa (Trưởng bầy 3) — mở quyền 21/12/2026
];
// CTV chỉ có quyền trong nhóm Nhân Sự Số; HĐ, báo cáo, KHTN… vẫn khóa ở requireProfile và RLS
export const DIGITAL_ROLES = ['manager', 'lead', 'staff', 'ctv'];
const norm = value => String(value || '').trim().toLowerCase();
// Doanh nghiệp mới: nhân sự và CTV mở được riêng kênh này để chăm KH Trưởng phòng đã giao cho mình (anh Tường yêu cầu 23/12/2026)
export const canUseAssignedBusiness = profile => !!profile && DIGITAL_ROLES.includes(profile.role);
export const canViewDigitalWorker = profile => !!profile && DIGITAL_ROLES.includes(profile.role);
export const canOperateDigitalOffice = profile => canViewDigitalWorker(profile);
export const canUseDigitalWorker = profile => !!profile && (profile.role === 'manager'
  || (profile.role !== 'ctv' && DIGITAL_WORKER_EXTRA_ACCS.some(acc => norm(acc) === norm(profile.acc))));
