import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { assignableProfiles, resolveAssignees, resolveCcs, validateTask, taskProgress, isOverdue, dueLabel } from '../js/staffTaskModel.js';

const manager = { id: randomUUID(), role: 'manager', acc: '' };
const lead2 = { id: randomUUID(), role: 'lead', acc: 'DNG.Hoantt' };
const tien = { id: randomUUID(), role: 'staff', acc: 'DNG.Tienna2' };
const nam = { id: randomUUID(), role: 'staff', acc: 'DNG.Namnh170' };
const vy = { id: randomUUID(), role: 'staff', acc: 'DNG.Vypv' };
const lead3 = { id: randomUUID(), role: 'lead', acc: 'DNG.HoaNTB6' };
const ctv = { id: randomUUID(), role: 'ctv', acc: '' };
const people = [manager, lead2, tien, nam, vy, lead3, ctv];

test('scope: manager assigns everyone except CTV/self; lead only own bầy', () => {
  assert.deepEqual(assignableProfiles(manager, people).map(p => p.id).sort(), [lead2, tien, nam, vy, lead3].map(p => p.id).sort());
  assert.deepEqual(assignableProfiles(lead2, people).map(p => p.id).sort(), [tien, nam].map(p => p.id).sort());
  assert.deepEqual(assignableProfiles(tien, people), []);
  assert.deepEqual(assignableProfiles(ctv, people), []);
});

test('resolve recipients for cả phòng, một bầy và từng nhân sự', () => {
  assert.equal(resolveAssignees(manager, people, { scope: 'all' }).ids.length, 5);
  assert.deepEqual(resolveAssignees(manager, people, { scope: 'team', team: 2 }), { team: 2, ids: [lead2.id, tien.id, nam.id] });
  assert.deepEqual(resolveAssignees(lead2, people, { scope: 'team', team: 3 }), { team: 2, ids: [tien.id, nam.id] }, 'lead is pinned to own bầy');
  assert.throws(() => resolveAssignees(lead2, people, { scope: 'all' }), /cả phòng/);
  assert.throws(() => resolveAssignees(lead2, people, { scope: 'person', assignee_ids: [vy.id] }), /ngoài phạm vi/);
  assert.throws(() => resolveAssignees(manager, people, { scope: 'person', assignee_ids: [ctv.id] }), /ngoài phạm vi/);
  assert.deepEqual(resolveAssignees(manager, people, { scope: 'person', assignee_ids: [vy.id, tien.id] }).ids, [tien.id, vy.id]);
});

test('Cc: any bầy for TP and Trưởng Bầy, never CTV, self or people already assigned', () => {
  assert.deepEqual(resolveCcs(lead2, people, { cc_ids: [vy.id, tien.id] }, [tien.id]), [vy.id]);
  assert.deepEqual(resolveCcs(manager, people, {}, []), []);
  for (const bad of [ctv, lead2]) assert.throws(() => resolveCcs(lead2, people, { cc_ids: [bad.id] }, []), /không Cc được/);
});

test('validate task input', () => {
  assert.deepEqual(validateTask({ title: '  Gọi khách  ', body: '', due_date: '', scope: 'all' }), { title: 'Gọi khách', body: '', due_date: null, due_time: null, scope: 'all' });
  assert.equal(validateTask({ title: 'x', scope: 'all', due_date: '2026-12-16', due_time: '17:00' }).due_time, '17:00');
  assert.throws(() => validateTask({ title: 'x', scope: 'all', due_date: '2026-12-16', due_time: '25:00' }), /Giờ hạn/);
  assert.throws(() => validateTask({ title: 'x', scope: 'all', due_time: '17:00' }), /ngày hạn/);
  assert.throws(() => validateTask({ title: ' ', scope: 'all' }), /tên công việc/);
  assert.throws(() => validateTask({ title: 'x', scope: 'all', due_date: '2026-02-30' }), /Hạn/);
  assert.throws(() => validateTask({ title: 'x', scope: 'nobody' }), /người nhận/);
  assert.deepEqual(taskProgress([{ done_at: 'x' }, { done_at: null }]), { done: 1, total: 2 });
  assert.equal(isOverdue({ due_date: '2026-12-11' }, '2026-12-12'), true);
  assert.equal(isOverdue({ due_date: '2026-12-12' }, '2026-12-12'), false);
  assert.equal(isOverdue({ due_date: '2026-12-12', due_time: '17:00:00' }, '2026-12-12', '16:59'), false);
  assert.equal(isOverdue({ due_date: '2026-12-12', due_time: '17:00:00' }, '2026-12-12', '17:01'), true);
  assert.equal(isOverdue({ due_date: '2026-12-12' }, '2026-12-12', '23:59'), false);
  assert.equal(dueLabel({ due_date: '2026-12-16', due_time: '17:00:00' }), '16/12 17:00');
  assert.equal(dueLabel({ due_date: '2026-12-16' }), '16/12');
});

test('phone push: new tasks trigger a summary at any hour and count in badge without leaking content', async () => {
  const { phonePushDecision } = await import('../js/phonePushModel.js');
  const sub = { last_comment_at: '2026-12-12T01:00:00Z', last_alert_signature: '', last_alert_day: null };
  const night = Date.parse('2026-12-12T22:30:00+07:00'), empty = { count: 0, signature: 'e' };
  const push = phonePushDecision(sub, { alerts: empty, tasks: 2, latest: '2026-12-12T15:29:00Z', now: night });
  assert.equal(push.payload.badge, 2); assert.match(push.payload.body, /^2 việc mới được giao\./); assert.equal(push.update.last_comment_at, '2026-12-12T15:29:00Z');
  const cc = phonePushDecision(sub, { alerts: empty, ccs: 1, latest: '2026-12-12T15:29:00Z', now: night }); assert.equal(cc.payload.badge, 1); assert.match(cc.payload.body, /^1 việc Cc/);
  assert.equal(phonePushDecision({ ...sub, ...push.update }, { alerts: empty, tasks: 2, latest: '2026-12-12T15:29:00Z', now: night + 120000 }), null, 'no repeat for the same tasks');
});

test('API: create via RPC with scoped recipients, staff cannot assign, not-ready returns 503', async () => {
  const oldFetch = globalThis.fetch; process.env.SUPABASE_URL = 'https://supabase.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
  let caller = lead2, rpcBody = null, missing = false, taskRow = null, inserted = [], reactions = [], patched = [], ccUser = null;
  let taskPatch = null;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname === '/auth/v1/user') return json({ id: caller.id });
    if (url.pathname === '/rest/v1/profiles') { const id = url.searchParams.get('id'); return json(id?.startsWith('eq.') ? people.find(p => p.id === id.slice(3)) : people); }
    if (missing) return json({ code: '42P01', message: 'missing' }, 404);
    if (url.pathname === '/rest/v1/rpc/create_staff_task') { rpcBody = JSON.parse(init.body); return json(randomUUID()); }
    if (url.pathname === '/rest/v1/staff_tasks' && init.method === 'PATCH') { taskPatch = JSON.parse(init.body); return json([]); }
    if (url.pathname === '/rest/v1/staff_task_ccs' && url.searchParams.get('task_id')) return json(url.searchParams.get('user_id') === 'eq.' + ccUser ? { task_id: taskRow.id } : null);
    if (url.pathname === '/rest/v1/staff_tasks' && url.searchParams.get('id')) return json(taskRow);
    if (url.pathname === '/rest/v1/staff_task_assignees' && (init.method || 'GET') === 'GET' && url.searchParams.get('task_id') && url.searchParams.get('assignee_id')?.startsWith('eq.')) return json(taskRow && [tien.id, nam.id].includes(url.searchParams.get('assignee_id').slice(3)) ? { task_id: taskRow.id } : null);
    if (url.pathname === '/rest/v1/staff_task_messages' && init.method === 'POST') { inserted.push(JSON.parse(init.body)); return json(null, 201); }
    if (url.pathname === '/rest/v1/staff_task_messages' && url.searchParams.get('request_id')) return json(null);
    if (url.pathname === '/rest/v1/staff_task_messages' && url.searchParams.get('id')) return json(url.searchParams.get('id') === 'eq.0' ? { id: '0' } : null);
    if (url.pathname === '/rest/v1/staff_task_reactions') {
      const m = init.method || 'GET';
      if (m === 'POST') { const row = JSON.parse(init.body); reactions = reactions.filter(x => !(x.message_id === row.message_id && x.user_id === row.user_id)).concat(row); return json(null, 201); }
      if (m === 'DELETE') { const u = url.searchParams.get('user_id').slice(3); reactions = reactions.filter(x => x.user_id !== u); return json(null, 204); }
      return json(reactions);
    }
    if (url.pathname === '/rest/v1/staff_task_assignees' && init.method === 'PATCH') { patched.push({ assignee: url.searchParams.get('assignee_id')?.slice(3), body: JSON.parse(init.body) }); return json([{ task_id: 'x' }]); }
    if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) return json({ url: url.pathname.replace('/storage/v1', '') + '?token=tok' });
    if (url.pathname === '/rest/v1/staff_task_messages') return json(inserted.map((m, i) => ({ id: String(i), ...m, created_at: '2026-12-12T10:00:00Z' })));
    return json([]);
  };
  const { default: handler } = await import('../api/report-comments.js');
  const call = async (method, body, query = {}) => { let status = 0, payload = null; const res = { setHeader() {}, status(s) { status = s; return this; }, json(p) { payload = p; return this; } }; await handler({ method, headers: { authorization: 'Bearer t' }, query, body }, res); return { status, payload }; };
  try {
    let r = await call('POST', { action: 'task-create', request_id: randomUUID(), title: 'Gọi khách', scope: 'team', team: 1, cc_ids: [vy.id] });
    assert.equal(r.status, 201); assert.equal(r.payload.assigned, 2); assert.deepEqual(rpcBody.p_assignees, [tien.id, nam.id]); assert.equal(rpcBody.p_team, 2); assert.deepEqual(rpcBody.p_ccs, [vy.id]); assert.equal(r.payload.cc, 1); assert.equal(rpcBody.p_creator, lead2.id);
    // Kế hoạch theo kỳ: hạn = ngày cuối kỳ, số riêng chỉ cho người nhận; Trưởng Bầy vẫn chỉ giao trong bầy.
    const { reportDay } = await import('../js/dailyReportModel.js'), { planPeriod } = await import('../js/staffPlanModel.js'), period = planPeriod('3', reportDay());
    r = await call('POST', { action: 'task-create', request_id: randomUUID(), title: 'Kế hoạch 3 ngày', scope: 'team', plan: { ...period, targets: [{ kind: 'sold', channel: '', n: 3, by: { [tien.id]: 5 } }] } });
    assert.equal(r.status, 201); assert.equal(rpcBody.p_due, period.end); assert.deepEqual(taskPatch.plan, { ...period, targets: [{ kind: 'sold', channel: '', n: 3, by: { [tien.id]: 5 } }] });
    r = await call('POST', { action: 'task-create', request_id: randomUUID(), title: 'x', scope: 'team', plan: { ...period, targets: [{ kind: 'sold', n: 3, by: { [vy.id]: 5 } }] } }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-create', request_id: randomUUID(), title: 'x', scope: 'team', plan: { ...period, targets: [] } }); assert.equal(r.status, 400);
    caller = tien; r = await call('POST', { action: 'task-create', request_id: randomUUID(), title: 'x', scope: 'all' }); assert.equal(r.status, 403);
    r = await call('GET', undefined, { tasks: 'mine' }); assert.equal(r.status, 200); assert.equal(r.payload.canAssign, false); assert.deepEqual(r.payload.people, []);
    // Reply threads: only the assignee, the person who assigned it, or Trưởng phòng.
    const taskId = randomUUID(); inserted = [];
    taskRow = { id: taskId, created_by: lead2.id, cancelled_at: null };
    caller = tien; r = await call('POST', { action: 'task-reply', task_id: taskId, body: ' Khách hẹn lại thứ 2 ', request_id: randomUUID() });
    assert.equal(r.status, 200); assert.equal(inserted[0].assignee_id, tien.id); assert.equal(inserted[0].body, 'Khách hẹn lại thứ 2'); assert.equal(inserted[0].author_id, tien.id);
    caller = vy; r = await call('POST', { action: 'task-thread', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 403);
    // Cc: đọc được trao đổi, không trả lời, không bấm hoàn tất.
    ccUser = vy.id; r = await call('POST', { action: 'task-thread', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 200); assert.equal(r.payload.messages.length, 1);
    r = await call('POST', { action: 'task-reply', task_id: taskId, assignee_id: tien.id, body: 'x', request_id: randomUUID() }); assert.equal(r.status, 403);
    r = await call('POST', { action: 'task-done', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 403); ccUser = null;
    caller = lead2; r = await call('POST', { action: 'task-reply', task_id: taskId, assignee_id: tien.id, body: 'OK em', request_id: randomUUID() }); assert.equal(r.status, 200); assert.equal(inserted[1].assignee_id, tien.id);
    caller = manager; r = await call('POST', { action: 'task-thread', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 200);
    caller = tien; r = await call('POST', { action: 'task-reply', task_id: taskId, body: '', request_id: randomUUID() }); assert.equal(r.status, 400);
    // Attachments: a reply may be only a link; unsafe links and files that were never uploaded are refused.
    r = await call('POST', { action: 'task-reply', task_id: taskId, body: '', attachments: [{ type: 'link', url: 'zalo.me/abc' }], request_id: randomUUID() });
    assert.equal(r.status, 200); assert.deepEqual(inserted.at(-1).attachments, [{ type: 'link', url: 'https://zalo.me/abc' }]); assert.equal(inserted.at(-1).body, '');
    r = await call('POST', { action: 'task-reply', task_id: taskId, body: 'x', attachments: [{ type: 'link', url: 'javascript:alert(1)' }], request_id: randomUUID() }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-reply', task_id: taskId, body: 'x', attachments: [{ type: 'file', id: randomUUID(), fileName: 'anh.jpg', size: 1000 }], request_id: randomUUID() }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-file-prepare', fileName: 'Bao gia.pdf', size: 2048 }); assert.equal(r.status, 200); assert.ok(r.payload.path.startsWith(tien.id + '/')); assert.ok(r.payload.path.endsWith('.pdf')); assert.equal(r.payload.token, 'tok');
    r = await call('POST', { action: 'task-file-prepare', fileName: 'virus.exe', size: 2048 }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-file-prepare', fileName: 'big.jpg', size: 30 * 1024 * 1024 }); assert.equal(r.status, 400);
    // Cảm xúc kiểu Facebook: thêm, đổi, bỏ; tin ngoài luồng bị từ chối; người ngoài luồng không thả được.
    const msg0 = (await call('POST', { action: 'task-thread', task_id: taskId })).payload.messages[0]; assert.equal(msg0.id, '0'); assert.deepEqual(msg0.reactions.counts, {});
    r = await call('POST', { action: 'task-react', task_id: taskId, message_id: 'abc', kind: 'like' }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-react', task_id: taskId, message_id: randomUUID(), kind: 'like' }); assert.equal(r.status, 404);
    reactions = []; const realId = randomUUID();
    caller = vy; r = await call('POST', { action: 'task-react', task_id: taskId, assignee_id: tien.id, message_id: realId, kind: 'like' }); assert.equal(r.status, 403);
    caller = tien; r = await call('POST', { action: 'task-react', task_id: taskId, message_id: realId, kind: 'boom' }); assert.equal(r.status, 400);
    reactions = [{ message_id: '0', user_id: lead2.id, kind: 'love' }, { message_id: '0', user_id: tien.id, kind: 'like' }];
    r = await call('POST', { action: 'task-thread', task_id: taskId }); assert.deepEqual(r.payload.messages[0].reactions.counts, { like: 1, love: 1 }); assert.equal(r.payload.messages[0].reactions.mine, 'like');
    // Hoàn tất: người giao bấm thay nhân sự; nhân sự khác không được.
    patched = []; caller = lead2; r = await call('POST', { action: 'task-done', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 200); assert.equal(patched[0].assignee, tien.id); assert.ok(patched[0].body.done_at); assert.match(patched[0].body.done_note, /Người giao/);
    caller = nam; r = await call('POST', { action: 'task-done', task_id: taskId, assignee_id: tien.id }); assert.equal(r.status, 403);
    caller = tien;
    // Kết quả kế hoạch: người được giao tự nhập, người giao nhập thay; người khác và kênh ngoài kế hoạch bị từ chối.
    const plainTask = taskRow; taskRow = { ...plainTask, plan: { ...period, targets: [{ kind: 'qty', channel: 'Demo', n: 10 }] } }; patched = [];
    r = await call('POST', { action: 'task-result', task_id: taskId, results: { Demo: 7 } }); assert.equal(r.status, 200); assert.deepEqual(patched, [{ assignee: tien.id, body: { results: { Demo: 7 } } }]);
    r = await call('POST', { action: 'task-result', task_id: taskId, results: { KHTN: 7 } }); assert.equal(r.status, 400);
    r = await call('POST', { action: 'task-result', task_id: taskId, assignee_id: nam.id, results: { Demo: 1 } }); assert.equal(r.status, 403);
    caller = lead2; r = await call('POST', { action: 'task-result', task_id: taskId, assignee_id: tien.id, results: { Demo: 8 } }); assert.equal(r.status, 200); assert.equal(patched[1].assignee, tien.id); assert.equal(patched.length, 2);
    caller = tien; taskRow = plainTask; r = await call('POST', { action: 'task-result', task_id: taskId, results: { Demo: 7 } }); assert.equal(r.status, 409);
    taskRow = { ...taskRow, cancelled_at: '2026-12-12T00:00:00Z' }; r = await call('POST', { action: 'task-reply', task_id: taskId, body: 'x', request_id: randomUUID() }); assert.equal(r.status, 409);
    missing = true; r = await call('GET', undefined, { tasks: 'mine' }); assert.equal(r.status, 503); assert.equal(r.payload.ready, false);
  } finally { globalThis.fetch = oldFetch; }
});
