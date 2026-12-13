import { mergeCancellationArchive } from './cancellationArchive.js';
import { validDay, canSeeReport, teamOf } from './dailyReportModel.js';
export const LEGACY_KEYS = { snapshot: 'ibb5_three_source_snapshot_v1', commitments: 'fpt_ibb_monthly_commitments_v2', notes: 'ibb5_pending_followup_v1' };
export const normAcc = v => String(v || '').trim().toLowerCase();
export function canViewCommitment(profile, acc) {
  return profile?.role === 'manager' || (!!profile?.acc && normAcc(profile.acc) === normAcc(acc))
    || (!!profile && canSeeReport(profile, { id: '__commitment_subject__', acc, role: 'staff' }));
}
export function scopeCommitmentRow(row, profile) {
  if (!row?.key.startsWith('commit:') || profile.role === 'manager' || !row.data) return row;
  // Tab Hiệu suất: trưởng bầy và nhân viên đều xem đủ cam kết đã duyệt của toàn phòng (chỉ số, không gồm kế hoạch).
  const performanceStaff=['lead','staff'].includes(profile.role)&&teamOf(profile)!==null?Object.fromEntries(Object.entries(row.data.staff||{}).filter(([,v])=>v.status==='approved'&&Number.isInteger(v.value)).map(([acc,v])=>[acc,{value:v.value,status:'approved'}])):{};
  return { ...row, data: { ...row.data, performanceStaff, staff: Object.fromEntries(Object.entries(row.data.staff || {}).filter(([acc]) => canViewCommitment(profile, acc))) } };
}
export function commitmentTarget(data, action, acc) {
  const value = action === 'sign' ? data?.manager : data?.staff?.[acc];
  if (!value) return null;
  return action === 'sign'
    ? { value: value.value, status: value.status, signedAt: value.signedAt || null }
    : { value: value.value, status: value.status, plan: value.plan || '', submittedAt: value.submittedAt || null, reviewedAt: value.reviewedAt || null };
}
export const canImportData = profile => ['manager', 'lead'].includes(profile?.role);
export const hasProcessingRequest = (note = {}) => !!note?.processingRequestedAt && !note?.cancellationApproved;
export const monthKey = (month, room = '__ALL__') => {
  if (!validDay(month + '-01') || typeof room !== 'string' || room.length > 100) throw new Error('Tháng / phòng cam kết không hợp lệ.');
  return 'commit:' + month + ':' + room;
};
export const stateSignature = rows => rows.map(r => r.key + ':' + r.revision).sort().join('|');
export function stateRows(state) {
  return Object.entries(state.revisions).map(([key, revision]) => ({ key, revision, data: key === 'snapshot' ? state.snapshot : key.startsWith('pending:') ? state.notes[key.slice(8)] : state.commitments[key.slice(7, 14)]?.[key.slice(15)] }));
}
export function mergeStateRows(state, incoming, removed = {}) {
  const rows = new Map(stateRows(state).map(row => [row.key, row]));
  const changed = [];
  for (const row of incoming) if (row.revision > (rows.get(row.key)?.revision || 0)) { rows.set(row.key, row); changed.push(row.key); }
  for (const [key, revision] of Object.entries(removed)) if (rows.get(key)?.revision === revision) { rows.delete(key); changed.push(key); }
  return { state: unpackState([...rows.values()]), changed };
}
export function unpackState(rows) {
  const state = { snapshot: null, commitments: {}, notes: {}, revisions: {}, signature: stateSignature(rows) };
  for (const row of rows) {
    state.revisions[row.key] = row.revision;
    if (row.key === 'snapshot') state.snapshot = row.data;
    if (row.key.startsWith('pending:')) state.notes[row.key.slice(8)] = row.data;
    if (row.key.startsWith('commit:')) {
      const month = row.key.slice(7, 14), room = row.key.slice(15);
      (state.commitments[month] ||= {})[room] = row.data;
    }
  }
  return state;
}
export function validateSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.data) || !snapshot.data.length || snapshot.data.length > 20000 || JSON.stringify(snapshot).length > 3000000) throw new Error('Dữ liệu nhập không hợp lệ hoặc vượt quá giới hạn 3 MB.');
  const types = ['Internet', 'Camera', 'Truyền hình'];
  if(snapshot.cancelledNet!=null&&(!Array.isArray(snapshot.cancelledNet)||snapshot.cancelledNet.length>20000))throw new Error('Lịch sử HĐ hủy không hợp lệ.');
  const cleanRows = source => source.map(row => {
    const id = typeof row.id === 'string' ? row.id.trim().toUpperCase() : '';
    if (!types.includes(row.type) || !/^[A-Z0-9][A-Z0-9._/-]{0,99}$/.test(id)) throw new Error('Mã hoặc loại hợp đồng không hợp lệ.');
    const result = { type: row.type, id };
    for (const field of ['date', 'created']) {
      const value = row[field] || '';
      if (value && !validDay(value)) throw new Error('Ngày hợp đồng không hợp lệ.');
      result[field] = value;
    }
    for (const field of ['room', 'staff', 'status', 'package', 'branch', 'customer', 'sourceExcel']) result[field] = String(row[field] || '').slice(0, 500);
    result.prepaid = Number(row.prepaid) || 0;
    if (row.type === 'Internet' && typeof row.netClbh === 'string') result.netClbh = row.netClbh.slice(0, 500);
    if (row.type === 'Internet' && typeof row.netCancelledAt === 'string' &&
        validDay(row.netCancelledAt.slice(0, 10)) &&
        /^(?:|T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)$/.test(row.netCancelledAt.slice(10))) {
      result.netCancelledAt = row.netCancelledAt;
    }
    if (row.vvip != null) result.vvip = row.vvip === true;
    return result;
  });
  const rows=cleanRows(snapshot.data),archive=cleanRows(snapshot.cancelledNet||[]);
  return { data: [...new Map(rows.map(r => [r.type + ':' + r.id, r])).values()], meta: snapshot.meta || {}, cancelledNet:mergeCancellationArchive(archive,rows) };
}
// Source files may cover any month/year. Keep omitted records for every service;
// update matching service + contract IDs, while notes and cancellation history stay separate.
export function mergeNetSnapshot(previous, incoming) {
  const next = validateSnapshot(incoming);
  const retained = (previous?.data || []).filter(row => ['Internet','Camera','Truyền hình'].includes(row.type));
  const merged = new Map(retained.map(row => [row.type + ':' + String(row.id).trim().toUpperCase(), row]));
  for (const row of next.data) merged.set(row.type + ':' + row.id, row);
  const cancelledNet=mergeCancellationArchive(previous?.cancelledNet,retained,next.data);
  return validateSnapshot({ data: [...merged.values()], meta: next.meta, cancelledNet });
}
export const isCancellationResult = value => ['hủy', 'huỷ'].includes(String(value || '').trim().toLocaleLowerCase('vi-VN'));
export const skipsOnlineAppointment = value => isCancellationResult(value) || ['dự kiến hủy', 'dự kiến huỷ'].includes(String(value || '').trim().toLocaleLowerCase('vi-VN').replace(/\s+/g, ' '));
export const requiresCancellationReason = value => skipsOnlineAppointment(value);
export function validateNote(value) {
  if (!value || typeof value !== 'object') throw new Error('Nội dung cập nhật không hợp lệ.');
  const skipAppointment = skipsOnlineAppointment(value.result), expected = value.expected ?? '';
  if ((!skipAppointment || expected !== '') && !validDay(expected)) throw new Error('Cần chọn ngày Online dự kiến hợp lệ.');
  const result = { expected };
  for (const field of ['timeSlot', 'action', 'result', 'source']) {
    const optional = field === 'timeSlot' && skipAppointment, text = value[field] ?? '';
    if (typeof text !== 'string' || (!optional && !text.trim()) || text.length > 300) throw new Error('Cần điền đủ các trường bắt buộc: nguyên nhân, kết quả, nguồn và mốc hẹn nếu không hủy.');
    result[field] = text.trim();
  }
  if (value.cancelReason != null && (typeof value.cancelReason !== 'string' || value.cancelReason.length > 1000)) throw new Error('Lý do hủy tối đa 1.000 ký tự.');
  result.cancelReason = String(value.cancelReason || '').trim();
  if (requiresCancellationReason(result.result) && !result.cancelReason) throw new Error('Vui lòng nhập lý do hủy hoặc dự kiến hủy hợp đồng.');
  return result;
}
