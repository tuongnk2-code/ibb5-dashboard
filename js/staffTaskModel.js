import { teamOf, validDay } from './dailyReportModel.js';

export const TASK_SCOPES = ['person', 'team', 'all'];
export const TASK_SCOPE_LABEL = { person: 'Nhân sự được chọn', team: 'Cả bầy', all: 'Cả phòng' };
export const canAssignTasks = caller => caller?.role === 'manager' || (caller?.role === 'lead' && teamOf(caller) !== null);

// Who may receive tasks from this caller: active Trưởng Bầy/Nhân viên with an Acc, never CTV or the caller.
export function assignableProfiles(caller, profiles) {
  if (!canAssignTasks(caller)) return [];
  const team = caller.role === 'lead' ? teamOf(caller) : null;
  return profiles.filter(p => p.id !== caller.id && ['lead', 'staff'].includes(p.role) && p.acc && teamOf(p) !== null && (team === null || teamOf(p) === team));
}

export function validateTask(input) {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const body = typeof input?.body === 'string' ? input.body.trim() : '';
  if (!title || title.length > 200) throw new Error('Nhập tên công việc từ 1 đến 200 ký tự.');
  if (body.length > 2000) throw new Error('Nội dung tối đa 2.000 ký tự.');
  const due = input.due_date ? input.due_date : null;
  if (due !== null && !validDay(due)) throw new Error('Hạn hoàn thành không hợp lệ.');
  const dueTime = input.due_time ? String(input.due_time).slice(0, 5) : null;
  if (dueTime !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) throw new Error('Giờ hạn không hợp lệ.');
  if (dueTime !== null && due === null) throw new Error('Chọn ngày hạn trước khi chọn giờ hạn.');
  if (!TASK_SCOPES.includes(input.scope)) throw new Error('Chọn người nhận việc.');
  return { title, body, due_date: due, due_time: dueTime, scope: input.scope };
}

// Returns the recipient ids and team for a task, limited to what the caller may assign.
export function resolveAssignees(caller, profiles, input) {
  const allowed = assignableProfiles(caller, profiles);
  let team = null, chosen;
  if (input.scope === 'all') {
    if (caller.role !== 'manager') throw new Error('Chỉ Trưởng phòng giao việc cho cả phòng.');
    chosen = allowed;
  } else if (input.scope === 'team') {
    team = caller.role === 'lead' ? teamOf(caller) : Number(input.team);
    if (!Number.isInteger(team) || team < 1 || team > 9) throw new Error('Chọn bầy nhận việc.');
    chosen = allowed.filter(p => teamOf(p) === team);
  } else {
    const ids = Array.isArray(input.assignee_ids) ? new Set(input.assignee_ids) : new Set();
    chosen = allowed.filter(p => ids.has(p.id));
    if (chosen.length !== ids.size) throw new Error('Có nhân sự ngoài phạm vi được giao việc.');
  }
  if (!chosen.length) throw new Error('Chưa có nhân sự nhận việc.');
  return { team, ids: chosen.map(p => p.id) };
}

// Cc: anyone in the department who can receive tasks (any bầy, also for Trưởng Bầy), only to follow the task.
export function ccProfiles(caller, profiles) {
  if (!canAssignTasks(caller)) return [];
  return profiles.filter(p => p.id !== caller.id && ['lead', 'staff'].includes(p.role) && p.acc && teamOf(p) !== null);
}
export function resolveCcs(caller, profiles, input, assigneeIds) {
  if (input.cc_ids == null) return [];
  if (!Array.isArray(input.cc_ids)) throw new Error('Danh sách Cc không hợp lệ.');
  const ids = new Set(input.cc_ids), chosen = ccProfiles(caller, profiles).filter(p => ids.has(p.id));
  if (chosen.length !== ids.size) throw new Error('Có nhân sự không Cc được.');
  return chosen.map(p => p.id).filter(id => !assigneeIds.includes(id));
}

// Attachments on a task or a reply: files uploaded to a private bucket (path = owner/id.ext) and http(s) links.
export const TASK_FILE_BUCKET = 'staff-task-files';
export const TASK_FILE_LIMIT = 20 * 1024 * 1024;
export const TASK_ATTACHMENT_MAX = 6;
export const TASK_FILE_ACCEPT = '.pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const isTaskImage = ext => ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
export function validateTaskFile(input, types) {
  const fileName = String(input?.fileName || '').trim().slice(-120), extension = fileName.split('.').at(-1).toLowerCase(), mime = types[extension];
  if (!fileName || /[\x00-\x1f/\\]/.test(fileName) || !mime || !fileName.includes('.')) throw new Error('Chỉ đính kèm ảnh (JPG, PNG, WebP), PDF, Word, Excel, PowerPoint.');
  if (!Number.isInteger(input.size) || input.size <= 0 || input.size > TASK_FILE_LIMIT) throw new Error('Mỗi tệp tối đa 20 MB và phải có nội dung.');
  return { fileName, extension, mime, size: input.size };
}
export function normalizeLink(value) {
  let text = String(value || '').trim(); if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
  let url; try { url = new URL(text); } catch { throw new Error('Link không hợp lệ.'); }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.href.length > 600 || url.username || url.password) throw new Error('Link không hợp lệ (chỉ nhận http/https).');
  return url.href;
}

export const taskProgress = assignees => ({ done: assignees.filter(a => a.done_at).length, total: assignees.length });
// Quá hạn: qua ngày hạn, hoặc đúng ngày hạn mà đã qua giờ hạn (giờ Việt Nam). Không có giờ hạn = hết ngày đó.
export const vnClock = (now = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
export const isOverdue = (task, today, clock = vnClock()) => !!task.due_date && (task.due_date < today || (task.due_date === today && !!task.due_time && String(task.due_time).slice(0, 5) < clock));
// Nhãn hạn: "16/12 17:00" hoặc "16/12" khi không có giờ.
export const dueLabel = task => !task?.due_date ? '' : task.due_date.split('-').reverse().slice(0, 2).join('/') + (task.due_time ? ' ' + String(task.due_time).slice(0, 5) : '');
