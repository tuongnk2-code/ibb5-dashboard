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
export function installStaffTasks({ tabs, before, onChange = () => {} }) {
  const root = document.createElement('section'); root.className = 'st-root'; root.hidden = true; before.before(root);
  const mineBox = document.createElement('div'); mineBox.className = 'st-mine'; root.append(mineBox);
  const manageBox = document.createElement('div'); manageBox.className = 'st-manage'; manageBox.hidden = true; root.append(manageBox);
  let data = null, view = 'unread', busy = false, pending = false, tabAdded = false, formReady = false, requestId = crypto.randomUUID(), lastPayload = '';
  const expanded = new Set(), seenSent = new Set();

  function unseen() { return data ? data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).length : 0; }

  function card(task, done) {
    const overdue = !done && isOverdue(task, data.today);
    return '<article class="st-task' + (overdue ? ' st-overdue' : '') + (!done && !task.seen_at ? ' st-new' : '') + '" data-task="' + esc(task.id) + '">'
      + '<header><strong>' + esc(task.title) + '</strong>' + (task.due_date ? '<span class="st-due">' + (overdue ? 'Quá hạn ' : 'Hạn ') + day(task.due_date) + '</span>' : '') + '</header>'
      + (task.body ? '<p>' + esc(task.body) + '</p>' : '')
      + '<small>Giao bởi ' + esc(task.from) + ' · ' + time(task.created_at) + (done ? ' · Đã xong ' + time(task.done_at) : '') + '</small>'
      + (done && task.done_note ? '<p class="st-note">Ghi chú: ' + esc(task.done_note) + '</p>' : '')
      + (done ? '<div class="st-row"><button type="button" data-task-undo>Chưa xong, làm lại</button></div>'
        : '<div class="st-row"><button type="button" class="st-primary" data-task-done-open>Báo đã xong</button></div><form class="st-done" hidden><input maxlength="1000" placeholder="Ghi chú kết quả (không bắt buộc)"><button type="submit" class="st-primary">Xác nhận xong</button></form>')
      + '</article>';
  }

  function drawMine() {
    const open = data.assigned.filter(t => !t.done_at), done = data.assigned.filter(t => t.done_at);
    if (view === 'unread') mineBox.innerHTML = open.length ? '<h4>Việc được giao · ' + open.length + '</h4><div class="st-list">' + open.map(t => card(t, false)).join('') + '</div>' : '';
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
      const overdue = p.done < p.total && isOverdue(task, data.today);
      return '<article class="st-task' + (overdue ? ' st-overdue' : '') + '" data-created="' + esc(task.id) + '"><header><strong>' + esc(task.title) + '</strong><button type="button" class="st-progress' + (p.done === p.total ? ' st-complete' : '') + '" data-task-expand aria-expanded="' + expanded.has(task.id) + '">' + p.done + '/' + p.total + ' xong</button></header>'
        + (task.body ? '<p>' + esc(task.body) + '</p>' : '')
        + '<small>' + esc(scope) + (task.due_date ? ' · ' + (overdue ? 'Quá hạn ' : 'Hạn ') + day(task.due_date) : '') + ' · Giao bởi ' + esc(task.from) + ' ' + time(task.created_at) + '</small>'
        + (expanded.has(task.id) ? '<table class="st-people-table"><tbody>' + task.assignees.map(a => '<tr><td>' + esc(a.name) + '</td><td>Bầy ' + esc(a.team ?? '—') + '</td><td class="' + (a.done_at ? 'st-ok' : a.seen_at ? '' : 'st-wait') + '">' + (a.done_at ? 'Đã xong ' + time(a.done_at) : a.seen_at ? 'Đã xem, đang làm' : 'Chưa xem') + (a.done_note ? '<br><small>' + esc(a.done_note) + '</small>' : '') + '</td></tr>').join('') + '</tbody></table><div class="st-row"><button type="button" data-task-cancel>Hủy việc này</button></div>' : '')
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
    root.hidden = false; drawMine(); drawManage();
    if (view === 'unread') {
      const ids = data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).map(t => t.id);
      if (ids.length && root.closest('dialog')?.open) { ids.forEach(id => seenSent.add(id)); api('POST', { action: 'task-seen', task_ids: ids }).catch(() => ids.forEach(id => seenSent.delete(id))).finally(onChange); }
    }
  }

  async function load() {
    if (busy) { pending = true; return; } busy = true;
    try { data = await api('GET', { tasks: 'mine' }); draw(); onChange(); }
    catch (error) { if (error.notReady) { data = null; root.hidden = true; } }
    finally { busy = false; if (pending) { pending = false; queueMicrotask(load); } }
  }

  async function act(input, button) {
    if (button) button.disabled = true;
    try { await api('POST', input); await load(); return true; }
    catch (error) { alert(error.message); return false; }
    finally { if (button?.isConnected) button.disabled = false; }
  }

  root.addEventListener('change', event => {
    if (event.target.name === 'scope') root.querySelector('.st-people').hidden = event.target.value !== 'person';
  });
  root.addEventListener('click', event => {
    const article = event.target.closest('[data-task]'), created = event.target.closest('[data-created]');
    if (event.target.closest('[data-task-done-open]')) { article.querySelector('.st-done').hidden = false; article.querySelector('.st-done input').focus(); event.target.hidden = true; return; }
    if (event.target.closest('[data-task-undo]')) { act({ action: 'task-undo', task_id: article.dataset.task }, event.target); return; }
    if (event.target.closest('[data-task-expand]')) { const id = created.dataset.created; expanded.has(id) ? expanded.delete(id) : expanded.add(id); drawCreated(); return; }
    if (event.target.closest('[data-task-cancel]') && confirm('Hủy việc này? Nhân sự sẽ không còn thấy việc trong chuông.')) act({ action: 'task-cancel', task_id: created.dataset.created }, event.target);
  });
  root.addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target;
    if (form.classList.contains('st-done')) { act({ action: 'task-done', task_id: form.closest('[data-task]').dataset.task, note: form.querySelector('input').value }, form.querySelector('button')); return; }
    const fd = new FormData(form), msg = form.querySelector('.st-msg'), button = form.querySelector('[type=submit]');
    const payload = { action: 'task-create', title: fd.get('title'), body: fd.get('body'), due_date: fd.get('due_date') || null, scope: fd.get('scope'), team: Number(fd.get('team')) || null, assignee_ids: fd.getAll('person') };
    if (payload.scope === 'person' && !payload.assignee_ids.length) { msg.textContent = 'Chọn ít nhất 1 nhân sự.'; return; }
    const key = JSON.stringify(payload); if (key !== lastPayload) { requestId = crypto.randomUUID(); lastPayload = key; }
    button.disabled = true; msg.textContent = 'Đang giao việc…';
    try {
      const result = await api('POST', { ...payload, request_id: requestId });
      form.reset(); form.querySelector('.st-people').hidden = true; lastPayload = ''; requestId = crypto.randomUUID();
      msg.textContent = 'Đã giao cho ' + result.assigned + ' nhân sự.'; await load();
    } catch (error) { msg.textContent = error.message + ' Nội dung vẫn được giữ để thử lại.'; }
    finally { button.disabled = false; }
  });

  return { load, unseen, show(next) { view = next; if (data) draw(); } };
}
