import { teamOf, reportDay } from '../js/dailyReportModel.js';
import { randomUUID } from 'node:crypto';
import { canAssignTasks, assignableProfiles, validateTask, resolveAssignees, ccProfiles, resolveCcs, validateTaskFile, normalizeLink, isTaskImage, TASK_FILE_BUCKET, TASK_FILE_LIMIT, TASK_ATTACHMENT_MAX } from '../js/staffTaskModel.js';
import { validatePlan, ownPlan, validateResults } from '../js/staffPlanModel.js';
import { DOCUMENT_TYPES, matchesDocumentHeader } from '../js/channelDocumentModel.js';

const check = result => { if (result.error) throw result.error; return result.data; };
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
const TASK_FIELDS = 'id,title,body,due_date,due_time,scope,target_team,created_by,created_at,cancelled_at,attachments,plan';
export const REACTION_KINDS = ['like', 'love', 'haha', 'wow', 'sad', 'angry'];
const reactionSummary = (list, me, people) => ({
  counts: Object.fromEntries(REACTION_KINDS.map(k => [k, list.filter(x => x.kind === k).length]).filter(([, n]) => n)),
  mine: list.find(x => x.user_id === me)?.kind || null,
  names: list.map(x => displayName(people.get(x.user_id)))
});
export const NOT_READY_CODES = ['42P01', 'PGRST205', 'PGRST202', '42883'];

export const isTaskRequest = req => (req.method === 'GET' && req.query?.tasks === 'mine') || (req.method === 'POST' && typeof req.body?.action === 'string' && req.body.action.startsWith('task-'));

// Người được Cc: xem việc, tệp và mọi trao đổi của việc đó, không trả lời hay bấm hoàn tất.
const isCc = async (admin, taskId, userId) => !!check(await admin.from('staff_task_ccs').select('task_id').eq('task_id', taskId).eq('user_id', userId).maybeSingle());

async function loadProfiles(admin) {
  return check(await admin.from('profiles').select('id,acc,full_name,role'));
}

class InputError extends Error {}
const publicAttachments = list => (list || []).map(({ path, ...item }) => item);

// Checks attachments sent with a task or a reply. Files must already be uploaded by this caller
// (path is built from the caller id, never taken from the client) and match their declared type and size.
async function readAttachments(admin, caller, input) {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > TASK_ATTACHMENT_MAX) throw new InputError('Tối đa ' + TASK_ATTACHMENT_MAX + ' đính kèm mỗi lần.');
  const out = [];
  for (const item of input) {
    if (item?.type === 'link') { try { out.push({ type: 'link', url: normalizeLink(item.url) }); } catch (error) { throw new InputError(error.message); } continue; }
    if (item?.type !== 'file' || !uuid(item.id)) throw new InputError('Đính kèm không hợp lệ.');
    let file; try { file = validateTaskFile(item, DOCUMENT_TYPES); } catch (error) { throw new InputError(error.message); }
    const path = caller.id + '/' + item.id.toLowerCase() + '.' + file.extension;
    const info = await admin.storage.from(TASK_FILE_BUCKET).info(path);
    if (info.error || Number(info.data?.size ?? info.data?.metadata?.size) !== file.size) throw new InputError('Tệp "' + file.fileName + '" chưa tải lên xong. Anh/chị thử lại.');
    const signed = check(await admin.storage.from(TASK_FILE_BUCKET).createSignedUrl(path, 60));
    const response = await fetch(signed.signedUrl, { headers: { Range: 'bytes=0-31' }, signal: AbortSignal.timeout(10000) });
    if (!response.ok || !response.body) throw new InputError('Chưa kiểm tra được tệp vừa tải. Anh/chị thử lại.');
    const reader = response.body.getReader(), bytes = [];
    try { while (bytes.length < 12) { const chunk = await reader.read(); if (chunk.done) break; bytes.push(...chunk.value.slice(0, 32 - bytes.length)); } } finally { await reader.cancel(); }
    if (!matchesDocumentHeader(file.extension, bytes)) throw new InputError('Nội dung tệp "' + file.fileName + '" không đúng định dạng.');
    out.push({ type: 'file', id: item.id.toLowerCase(), name: file.fileName, ext: file.extension, size: file.size, image: isTaskImage(file.extension), path });
  }
  return out;
}

export async function handleStaffTasks(req, res, { admin, caller }) {
  try {
    if (req.method === 'GET') return res.status(200).json(await readTasks(admin, caller));
    const input = req.body || {};
    if (input.action === 'task-create') {
      if (!canAssignTasks(caller)) return fail(res, 403, 'Chỉ Trưởng phòng và Trưởng Bầy được giao việc.');
      if (!uuid(input.request_id)) return fail(res, 400, 'Yêu cầu giao việc không hợp lệ.');
      let task, target, ccs, plan = null;
      try {
        task = validateTask(input.plan ? { ...input, due_date: input.plan.end, due_time: null } : input); const profiles = await loadProfiles(admin);
        target = resolveAssignees(caller, profiles, input); ccs = resolveCcs(caller, profiles, input, target.ids);
        if (input.plan) plan = validatePlan(input.plan, task.body, reportDay(), target.ids);
      }
      catch (error) { if (error.code) throw error; return fail(res, 400, error.message); }
      const attachments = await readAttachments(admin, caller, input.attachments);
      const id = check(await admin.rpc('create_staff_task', { p_title: task.title, p_body: task.body, p_due: task.due_date, p_scope: task.scope, p_team: target.team, p_creator: caller.id, p_request: input.request_id, p_assignees: target.ids, p_ccs: ccs }));
      const extra = { ...(attachments.length ? { attachments } : {}), ...(task.due_time ? { due_time: task.due_time } : {}), ...(plan ? { plan } : {}) };
      if (Object.keys(extra).length) check(await admin.from('staff_tasks').update(extra).eq('id', id).eq('created_by', caller.id));
      return res.status(201).json({ id, assigned: target.ids.length, cc: ccs.length });
    }
    if (input.action === 'task-file-prepare') {
      let file; try { file = validateTaskFile(input, DOCUMENT_TYPES); } catch (error) { return fail(res, 400, error.message); }
      const id = randomUUID(), path = caller.id + '/' + id + '.' + file.extension;
      const upload = check(await admin.storage.from(TASK_FILE_BUCKET).createSignedUploadUrl(path, { upsert: false }));
      return res.status(200).json({ id, path, token: upload.token, bucket: TASK_FILE_BUCKET, mime: file.mime, maxSize: TASK_FILE_LIMIT });
    }
    if (input.action === 'task-file-url') {
      if (!uuid(input.task_id) || !uuid(input.file_id)) return fail(res, 400, 'Tệp không hợp lệ.');
      const fileId = input.file_id.toLowerCase();
      const task = check(await admin.from('staff_tasks').select('id,created_by,attachments').eq('id', input.task_id).maybeSingle());
      if (!task) return fail(res, 404, 'Không tìm thấy tệp.');
      const isAssignee = !!check(await admin.from('staff_task_assignees').select('task_id').eq('task_id', task.id).eq('assignee_id', caller.id).maybeSingle());
      const lead = caller.id === task.created_by || caller.role === 'manager' || await isCc(admin, task.id, caller.id);
      let file = (task.attachments || []).find(a => a.type === 'file' && a.id === fileId);
      if (file && !lead && !isAssignee) file = null;
      if (!file) {
        const messages = check(await admin.from('staff_task_messages').select('assignee_id,attachments').eq('task_id', task.id).neq('attachments', '[]').limit(500));
        const message = messages.find(m => (m.attachments || []).some(a => a.type === 'file' && a.id === fileId));
        if (message && (lead || message.assignee_id === caller.id)) file = message.attachments.find(a => a.id === fileId);
      }
      if (!file) return fail(res, 404, 'Không tìm thấy tệp hoặc không có quyền xem.');
      const signed = check(await admin.storage.from(TASK_FILE_BUCKET).createSignedUrl(file.path, 600, input.download ? { download: file.name } : {}));
      return res.status(200).json({ url: signed.signedUrl });
    }
    if (['task-done', 'task-undo'].includes(input.action)) {
      if (!uuid(input.task_id)) return fail(res, 400, 'Công việc không hợp lệ.');
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (note.length > 1000) return fail(res, 400, 'Ghi chú tối đa 1.000 ký tự.');
      const task = check(await admin.from('staff_tasks').select('id,cancelled_at,created_by').eq('id', input.task_id).maybeSingle());
      if (!task || task.cancelled_at) return fail(res, 409, 'Công việc đã được hủy hoặc không còn tồn tại.');
      // Người giao việc (hoặc Trưởng phòng) bấm Hoàn tất / Mở lại thay cho từng nhân sự.
      const target = input.assignee_id || caller.id;
      if (!uuid(target)) return fail(res, 400, 'Công việc không hợp lệ.');
      if (target !== caller.id && caller.id !== task.created_by && caller.role !== 'manager') return fail(res, 403, 'Chỉ người giao việc được xác nhận hoàn tất.');
      const now = new Date().toISOString();
      const byOther = target !== caller.id ? 'Người giao xác nhận hoàn tất' : '';
      const patch = input.action === 'task-done' ? { done_at: now, done_note: note || byOther || null } : { done_at: null, done_note: null };
      const rows = check(await admin.from('staff_task_assignees').update(patch).eq('task_id', input.task_id).eq('assignee_id', target).select('task_id'));
      if (!rows.length) return fail(res, 403, 'Công việc này không giao cho anh/chị.');
      if (target === caller.id) await admin.from('staff_task_assignees').update({ seen_at: now }).eq('task_id', input.task_id).eq('assignee_id', caller.id).is('seen_at', null);
      return res.status(200).json({ ok: true });
    }
    if (input.action === 'task-result') {
      const target = input.assignee_id || caller.id;
      if (!uuid(input.task_id) || !uuid(target)) return fail(res, 400, 'Kế hoạch không hợp lệ.');
      const task = check(await admin.from('staff_tasks').select('id,cancelled_at,created_by,plan').eq('id', input.task_id).maybeSingle());
      if (!task || task.cancelled_at || !task.plan) return fail(res, 409, 'Kế hoạch đã được hủy hoặc không còn tồn tại.');
      if (target !== caller.id && caller.id !== task.created_by && caller.role !== 'manager') return fail(res, 403, 'Chỉ người được giao hoặc người giao được cập nhật kết quả.');
      let results; try { results = validateResults(task.plan, target, input.results); } catch (error) { return fail(res, 400, error.message); }
      const rows = check(await admin.from('staff_task_assignees').update({ results }).eq('task_id', task.id).eq('assignee_id', target).select('task_id'));
      if (!rows.length) return fail(res, 403, 'Kế hoạch này không giao cho anh/chị.');
      return res.status(200).json({ ok: true });
    }
    if (input.action === 'task-seen') {
      if (!Array.isArray(input.task_ids) || input.task_ids.length > 200 || !input.task_ids.every(uuid)) return fail(res, 400, 'Danh sách công việc không hợp lệ.');
      if (input.task_ids.length) check(await admin.from('staff_task_assignees').update({ seen_at: new Date().toISOString() }).eq('assignee_id', caller.id).is('seen_at', null).in('task_id', input.task_ids));
      if (input.cc_ids != null) {
        if (!Array.isArray(input.cc_ids) || input.cc_ids.length > 200 || !input.cc_ids.every(uuid)) return fail(res, 400, 'Danh sách công việc không hợp lệ.');
        if (input.cc_ids.length) check(await admin.from('staff_task_ccs').update({ seen_at: new Date().toISOString() }).eq('user_id', caller.id).is('seen_at', null).in('task_id', input.cc_ids));
      }
      return res.status(200).json({ ok: true });
    }
    if (['task-thread', 'task-reply', 'task-react'].includes(input.action)) {
      const assigneeId = input.assignee_id || caller.id;
      if (!uuid(input.task_id) || !uuid(assigneeId)) return fail(res, 400, 'Công việc không hợp lệ.');
      const task = check(await admin.from('staff_tasks').select('id,created_by,cancelled_at').eq('id', input.task_id).maybeSingle());
      const link = task && check(await admin.from('staff_task_assignees').select('task_id').eq('task_id', task.id).eq('assignee_id', assigneeId).maybeSingle());
      if (!task || !link) return fail(res, 404, 'Không tìm thấy công việc.');
      if (caller.id !== assigneeId && caller.id !== task.created_by && caller.role !== 'manager') {
        if (!await isCc(admin, task.id, caller.id)) return fail(res, 403, 'Không có quyền xem trao đổi này.');
        if (input.action !== 'task-thread') return fail(res, 403, 'Anh/chị được Cc nên chỉ xem trao đổi.');
      }
      const thread = { task_id: task.id, assignee_id: assigneeId };
      if (input.action === 'task-reply') {
        if (task.cancelled_at) return fail(res, 409, 'Công việc đã được hủy.');
        const body = typeof input.body === 'string' ? input.body.trim() : '';
        if (body.length > 2000 || !uuid(input.request_id)) return fail(res, 400, 'Nội dung tối đa 2.000 ký tự.');
        const existing = check(await admin.from('staff_task_messages').select('id').eq('author_id', caller.id).eq('request_id', input.request_id).maybeSingle());
        if (!existing) {
          const attachments = await readAttachments(admin, caller, input.attachments);
          if (!body && !attachments.length) return fail(res, 400, 'Nhập nội dung hoặc đính kèm ảnh, tệp, link.');
          const result = await admin.from('staff_task_messages').insert({ ...thread, author_id: caller.id, body, attachments, request_id: input.request_id });
          if (result.error && result.error.code !== '23505') throw result.error;
        }
      }
      if (input.action === 'task-react') {
        // Cảm xúc kiểu Facebook: mỗi người 1 cảm xúc / tin; kind rỗng = bỏ cảm xúc.
        if (!uuid(input.message_id) || (input.kind && !REACTION_KINDS.includes(input.kind))) return fail(res, 400, 'Cảm xúc không hợp lệ.');
        const msg = check(await admin.from('staff_task_messages').select('id').eq('id', input.message_id).eq('task_id', task.id).eq('assignee_id', assigneeId).maybeSingle());
        if (!msg) return fail(res, 404, 'Không tìm thấy tin trao đổi.');
        if (input.kind) check(await admin.from('staff_task_reactions').upsert({ message_id: msg.id, user_id: caller.id, kind: input.kind, created_at: new Date().toISOString() }, { onConflict: 'message_id,user_id' }));
        else check(await admin.from('staff_task_reactions').delete().eq('message_id', msg.id).eq('user_id', caller.id));
      }
      const messages = check(await admin.from('staff_task_messages').select('id,author_id,body,attachments,created_at').eq('task_id', task.id).eq('assignee_id', assigneeId).order('created_at').limit(300));
      let reactions = [];
      if (messages.length) {
        const r = await admin.from('staff_task_reactions').select('message_id,user_id,kind').in('message_id', messages.map(m => m.id));
        if (r.error && !NOT_READY_CODES.includes(r.error.code)) throw r.error;
        reactions = Array.isArray(r.data) ? r.data : [];
      }
      const now = new Date().toISOString();
      if (caller.id === assigneeId) check(await admin.from('staff_task_assignees').update({ assignee_read_at: now, seen_at: now }).eq('task_id', task.id).eq('assignee_id', assigneeId));
      else if (caller.id === task.created_by) check(await admin.from('staff_task_assignees').update({ creator_read_at: now }).eq('task_id', task.id).eq('assignee_id', assigneeId));
      const people = new Map((await loadProfiles(admin)).map(p => [p.id, p]));
      return res.status(200).json({ messages: messages.map(m => ({ ...m, attachments: publicAttachments(m.attachments), author: displayName(people.get(m.author_id)), mine: m.author_id === caller.id, reactions: reactionSummary(reactions.filter(x => x.message_id === m.id), caller.id, people) })) });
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
    if (error instanceof InputError) return fail(res, 400, error.message);
    if (NOT_READY_CODES.includes(error.code)) return fail(res, 503, 'Tính năng giao việc chưa sẵn sàng trên máy chủ.', { ready: false });
    console.error('staff-tasks:', error.code || error.name || 'server-error');
    return fail(res, 500, 'Chưa thể tải hoặc lưu công việc. Vui lòng thử lại.');
  }
}

const displayName = p => p?.acc || (p?.role === 'manager' ? 'Trưởng phòng' : p?.full_name || 'Tài khoản đã ngừng');
const after = (time, mark) => !mark || Date.parse(time) > Date.parse(mark);

const CC_FIELDS = 'ccs:staff_task_ccs(user_id,seen_at)';

async function readTasks(admin, caller) {
  const mine = check(await admin.from('staff_task_assignees').select('task_id,seen_at,done_at,done_note,results,assignee_read_at,task:staff_tasks!inner(' + TASK_FIELDS + ',' + CC_FIELDS + ')').eq('assignee_id', caller.id).order('done_at', { ascending: false, nullsFirst: true }).limit(300))
    .filter(row => !row.task.cancelled_at);
  const canAssign = canAssignTasks(caller);
  let created = [];
  if (canAssign) {
    let query = admin.from('staff_tasks').select(TASK_FIELDS + ',assignees:staff_task_assignees(assignee_id,seen_at,done_at,done_note,results,creator_read_at),' + CC_FIELDS).is('cancelled_at', null);
    if (caller.role !== 'manager') query = query.eq('created_by', caller.id);
    created = check(await query.order('created_at', { ascending: false }).limit(100));
  }
  const myMessages = check(await admin.from('staff_task_messages').select('task_id,author_id,created_at').eq('assignee_id', caller.id).limit(3000));
  const createdMessages = created.length ? check(await admin.from('staff_task_messages').select('task_id,assignee_id,author_id,body,created_at').in('task_id', created.map(t => t.id)).order('created_at').limit(3000)) : [];
  const ccRows = check(await admin.from('staff_task_ccs').select('seen_at,task:staff_tasks!inner(' + TASK_FIELDS + ',assignees:staff_task_assignees(assignee_id,seen_at,done_at,done_note,results),' + CC_FIELDS + ')').eq('user_id', caller.id).is('task.cancelled_at', null).order('created_at', { ascending: false }).limit(100));
  const ccMessages = ccRows.length ? check(await admin.from('staff_task_messages').select('task_id,assignee_id').in('task_id', ccRows.map(r => r.task.id)).limit(3000)) : [];
  const profiles = await loadProfiles(admin);
  const byId = new Map(profiles.map(p => [p.id, p]));
  const name = id => displayName(byId.get(id));
  const ccNames = list => (list || []).map(c => ({ name: name(c.user_id), seen_at: c.seen_at })).sort((a, b) => a.name.localeCompare(b.name));
  const byTeam = (a, b) => (a.team || 9) - (b.team || 9) || a.name.localeCompare(b.name);
  const cc = ccRows.map(({ seen_at, task }) => ({ ...task, seen_at, attachments: publicAttachments(task.attachments), from: name(task.created_by), ccs: ccNames(task.ccs),
    assignees: task.assignees.map(a => ({ ...a, name: name(a.assignee_id), acc: byId.get(a.assignee_id)?.acc || '', team: teamOf(byId.get(a.assignee_id) || {}), reply_count: ccMessages.filter(m => m.task_id === task.id && m.assignee_id === a.assignee_id).length })).sort(byTeam) }));
  const assigned = mine.filter(row => !row.done_at || Date.now() - Date.parse(row.done_at) < 30 * 86400000).map(row => {
    const thread = myMessages.filter(m => m.task_id === row.task_id);
    return { ...row.task, plan: ownPlan(row.task.plan, caller.id), ccs: ccNames(row.task.ccs), attachments: publicAttachments(row.task.attachments), seen_at: row.seen_at, done_at: row.done_at, done_note: row.done_note, results: row.results || {}, from: name(row.task.created_by), reply_count: thread.length, unread_replies: thread.filter(m => m.author_id !== caller.id && after(m.created_at, row.assignee_read_at)).length };
  });
  const repliesInbox = [];
  const createdOut = created.map(task => ({ ...task, ccs: ccNames(task.ccs), attachments: publicAttachments(task.attachments), from: name(task.created_by), own: task.created_by === caller.id, assignees: task.assignees.map(a => {
    const thread = createdMessages.filter(m => m.task_id === task.id && m.assignee_id === a.assignee_id);
    const unread = task.created_by === caller.id ? thread.filter(m => m.author_id === a.assignee_id && after(m.created_at, a.creator_read_at)) : [];
    if (unread.length) repliesInbox.push({ task_id: task.id, title: task.title, assignee_id: a.assignee_id, name: name(a.assignee_id), unread: unread.length, last_body: unread.at(-1).body.slice(0, 200) || 'Đã gửi đính kèm', last_at: unread.at(-1).created_at });
    const { creator_read_at, ...rest } = a;
    return { ...rest, name: name(a.assignee_id), acc: byId.get(a.assignee_id)?.acc || '', team: teamOf(byId.get(a.assignee_id) || {}), reply_count: thread.length, unread: unread.length };
  }).sort(byTeam) }));
  const person = p => ({ id: p.id, acc: p.acc, full_name: p.full_name, team: teamOf(p) }), byAcc = (a, b) => a.team - b.team || a.acc.localeCompare(b.acc);
  return {
    ready: true, today: reportDay(), canAssign, isManager: caller.role === 'manager', myTeam: teamOf(caller), myAcc: caller.acc || '',
    assigned, cc, repliesInbox: repliesInbox.sort((a, b) => Date.parse(b.last_at) - Date.parse(a.last_at)),
    created: createdOut,
    people: canAssign ? assignableProfiles(caller, profiles).map(person).sort(byAcc) : [],
    ccPeople: ccProfiles(caller, profiles).map(person).sort(byAcc),
  };
}
