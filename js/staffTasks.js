import { getSession } from './auth.js';
import { taskProgress, isOverdue, TASK_SCOPE_LABEL } from './staffTaskModel.js';
import './staffTasks.css';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = value => value ? value.split('-').reverse().join('/') : '';
const time = value => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(x => [x.type, x.value])); return p.hour + ':' + p.minute + ' ' + p.day + '/' + p.month; };

async function api(method, input) {
  const session = await getSession(); if (!session?.access_token) throw Error('Phiên đăng nhập đã hết hạn.');
  const response = await fetch('/api/report-comments' + (method === 'GET' ? '?' + new URLSearchParams(input) : ''), { method, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify(input) : undefined });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) { const error = Error(result.error || 'Không kết nối được phần giao việc.'); error.notReady = result.ready === false; throw error; }
  return result;
}

// Adds "Việc được giao" to the notification inbox and a "Việc đã giao" tab for Trưởng phòng / Trưởng Bầy.
// Each (việc, người nhận) has a private reply thread between the assignee and the person who assigned it.
export function installStaffTasks({ tabs, before, onChange = () => {} }) {
  const root = document.createElement('section'); root.className = 'st-root'; root.hidden = true; before.before(root);
  const mineBox = document.createElement('div'); mineBox.className = 'st-mine'; root.append(mineBox);
  const manageBox = document.createElement('div'); manageBox.className = 'st-manage'; manageBox.hidden = true; root.append(manageBox);
  let data = null, lastJson = '', view = 'unread', busy = false, pending = false, tabAdded = false, formReady = false, requestId = crypto.randomUUID(), lastPayload = '';
  const expanded = new Set(), seenSent = new Set(), openThreads = new Set(), threads = new Map(), drafts = new Map(), replyIds = new Map(), doneOpen = new Set();
  const key = (task, assignee) => task + ':' + (assignee || 'me');

  function unseen() {
    if (!data) return 0;
    return data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).length
      + data.assigned.reduce((n, t) => n + (openThreads.has(key(t.id)) ? 0 : t.unread_replies || 0), 0)
      + (data.repliesInbox || []).reduce((n, r) => n + (openThreads.has(key(r.task_id, r.assignee_id)) ? 0 : r.unread), 0);
  }

  function threadHtml(k) {
    const messages = threads.get(k);
    return '<div class="st-thread" data-thread="' + esc(k) + '"><div class="st-messages">'
      + (messages === undefined ? '<p class="st-empty">Đang tải trao đổi…</p>' : messages.length ? messages.map(m => '<div class="st-msg-item' + (m.mine ? ' st-mine-msg' : '') + '"><b>' + esc(m.mine ? 'Bạn' : m.author) + '</b> <small>' + time(m.created_at) + '</small><p>' + esc(m.body) + '</p></div>').join('') : '<p class="st-empty">Chưa có trao đổi. Nhập nội dung để trả lời.</p>')
      + '</div><form class="st-reply"><textarea data-thread-input="' + esc(k) + '" maxlength="2000" rows="2" required placeholder="Nhập trả lời, báo vướng mắc hoặc kết quả…"></textarea><button type="submit" class="st-primary">Gửi</button></form><span class="st-msg" role="status"></span></div>';
  }
  const replyButton = (k, count, unread) => '<button type="button" class="st-reply-btn' + (unread ? ' st-has-unread' : '') + '" data-thread-toggle="' + esc(k) + '" aria-expanded="' + openThreads.has(k) + '">Trao đổi' + (count ? ' (' + count + ')' : '') + (unread ? ' · ' + unread + ' mới' : '') + '</button>';

  function card(task, done) {
    const overdue = !done && isOverdue(task, data.today), k = key(task.id);
    return '<article class="st-task' + (overdue ? ' st-overdue' : '') + ((!done && !task.seen_at) || task.unread_replies ? ' st-new' : '') + '" data-task="' + esc(task.id) + '">'
      + '<header><strong>' + esc(task.title) + '</strong>' + (task.due_date ? '<span class="st-due">' + (overdue ? 'Quá hạn ' : 'Hạn ') + day(task.due_date) + '</span>' : '') + '</header>'
      + (task.body ? '<p>' + esc(task.body) + '</p>' : '')
      + '<small>Giao bởi ' + esc(task.from) + ' · ' + time(task.created_at) + (done ? ' · Đã xong ' + time(task.done_at) : '') + '</small>'
      + (done && task.done_note ? '<p class="st-note">Ghi chú: ' + esc(task.done_note) + '</p>' : '')
      + '<div class="st-row">' + (done ? '<button type="button" data-task-undo>Chưa xong, làm lại</button>' : '<button type="button" class="st-primary" data-task-done-open' + (doneOpen.has(task.id) ? ' hidden' : '') + '>Báo đã xong</button>') + replyButton(k, task.reply_count, task.unread_replies) + '</div>'
      + (done ? '' : '<form class="st-done"' + (doneOpen.has(task.id) ? '' : ' hidden') + '><input maxlength="1000" data-done-input="' + esc(task.id) + '" placeholder="Ghi chú kết quả (không bắt buộc)"><button type="submit" class="st-primary">Xác nhận xong</button></form>')
      + (openThreads.has(k) ? threadHtml(k) : '')
      + '</article>';
  }

  function drawMine() {
    const open = data.assigned.filter(t => !t.done_at), done = data.assigned.filter(t => t.done_at), doneUnread = done.filter(t => t.unread_replies);
    const inbox = data.repliesInbox || [];
    if (view === 'unread') mineBox.innerHTML = (inbox.length ? '<h4>Nhân sự trả lời việc · ' + inbox.reduce((n, r) => n + r.unread, 0) + '</h4><div class="st-list">' + inbox.map(r => '<button type="button" class="st-inbox-item" data-open-reply="' + esc(r.task_id) + '" data-assignee="' + esc(r.assignee_id) + '"><strong>' + esc(r.name) + ' · ' + esc(r.title) + '</strong><span>' + esc(r.last_body) + '</span><small>' + time(r.last_at) + ' · ' + r.unread + ' tin mới</small></button>').join('') + '</div>' : '')
      + (open.length || doneUnread.length ? '<h4>Việc được giao · ' + open.length + '</h4><div class="st-list">' + open.map(t => card(t, false)).join('') + doneUnread.map(t => card(t, true)).join('') + '</div>' : '');
    else if (view === 'read') mineBox.innerHTML = done.length ? '<h4>Việc đã hoàn thành · ' + done.length + '</h4><div class="st-list">' + done.map(t => card(t, true)).join('') + '</div>' : '';
    else mineBox.innerHTML = '';
    mineBox.hidden = !mineBox.innerHTML;
  }

  function formHtml() {
    const teams = [...new Set(data.people.map(p => p.team))].sort();
    const scopes = data.isManager
      ? '<label><input type="radio" name="scope" value="all" checked> Cả phòng</label><label><input type="radio" name="scope" value="team"> Bầy <select name="team">' + teams.map(t => '<option value="' + t + '">' + t + '</option>').join('') + '</select></label>'
      : '<label><input type="radio" name="scope" value="team" checked> Cả bầy ' + esc(data.myTeam) + '</label>';
    return '<details class="st-new-task"' + (data.created.length ? '' : ' open') + '><summary>+ Giao việc mới</summary><form class="st-form">'
      + '<label class="st-wide">Tên công việc<input name="title" maxlength="200" required placeholder="Ví dụ: Gọi lại khách hẹn lắp ngày mai"></label>'
      + '<label class="st-wide">Nội dung<textarea name="body" maxlength="2000" rows="2" placeholder="Yêu cầu cụ thể, kết quả cần báo lại…"></textarea></label>'
      + '<label>Hạn hoàn thành<input type="date" name="due_date" min="' + data.today + '"></label>'
      + '<fieldset><legend>Giao cho</legend><div class="st-scopes">' + scopes + '<label><input type="radio" name="scope" value="person"> Chọn nhân sự</label></div>'
      + '<div class="st-people" hidden>' + teams.map(t => '<div><b>Bầy ' + t + '</b>' + data.people.filter(p => p.team === t).map(p => '<label><input type="checkbox" name="person" value="' + esc(p.id) + '"> ' + esc(p.acc.replace(/^DNG\./, '')) + '</label>').join('') + '</div>').join('') + '</div></fieldset>'
      + '<div class="st-row"><button type="submit" class="st-primary">Giao việc</button><span class="st-msg" role="status"></span></div></form></details>';
  }

  function drawCreated() {
    const list = manageBox.querySelector('.st-created');
    list.innerHTML = data.created.length ? data.created.map(task => {
      const p = taskProgress(task.assignees), scope = task.scope === 'team' ? 'Bầy ' + task.target_team : TASK_SCOPE_LABEL[task.scope];
      const overdue = p.done < p.total && isOverdue(task, data.today), unread = task.assignees.reduce((n, a) => n + (a.unread || 0), 0);
      return '<article class="st-task' + (overdue ? ' st-overdue' : '') + '" data-created="' + esc(task.id) + '"><header><strong>' + esc(task.title) + '</strong><span class="st-chips">' + (unread ? '<span class="st-unread-chip">' + unread + ' trả lời mới</span>' : '') + '<button type="button" class="st-progress' + (p.done === p.total ? ' st-complete' : '') + '" data-task-expand aria-expanded="' + expanded.has(task.id) + '">' + p.done + '/' + p.total + ' xong</button></span></header>'
        + (task.body ? '<p>' + esc(task.body) + '</p>' : '')
        + '<small>' + esc(scope) + (task.due_date ? ' · ' + (overdue ? 'Quá hạn ' : 'Hạn ') + day(task.due_date) : '') + ' · Giao bởi ' + esc(task.from) + ' ' + time(task.created_at) + '</small>'
        + (expanded.has(task.id) ? '<table class="st-people-table"><tbody>' + task.assignees.map(a => { const k = key(task.id, a.assignee_id); return '<tr><td>' + esc(a.name) + '</td><td>Bầy ' + esc(a.team ?? '—') + '</td><td class="' + (a.done_at ? 'st-ok' : a.seen_at ? '' : 'st-wait') + '">' + (a.done_at ? 'Đã xong ' + time(a.done_at) : a.seen_at ? 'Đã xem, đang làm' : 'Chưa xem') + (a.done_note ? '<br><small>' + esc(a.done_note) + '</small>' : '') + '</td><td>' + replyButton(k, a.reply_count, a.unread) + '</td></tr>' + (openThreads.has(k) ? '<tr class="st-thread-row"><td colspan="4">' + threadHtml(k) + '</td></tr>' : ''); }).join('') + '</tbody></table><div class="st-row"><button type="button" data-task-cancel>Hủy việc này</button></div>' : '')
        + '</article>';
    }).join('') : '<p class="st-empty">Chưa có việc nào được giao.</p>';
  }

  function drawManage() {
    manageBox.hidden = view !== 'assigned' || !data?.canAssign;
    if (manageBox.hidden || !data) return;
    if (!formReady) { manageBox.innerHTML = formHtml() + '<h4>Việc đã giao</h4><div class="st-created"></div>'; formReady = true; }
    drawCreated();
  }

  function draw() {
    if (!data) { root.hidden = true; return; }
    if (data.canAssign && !tabAdded) { tabs.insertAdjacentHTML('beforeend', '<button type="button" data-inbox-view="assigned" aria-pressed="false">Việc đã giao</button>'); tabAdded = true; }
    // Keep typed replies/notes and focus across the 20-second refresh.
    root.querySelectorAll('[data-thread-input],[data-done-input]').forEach(el => drafts.set(el.dataset.threadInput || 'done:' + el.dataset.doneInput, el.value));
    const focused = document.activeElement?.closest?.('.st-root') ? (document.activeElement.dataset.threadInput || (document.activeElement.dataset.doneInput && 'done:' + document.activeElement.dataset.doneInput)) : null;
    root.hidden = false; drawMine(); drawManage();
    root.querySelectorAll('[data-thread-input],[data-done-input]').forEach(el => { const k = el.dataset.threadInput || 'done:' + el.dataset.doneInput; if (drafts.has(k)) el.value = drafts.get(k); if (k === focused) el.focus(); });
    root.querySelectorAll('.st-messages').forEach(el => { el.scrollTop = el.scrollHeight; });
    if (view === 'unread') {
      const ids = data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).map(t => t.id);
      if (ids.length && root.closest('dialog')?.open) { ids.forEach(id => seenSent.add(id)); api('POST', { action: 'task-seen', task_ids: ids }).catch(() => ids.forEach(id => seenSent.delete(id))).finally(onChange); }
    }
  }

  async function load() {
    if (busy) { pending = true; return; } busy = true;
    try { const next = await api('GET', { tasks: 'mine' }), json = JSON.stringify(next); data = next; if (json !== lastJson) { lastJson = json; draw(); } onChange(); for (const k of openThreads) loadThread(k, true); }
    catch (error) { if (error.notReady) { data = null; root.hidden = true; } }
    finally { busy = false; if (pending) { pending = false; queueMicrotask(load); } }
  }

  async function loadThread(k, quiet) {
    const [task, assignee] = k.split(':');
    try {
      const result = await api('POST', { action: 'task-thread', task_id: task, ...(assignee !== 'me' ? { assignee_id: assignee } : {}) });
      const changed = JSON.stringify(threads.get(k)) !== JSON.stringify(result.messages); threads.set(k, result.messages);
      if (changed || !quiet) { draw(); if (!quiet) { lastJson = ''; load(); } }
    } catch (error) { if (!quiet) { threads.set(k, []); draw(); const s = root.querySelector('[data-thread="' + CSS.escape(k) + '"] .st-msg'); if (s) s.textContent = error.message; } }
  }

  async function act(input, button) {
    if (button) button.disabled = true;
    try { await api('POST', input); lastJson = ''; await load(); return true; }
    catch (error) { alert(error.message); return false; }
    finally { if (button?.isConnected) button.disabled = false; }
  }

  function openReply(task, assignee) {
    const k = key(task, assignee); openThreads.add(k); expanded.add(task);
    if (assignee) { const tab = tabs.querySelector('[data-inbox-view="assigned"]'); if (tab) tab.click(); }
    draw(); loadThread(k); onChange();
  }

  root.addEventListener('change', event => {
    if (event.target.name === 'scope') root.querySelector('.st-people').hidden = event.target.value !== 'person';
  });
  root.addEventListener('click', event => {
    const article = event.target.closest('[data-task]'), created = event.target.closest('[data-created]');
    const toggle = event.target.closest('[data-thread-toggle]');
    if (toggle) { const k = toggle.dataset.threadToggle; if (openThreads.has(k)) { openThreads.delete(k); draw(); } else { openThreads.add(k); draw(); loadThread(k); } onChange(); return; }
    const inboxItem = event.target.closest('[data-open-reply]');
    if (inboxItem) { openReply(inboxItem.dataset.openReply, inboxItem.dataset.assignee); return; }
    if (event.target.closest('[data-task-done-open]')) { doneOpen.add(article.dataset.task); draw(); root.querySelector('[data-done-input="' + CSS.escape(article.dataset.task) + '"]')?.focus(); return; }
    if (event.target.closest('[data-task-undo]')) { act({ action: 'task-undo', task_id: article.dataset.task }, event.target); return; }
    if (event.target.closest('[data-task-expand]')) { const id = created.dataset.created; expanded.has(id) ? expanded.delete(id) : expanded.add(id); drawCreated(); return; }
    if (event.target.closest('[data-task-cancel]') && confirm('Hủy việc này? Nhân sự sẽ không còn thấy việc trong chuông.')) act({ action: 'task-cancel', task_id: created.dataset.created }, event.target);
  });
  root.addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target;
    if (form.classList.contains('st-reply')) {
      const box = form.closest('[data-thread]'), k = box.dataset.thread, [task, assignee] = k.split(':'), input = form.querySelector('textarea'), body = input.value.trim(), button = form.querySelector('button'), msg = box.querySelector('.st-msg');
      if (!body) return;
      const pendingReply = replyIds.get(k); const id = pendingReply?.body === body ? pendingReply.id : crypto.randomUUID(); replyIds.set(k, { id, body });
      button.disabled = true; msg.textContent = 'Đang gửi…';
      try {
        const result = await api('POST', { action: 'task-reply', task_id: task, ...(assignee !== 'me' ? { assignee_id: assignee } : {}), body, request_id: id });
        replyIds.delete(k); drafts.delete(k); threads.set(k, result.messages); input.value = ''; lastJson = ''; draw(); load();
      } catch (error) { msg.textContent = error.message + ' Nội dung vẫn được giữ để thử lại.'; }
      finally { if (button.isConnected) button.disabled = false; }
      return;
    }
    if (form.classList.contains('st-done')) { const id = form.closest('[data-task]').dataset.task; if (await act({ action: 'task-done', task_id: id, note: form.querySelector('input').value }, form.querySelector('button'))) { doneOpen.delete(id); drafts.delete('done:' + id); } return; }
    const fd = new FormData(form), msg = form.querySelector('.st-msg'), button = form.querySelector('[type=submit]');
    const payload = { action: 'task-create', title: fd.get('title'), body: fd.get('body'), due_date: fd.get('due_date') || null, scope: fd.get('scope'), team: Number(fd.get('team')) || null, assignee_ids: fd.getAll('person') };
    if (payload.scope === 'person' && !payload.assignee_ids.length) { msg.textContent = 'Chọn ít nhất 1 nhân sự.'; return; }
    const k = JSON.stringify(payload); if (k !== lastPayload) { requestId = crypto.randomUUID(); lastPayload = k; }
    button.disabled = true; msg.textContent = 'Đang giao việc…';
    try {
      const result = await api('POST', { ...payload, request_id: requestId });
      form.reset(); form.querySelector('.st-people').hidden = true; lastPayload = ''; requestId = crypto.randomUUID();
      msg.textContent = 'Đã giao cho ' + result.assigned + ' nhân sự.'; lastJson = ''; await load();
    } catch (error) { msg.textContent = error.message + ' Nội dung vẫn được giữ để thử lại.'; }
    finally { button.disabled = false; }
  });

  return { load, unseen, show(next) { view = next; if (data) draw(); } };
}
