import { teamOf, reportDay } from '../js/dailyReportModel.js';
import { canAssignTasks, assignableProfiles, validateTask, resolveAssignees } from '../js/staffTaskModel.js';

const check = result => { if (result.error) throw result.error; return result.data; };
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
const TASK_FIELDS = 'id,title,body,due_date,scope,target_team,created_by,created_at,cancelled_at';
export const NOT_READY_CODES = ['42P01', 'PGRST205', 'PGRST202', '42883'];

export const isTaskRequest = req => (req.method === 'GET' && req.query?.tasks === 'mine') || (req.method === 'POST' && typeof req.body?.action === 'string' && req.body.action.startsWith('task-'));

async function loadProfiles(admin) {
  return check(await admin.from('profiles').select('id,acc,full_name,role'));
}

export async function handleStaffTasks(req, res, { admin, caller }) {
  try {
    if (req.method === 'GET') return res.status(200).json(await readTasks(admin, caller));
    const input = req.body || {};
    if (input.action === 'task-create') {
      if (!canAssignTasks(caller)) return fail(res, 403, 'Chỉ Trưởng phòng và Trưởng Bầy được giao việc.');
      if (!uuid(input.request_id)) return fail(res, 400, 'Yêu cầu giao việc không hợp lệ.');
      let task, target;
      try { task = validateTask(input); target = resolveAssignees(caller, await loadProfiles(admin), input); }
      catch (error) { if (error.code) throw error; return fail(res, 400, error.message); }
      const id = check(await admin.rpc('create_staff_task', { p_title: task.title, p_body: task.body, p_due: task.due_date, p_scope: task.scope, p_team: target.team, p_creator: caller.id, p_request: input.request_id, p_assignees: target.ids }));
      return res.status(201).json({ id, assigned: target.ids.length });
    }
    if (['task-done', 'task-undo'].includes(input.action)) {
      if (!uuid(input.task_id)) return fail(res, 400, 'Công việc không hợp lệ.');
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (note.length > 1000) return fail(res, 400, 'Ghi chú tối đa 1.000 ký tự.');
      const task = check(await admin.from('staff_tasks').select('id,cancelled_at').eq('id', input.task_id).maybeSingle());
      if (!task || task.cancelled_at) return fail(res, 409, 'Công việc đã được hủy hoặc không còn tồn tại.');
      const now = new Date().toISOString();
      const patch = input.action === 'task-done' ? { done_at: now, done_note: note || null } : { done_at: null, done_note: null };
      const rows = check(await admin.from('staff_task_assignees').update(patch).eq('task_id', input.task_id).eq('assignee_id', caller.id).select('task_id'));
      if (!rows.length) return fail(res, 403, 'Công việc này không giao cho anh/chị.');
      await admin.from('staff_task_assignees').update({ seen_at: now }).eq('task_id', input.task_id).eq('assignee_id', caller.id).is('seen_at', null);
      return res.status(200).json({ ok: true });
    }
    if (input.action === 'task-seen') {
      if (!Array.isArray(input.task_ids) || input.task_ids.length > 200 || !input.task_ids.every(uuid)) return fail(res, 400, 'Danh sách công việc không hợp lệ.');
      if (input.task_ids.length) check(await admin.from('staff_task_assignees').update({ seen_at: new Date().toISOString() }).eq('assignee_id', caller.id).is('seen_at', null).in('task_id', input.task_ids));
      return res.status(200).json({ ok: true });
    }
    if (input.action === 'task-cancel') {
      if (!uuid(input.task_id)) return fail(res, 400, 'Công việc không hợp lệ.');
      const task = check(await admin.from('staff_tasks').select('id,created_by,cancelled_at').eq('id', input.task_id).maybeSingle());
      if (!task) return fail(res, 404, 'Không tìm thấy công việc.');
      if (task.created_by !== caller.id && caller.role !== 'manager') return fail(res, 403, 'Chỉ người giao việc hoặc Trưởng phòng được hủy.');
      if (!task.cancelled_at) check(await admin.from('staff_tasks').update({ cancelled_at: new Date().toISOString() }).eq('id', task.id));
      return res.status(200).json({ ok: true });
    }
    return fail(res, 400, 'Thao tác công việc không hợp lệ.');
  } catch (error) {
    if (NOT_READY_CODES.includes(error.code)) return fail(res, 503, 'Tính năng giao việc chưa sẵn sàng trên máy chủ.', { ready: false });
    console.error('staff-tasks:', error.code || error.name || 'server-error');
    return fail(res, 500, 'Chưa thể tải hoặc lưu công việc. Vui lòng thử lại.');
  }
}

async function readTasks(admin, caller) {
  const mine = check(await admin.from('staff_task_assignees').select('task_id,seen_at,done_at,done_note,task:staff_tasks!inner(' + TASK_FIELDS + ')').eq('assignee_id', caller.id).order('done_at', { ascending: false, nullsFirst: true }).limit(300))
    .filter(row => !row.task.cancelled_at);
  const canAssign = canAssignTasks(caller);
  let created = [];
  if (canAssign) {
    let query = admin.from('staff_tasks').select(TASK_FIELDS + ',assignees:staff_task_assignees(assignee_id,seen_at,done_at,done_note)').is('cancelled_at', null);
    if (caller.role !== 'manager') query = query.eq('created_by', caller.id);
    created = check(await query.order('created_at', { ascending: false }).limit(100));
  }
  const profiles = await loadProfiles(admin);
  const byId = new Map(profiles.map(p => [p.id, p]));
  const name = id => { const p = byId.get(id); return p?.acc || (p?.role === 'manager' ? 'Trưởng phòng' : p?.full_name || 'Tài khoản đã ngừng'); };
  const assigned = mine.filter(row => !row.done_at || Date.now() - Date.parse(row.done_at) < 30 * 86400000).map(row => ({ ...row.task, seen_at: row.seen_at, done_at: row.done_at, done_note: row.done_note, from: name(row.task.created_by) }));
  return {
    ready: true, today: reportDay(), canAssign, isManager: caller.role === 'manager', myTeam: teamOf(caller),
    assigned,
    created: created.map(task => ({ ...task, from: name(task.created_by), assignees: task.assignees.map(a => ({ ...a, name: name(a.assignee_id), team: teamOf(byId.get(a.assignee_id) || {}) })).sort((a, b) => (a.team || 9) - (b.team || 9) || a.name.localeCompare(b.name)) })),
    people: canAssign ? assignableProfiles(caller, profiles).map(p => ({ id: p.id, acc: p.acc, full_name: p.full_name, team: teamOf(p) })).sort((a, b) => a.team - b.team || a.acc.localeCompare(b.acc)) : [],
  };
}
