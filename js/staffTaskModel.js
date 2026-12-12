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
  if (!TASK_SCOPES.includes(input.scope)) throw new Error('Chọn người nhận việc.');
  return { title, body, due_date: due, scope: input.scope };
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

export const taskProgress = assignees => ({ done: assignees.filter(a => a.done_at).length, total: assignees.length });
export const isOverdue = (task, today) => !!task.due_date && task.due_date < today;
