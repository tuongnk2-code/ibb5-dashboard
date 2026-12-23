import { getSession } from './auth.js';
import { taskProgress, isOverdue, dueLabel, vnClock, TASK_SCOPE_LABEL, TASK_FILE_ACCEPT, TASK_ATTACHMENT_MAX, validateTaskFile, normalizeLink, isTaskImage } from './staffTaskModel.js';
import { DOCUMENT_TYPES } from './channelDocumentModel.js';
import { PLAN_CHANNELS, planPeriod, defaultPeriod, planTitle, planRange, targetLabel, targetsOf, planCounter, donePercent, planPercent, validateResults } from './staffPlanModel.js';
import './staffTasks.css';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = value => value ? value.split('-').reverse().join('/') : '';
const time = value => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(x => [x.type, x.value])); return p.hour + ':' + p.minute + ' ' + p.day + '/' + p.month; };
const REACTIONS = { like: ['👍', 'Thích'], love: ['❤️', 'Yêu thích'], haha: ['😆', 'Haha'], wow: ['😮', 'Wow'], sad: ['😢', 'Buồn'], angry: ['😡', 'Phẫn nộ'] };

const fileSize = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const shortUrl = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname).replace(/\/$/, '').slice(0, 48); } catch { return String(u).slice(0, 48); } };

// Escaped text with http(s) links made clickable (shown shortened).
const rich = text => esc(text).replace(/https?:\/\/[^\s<]+/g, u => '<a class="st-link" href="' + u + '" target="_blank" rel="noopener noreferrer">' + esc(shortUrl(u.replace(/&amp;/g, '&'))) + '</a>');

async function api(method, input) {
  const session = await getSession(); if (!session?.access_token) throw Error('Phiên đăng nhập đã hết hạn.');
  const response = await fetch('/api/report-comments' + (method === 'GET' ? '?' + new URLSearchParams(input) : ''), { method, cache: 'no-store', signal: AbortSignal.timeout(15000), headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify(input) : undefined });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) { const error = Error(result.error || 'Không kết nối được phần giao việc.'); error.notReady = result.ready === false; throw error; }
  return result;
}

// Adds "Việc được giao" to the notification inbox and a "Việc đã giao" tab for Trưởng phòng / Trưởng Bầy.
// Each (việc, người nhận) has a private reply thread between the assignee and the person who assigned it.
export function installStaffTasks({ tabs, before, onChange = () => {}, getContracts = () => null }) {
  const root = document.createElement('section'); root.className = 'st-root'; root.hidden = true; before.before(root);
  const mineBox = document.createElement('div'); mineBox.className = 'st-mine'; root.append(mineBox);
  const manageBox = document.createElement('div'); manageBox.className = 'st-manage'; manageBox.hidden = true; root.append(manageBox);
  let data = null, lastJson = '', view = 'unread', createdFilter = 'all', busy = false, pending = false, tabAdded = false, formReady = false, requestId = crypto.randomUUID(), lastPayload = '';
  const expanded = new Set(), seenSent = new Set(), openThreads = new Set(), threads = new Map(), drafts = new Map(), replyIds = new Map(), doneOpen = new Set();
  const isCcTask = id => !!data?.cc?.some(t => t.id === id);
  const shortAcc = name => name.replace(/^DNG\./, '');
  const key = (task, assignee) => task + ':' + (assignee || 'me');
  const attachQueue = new Map(), thumbs = new Map();

  // Attachments already saved: links open directly, files open through a short-lived signed link.
  function filesHtml(list, taskId) {
    if (!list?.length) return '';
    return '<div class="st-files">' + list.map(a => a.type === 'link'
      ? '<a class="st-file" href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">🔗 ' + esc(shortUrl(a.url)) + '</a>'
      : a.image ? '<button type="button" class="st-thumb" data-file="' + esc(a.id) + '" data-file-task="' + esc(taskId) + '" title="' + esc(a.name) + '"><img alt="' + esc(a.name) + '" data-thumb="' + esc(a.id) + '" data-thumb-task="' + esc(taskId) + '"></button>'
      : '<button type="button" class="st-file" data-file="' + esc(a.id) + '" data-file-task="' + esc(taskId) + '">📎 ' + esc(a.name) + ' <small>' + fileSize(a.size) + '</small></button>').join('') + '</div>';
  }
  // Attachments chosen but not sent yet, for the new-task form (key 'new') or a reply thread.
  function composerHtml(k) {
    const list = attachQueue.get(k) || [];
    return '<div class="st-attach" data-attach="' + esc(k) + '"><label class="st-attach-btn">📎 Ảnh / tệp<input type="file" multiple accept="' + TASK_FILE_ACCEPT + '" data-attach-file hidden></label><button type="button" class="st-attach-btn" data-attach-link>🔗 Link</button>'
      + list.map((a, i) => '<span class="st-file st-pending">' + (a.type === 'link' ? '🔗 ' + esc(shortUrl(a.url)) : (isTaskImage(a.ext) ? '🖼️ ' : '📎 ') + esc(a.name) + ' <small>' + fileSize(a.size) + '</small>') + '<button type="button" data-attach-remove="' + i + '" aria-label="Bỏ đính kèm">×</button></span>').join('') + '</div>';
  }
  function drawComposer(k) { const el = root.querySelector('[data-attach="' + CSS.escape(k) + '"]'); if (el) el.outerHTML = composerHtml(k); }
  function addPending(k, item, msgEl) {
    const list = attachQueue.get(k) || [];
    if (list.length >= TASK_ATTACHMENT_MAX) { if (msgEl) msgEl.textContent = 'Tối đa ' + TASK_ATTACHMENT_MAX + ' đính kèm mỗi lần.'; return; }
    list.push(item); attachQueue.set(k, list);
  }
  async function uploadAll(k, msg) {
    const list = attachQueue.get(k) || [], out = [];
    for (const [i, a] of list.entries()) {
      if (a.type === 'link') { out.push({ type: 'link', url: a.url }); continue; }
      if (!a.id) {
        msg.textContent = 'Đang tải tệp ' + (i + 1) + '/' + list.length + '…';
        const prep = await api('POST', { action: 'task-file-prepare', fileName: a.name, size: a.size });
        const { supabase } = await import('./supabaseClient.js');
        const result = await supabase.storage.from(prep.bucket).uploadToSignedUrl(prep.path, prep.token, a.file, { contentType: prep.mime, upsert: false });
        if (result.error) throw Error('Không tải được tệp "' + a.name + '".');
        a.id = prep.id;
      }
      out.push({ type: 'file', id: a.id, fileName: a.name, size: a.size });
    }
    return out;
  }
  async function fileUrl(task, file) {
    const hit = thumbs.get(file); if (hit && Date.now() - hit.at < 480000) return hit.url;
    const { url } = await api('POST', { action: 'task-file-url', task_id: task, file_id: file });
    thumbs.set(file, { url, at: Date.now() }); return url;
  }
  function fillThumbs() {
    root.querySelectorAll('img[data-thumb]:not([src])').forEach(img => fileUrl(img.dataset.thumbTask, img.dataset.thumb).then(url => { img.src = url; }).catch(() => { img.alt = '🖼️ ' + img.alt; }));
  }

  function unseen() {
    // Dữ liệu giao việc lỗi/thiếu không được làm hỏng cả số đếm trên chuông.
    if (!data || !Array.isArray(data.assigned)) return 0;
    return data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).length
      + (data.cc || []).filter(t => !t.seen_at && !seenSent.has(t.id)).length
      + data.assigned.reduce((n, t) => n + (openThreads.has(key(t.id)) ? 0 : t.unread_replies || 0), 0)
      + (data.repliesInbox || []).reduce((n, r) => n + (openThreads.has(key(r.task_id, r.assignee_id)) ? 0 : r.unread), 0);
  }

  // Cảm xúc kiểu Facebook dưới mỗi tin: bấm "Thích" = 👍 (bấm lại để bỏ), rê chuột / bấm ▾ để chọn cảm xúc khác.
  function reactSummary(r) {
    const kinds = Object.keys(r?.counts || {}); if (!kinds.length) return '';
    const total = kinds.reduce((n, k) => n + r.counts[k], 0);
    return '<span class="st-react-sum" title="' + esc((r.names || []).join(', ')) + '">' + kinds.sort((a, b) => r.counts[b] - r.counts[a]).slice(0, 3).map(k => '<i>' + REACTIONS[k][0] + '</i>').join('') + '<b>' + total + '</b></span>';
  }
  function reactBar(m) {
    if (!m.id) return '';
    const mine = m.reactions?.mine, cur = mine && REACTIONS[mine];
    return '<div class="st-react" data-react-msg="' + esc(m.id) + '"><button type="button" class="st-react-btn' + (mine ? ' st-react-' + mine : '') + '" data-react="' + (mine ? '' : 'like') + '">' + (cur ? cur[0] + ' ' + cur[1] : '👍 Thích') + '</button>'
      + '<button type="button" class="st-react-more" data-react-more aria-label="Chọn cảm xúc">▾</button><span class="st-react-pick">' + Object.entries(REACTIONS).map(([k, [e, label]]) => '<button type="button" data-react="' + k + '" title="' + label + '"' + (k === mine ? ' class="st-on"' : '') + '>' + e + '</button>').join('') + '</span></div>';
  }
  async function react(k, messageId, kind, el) {
    const [task, assignee] = k.split(':'), list = threads.get(k), m = list?.find(x => x.id === messageId); if (!m) return;
    const before = m.reactions; const r = { counts: { ...(before?.counts || {}) }, mine: kind || null, names: before?.names || [] };
    if (before?.mine) { r.counts[before.mine]--; if (!r.counts[before.mine]) delete r.counts[before.mine]; }
    if (kind) r.counts[kind] = (r.counts[kind] || 0) + 1;
    m.reactions = r; draw();
    try {
      const result = await api('POST', { action: 'task-react', task_id: task, ...(assignee !== 'me' ? { assignee_id: assignee } : {}), message_id: messageId, kind: kind || '' });
      threads.set(k, result.messages); draw();
    } catch (error) { m.reactions = before; draw(); const msg = root.querySelector('[data-thread="' + CSS.escape(k) + '"] .st-msg'); if (msg) msg.textContent = error.message; }
  }

  function threadHtml(k) {
    const messages = threads.get(k), readOnly = isCcTask(k.split(':')[0]);
    return '<div class="st-thread" data-thread="' + esc(k) + '"><div class="st-messages">'
      + (messages === undefined ? '<p class="st-empty">Đang tải trao đổi…</p>' : messages.length ? messages.map(m => '<div class="st-msg-wrap' + (m.mine ? ' st-mine-wrap' : '') + '"><div class="st-msg-item' + (m.mine ? ' st-mine-msg' : '') + '"><b>' + esc(m.mine ? 'Bạn' : m.author) + '</b> <small>' + time(m.created_at) + '</small>' + (m.body ? '<p>' + rich(m.body) + '</p>' : '') + filesHtml(m.attachments, k.split(':')[0]) + reactSummary(m.reactions) + '</div>' + (readOnly ? '' : reactBar(m)) + '</div>').join('') : '<p class="st-empty">Chưa có trao đổi.' + (readOnly ? '' : ' Nhập nội dung để trả lời.') + '</p>')
      + '</div>' + (readOnly ? '<span class="st-msg" role="status"></span></div>' : '<form class="st-reply"><textarea data-thread-input="' + esc(k) + '" maxlength="2000" rows="2" placeholder="Nhập trả lời, báo vướng mắc hoặc kết quả…"></textarea><button type="submit" class="st-primary">Gửi</button></form>' + composerHtml(k) + '<span class="st-msg" role="status"></span></div>');
  }
  const replyButton = (k, count, unread) => '<button type="button" class="st-reply-btn' + (unread ? ' st-has-unread' : '') + '" data-thread-toggle="' + esc(k) + '" aria-expanded="' + openThreads.has(k) + '">💬 ' + (count ? count + ' bình luận' : 'Bình luận') + (unread ? ' · ' + unread + ' mới' : '') + '</button>';

  // showSeen: the person who assigned the task also sees which Cc'd people have opened it.
  const ccLine = (task, showSeen) => task.ccs?.length ? '<div class="st-whos"><span class="st-whos-label">Cc:</span>' + task.ccs.map(c => '<span class="st-who st-who-cc"' + (showSeen ? ' title="' + (c.seen_at ? 'Đã xem ' + time(c.seen_at) : 'Chưa xem') + '"' : '') + '>' + esc(shortAcc(c.name)) + (showSeen ? '<small>' + (c.seen_at ? 'đã xem' : 'chưa xem') + '</small>' : '') + '</span>').join('') + '</div>' : '';

  // Việc được Cc: chỉ xem nội dung, tiến độ và trao đổi; không có nút hoàn tất hay ô trả lời.
  function ccCard(task) {
    const p = taskProgress(task.assignees);
    return '<article class="st-task st-cc-task' + (!task.seen_at ? ' st-new' : '') + '" data-cc-task="' + esc(task.id) + '"><header><strong>' + esc(task.title) + '</strong><span class="st-chips"><span class="st-cc-tag">Cc · để nắm thông tin</span>' + (task.due_date ? '<span class="st-due">Hạn ' + dueLabel(task) + '</span>' : '') + '</span></header>'
      + planTag(task) + (task.plan ? planTotals(task) : '') + (task.body ? '<p>' + rich(task.body) + '</p>' : '') + filesHtml(task.attachments, task.id) + ccLine(task)
      + '<small>Giao bởi ' + esc(task.from) + ' · ' + time(task.created_at) + ' · ' + p.done + '/' + p.total + ' xong</small>'
      + (task.assignees.length > 5 && !expanded.has(task.id) ? '<div class="st-row"><button type="button" data-cc-expand>Xem ' + task.assignees.length + ' người làm và trao đổi</button></div>'
        : '<div class="st-people-list">' + task.assignees.map(a => { const k = key(task.id, a.assignee_id); return '<div class="st-person' + (openThreads.has(k) ? ' st-open' : '') + '"><div class="st-person-main">' + personHead(a) + '</div><div class="st-person-acts"><button type="button" class="st-reply-btn" data-thread-toggle="' + esc(k) + '" aria-expanded="' + openThreads.has(k) + '">💬 Xem trao đổi' + (a.reply_count ? ' · ' + a.reply_count : '') + '</button></div>' + (openThreads.has(k) ? threadHtml(k) : '') + '</div>'; }).join('') + '</div>')
      + '</article>';
  }
  const personHead = a => '<div class="st-person-head"><b>' + esc(shortAcc(a.name)) + '</b><span class="st-team">Bầy ' + esc(a.team ?? '—') + '</span><span class="st-state ' + (a.done_at ? 'st-ok' : a.seen_at ? '' : 'st-wait') + '">' + (a.done_at ? '✓ Đã xong ' + time(a.done_at) : a.seen_at ? 'Đã xem, đang làm' : 'Chưa xem') + '</span></div>' + (a.done_note ? '<div class="st-person-note">' + rich(a.done_note) + '</div>' : '');

  // Kế hoạch theo kỳ: chỉ tiêu HĐ là thanh "đạt/giao" tự đếm từ dashboard; số lượng theo kênh có ô để người được giao cập nhật kết quả.
  let counter = null;
  const planTag = task => task.plan ? '<span class="st-plan-tag">🗓 Kế hoạch ' + planRange(task.plan) + '</span>' : '';
  // rows: {t, need, got}; edit = hiện ô nhập kết quả cho mục theo kênh. got rỗng ('') = chưa cập nhật, tính là 0.
  function goalsHtml(goalKey, rows, edit) {
    if (!rows.length) return '';
    const all = planPercent(rows);
    return '<div class="st-goals" data-goals="' + esc(goalKey) + '"><div class="st-overall' + (all === 100 ? ' st-goal-ok' : '') + '"><span>Hoàn thành</span> <b class="st-pct">' + (all === null ? '—' : all + '%') + '</b>' + (rows.some(r => r.t.kind !== 'qty') ? ' <small>Bán mới, Online lấy từ dashboard</small>' : '') + '</div>' + rows.map(({ t, need, got }) => {
      const pct = donePercent(need, got), qty = t.kind === 'qty', input = edit && qty;
      return '<div class="st-goal' + (pct >= 100 ? ' st-goal-ok' : '') + '"><span>' + esc(targetLabel(t)) + '</span><span class="st-goal-num">'
        + (input ? '<input type="number" min="0" max="9999" inputmode="numeric" data-result="' + esc(t.channel) + '" value="' + esc(edit[t.channel] ?? '') + '" placeholder="Kết quả" aria-label="Kết quả ' + esc(t.channel) + '">' : '')
        + '<b class="st-pct">' + (input ? '' : (qty ? '' : 'Thực hiện ') + (got === null ? '—' : got)) + '/' + need + (qty ? '' : ' HĐ') + (pct === null ? '' : ' · ' + pct + '%') + '</b></span><i><em style="width:' + Math.min(100, pct || 0) + '%"></em></i></div>';
    }).join('') + '</div>';
  }
  const gotOf = (task, t, acc, results) => t.kind === 'qty' ? results?.[t.channel] ?? 0 : (counter ||= planCounter(getContracts() || {}))(acc, task.plan, t);
  const personGoals = (task, id, targets, acc, results, edit) => goalsHtml(task.id + ':' + id, targets.map(t => ({ t, need: t.n, got: gotOf(task, t, acc, results) })), edit && (results || {}));
  const mineGoals = task => task.plan ? personGoals(task, 'me', task.plan.targets, data.myAcc, task.results, true) : '';
  const assigneeGoals = (task, a) => task.plan ? personGoals(task, a.assignee_id, targetsOf(task.plan, a.assignee_id), a.acc, a.results, true) : '';
  // Tổng cả nhóm nhận kế hoạch, cho người giao xem nhanh.
  const planTotals = task => !task.plan ? '' : goalsHtml(task.id + ':all', task.plan.targets.map(t => {
    const own = task.assignees.map(a => ({ a, n: t.by?.[a.assignee_id] ?? t.n })).filter(x => x.n > 0), list = own.map(x => gotOf(task, t, x.a.acc, x.a.results));
    return { t, need: own.reduce((s, x) => s + x.n, 0), got: list.includes(null) ? null : list.reduce((s, n) => s + n, 0) };
  }), false);
  // Cập nhật số và thanh % tại chỗ, không vẽ lại ô đang gõ.
  function paintGoals(goalKey, html) {
    const box = root.querySelector('[data-goals="' + CSS.escape(goalKey) + '"]'); if (!box) return;
    const next = document.createElement('div'); next.innerHTML = html;
    for (const [selector, copy] of [['.st-overall,.st-goal', (a, b) => { a.className = b.className; }], ['.st-pct', (a, b) => { a.textContent = b.textContent; }], ['em', (a, b) => { a.style.width = b.style.width; }]]) {
      const fresh = next.querySelectorAll(selector); box.querySelectorAll(selector).forEach((el, i) => fresh[i] && copy(el, fresh[i]));
    }
  }
  let saving = Promise.resolve();
  function saveResult(input) {
    const box = input.closest('[data-goals]'), [taskId, who] = box.dataset.goals.split(':'), mine = who === 'me';
    const task = (mine ? data.assigned : data.created).find(t => t.id === taskId), person = mine ? task : task?.assignees.find(a => a.assignee_id === who); if (!person) return;
    let results;
    try { input.setCustomValidity(''); if (input.validity.badInput) throw Error('Kết quả phải là số nguyên.'); results = validateResults(mine ? task.plan : { ...task.plan, targets: targetsOf(task.plan, who) }, who, Object.fromEntries([...box.querySelectorAll('[data-result]')].map(i => [i.dataset.result, i.value]))); }
    catch (error) { input.setCustomValidity(error.message); input.reportValidity(); return; }
    person.results = results;
    paintGoals(box.dataset.goals, mine ? mineGoals(task) : assigneeGoals(task, person)); if (!mine) paintGoals(taskId + ':all', planTotals(task));
    input.classList.remove('st-saved');
    saving = saving.then(() => api('POST', { action: 'task-result', task_id: taskId, ...(mine ? {} : { assignee_id: who }), results })).then(() => input.classList.add('st-saved')).catch(error => { alert('Chưa lưu được kết quả: ' + error.message); lastJson = ''; load(); });
  }

  function card(task, done) {
    const overdue = !done && isOverdue(task, data.today), k = key(task.id);
    return '<article class="st-task' + (overdue ? ' st-overdue' : '') + ((!done && !task.seen_at) || task.unread_replies ? ' st-new' : '') + '" data-task="' + esc(task.id) + '">'
      + '<header><strong>' + esc(task.title) + '</strong>' + (task.due_date ? '<span class="st-due">' + (overdue ? 'Quá hạn ' : 'Hạn ') + dueLabel(task) + '</span>' : '') + '</header>'
      + planTag(task) + mineGoals(task)
      + (task.body ? '<p>' + rich(task.body) + '</p>' : '') + filesHtml(task.attachments, task.id)
      + ccLine(task)
      + '<small>Giao bởi ' + esc(task.from) + ' · ' + time(task.created_at) + (done ? ' · Đã xong ' + time(task.done_at) : '') + '</small>'
      + (done && task.done_note ? '<p class="st-note">Ghi chú: ' + rich(task.done_note) + '</p>' : '')
      + '<div class="st-row">' + (done ? '<button type="button" data-task-undo>Chưa xong, làm lại</button>' : '<button type="button" class="st-primary" data-task-done-open' + (doneOpen.has(task.id) ? ' hidden' : '') + '>Báo đã xong</button>') + replyButton(k, task.reply_count, task.unread_replies) + '</div>'
      + (done ? '' : '<form class="st-done"' + (doneOpen.has(task.id) ? '' : ' hidden') + '><input maxlength="1000" data-done-input="' + esc(task.id) + '" placeholder="Ghi chú kết quả (không bắt buộc)"><button type="submit" class="st-primary">Xác nhận xong</button></form>')
      + (openThreads.has(k) ? threadHtml(k) : '')
      + '</article>';
  }

  function drawMine() {
    const open = data.assigned.filter(t => !t.done_at), done = data.assigned.filter(t => t.done_at);
    // Chưa xem only lists what is new (not opened yet, or with unread replies); the full list lives in "Việc được giao".
    const fresh = data.assigned.filter(t => (!t.done_at && (!t.seen_at || seenSent.has(t.id))) || t.unread_replies);
    const inbox = data.repliesInbox || [], cc = data.cc || [], freshCc = cc.filter(t => !t.seen_at || seenSent.has(t.id));
    if (view === 'unread') mineBox.innerHTML = (inbox.length ? '<h4>Nhân sự trả lời việc · ' + inbox.reduce((n, r) => n + r.unread, 0) + '</h4><div class="st-list">' + inbox.map(r => '<button type="button" class="st-inbox-item" data-open-reply="' + esc(r.task_id) + '" data-assignee="' + esc(r.assignee_id) + '"><strong>' + esc(r.name) + ' · ' + esc(r.title) + '</strong><span>' + esc(r.last_body) + '</span><small>' + time(r.last_at) + ' · ' + r.unread + ' tin mới</small></button>').join('') + '</div>' : '')
      + (fresh.length ? '<h4>Việc mới được giao · ' + fresh.length + '</h4><div class="st-list">' + fresh.map(t => card(t, !!t.done_at)).join('') + '</div>' : '')
      + (freshCc.length ? '<h4>Việc được Cc · ' + freshCc.length + '</h4><div class="st-list">' + freshCc.map(ccCard).join('') + '</div>' : '');
    else if (view === 'mine') mineBox.innerHTML = '<h4>Đang làm · ' + open.length + '</h4>' + (open.length ? '<div class="st-list">' + open.map(t => card(t, false)).join('') + '</div>' : '<p class="st-empty">Không có việc đang chờ làm.</p>')
      + (done.length ? '<h4>Đã hoàn thành · ' + done.length + '</h4><div class="st-list">' + done.map(t => card(t, true)).join('') + '</div>' : '')
      + (cc.length ? '<h4>Được Cc để nắm thông tin · ' + cc.length + '</h4><div class="st-list">' + cc.map(ccCard).join('') + '</div>' : '');
    else mineBox.innerHTML = '';
    mineBox.hidden = !mineBox.innerHTML;
  }

  // Ai đã được giao việc thì ô Cc của người đó bị khóa (ô khóa không được gửi đi).
  function syncCc() {
    const form = root.querySelector('.st-form'), box = form?.querySelector('.st-cc'); if (!box) return;
    const scope = form.querySelector('[name=scope]:checked')?.value, team = data.isManager ? Number(form.elements.team?.value) : data.myTeam;
    const picked = new Set([...form.querySelectorAll('[name=person]:checked')].map(x => x.value));
    const names = [];
    box.querySelectorAll('[name=cc]').forEach(input => {
      const p = data.ccPeople.find(x => x.id === input.value);
      input.disabled = scope === 'all' || (scope === 'team' ? p?.team === team : picked.has(input.value));
      input.closest('label').classList.toggle('st-cc-off', input.disabled);
      if (input.checked && !input.disabled) names.push(shortAcc(p.acc));
    });
    box.querySelector('.st-cc-picked').textContent = scope === 'all' ? 'Cả phòng đã nhận việc' : names.length ? names.join(', ') : 'Bấm để chọn (không bắt buộc)';
  }

  // ---- Phần kế hoạch trong mẫu giao việc ----
  const channelRow = () => '<div class="st-plan-row" data-target><select data-t-channel aria-label="Kênh bán"><option value="">Chọn kênh…</option>' + PLAN_CHANNELS.map(c => '<option>' + esc(c) + '</option>').join('') + '</select><input type="number" data-t-n min="0" max="999" inputmode="numeric" placeholder="Số lượng" aria-label="Số lượng"></div>';
  function planHtml() {
    return '<div class="st-wide st-plan" hidden><div class="st-plan-period"><b>Thời gian</b>' + [['week', 'Tuần này'], ['next', 'Tuần sau']].map(([k, v]) => '<button type="button" data-period="' + k + '" aria-pressed="false">' + v + '</button>').join('')
      + '<span class="st-plan-dates"><input type="date" name="plan_start" aria-label="Từ ngày"> → <input type="date" name="plan_end" min="' + data.today + '" aria-label="Đến ngày"></span></div>'
      + '<div class="st-plan-goals"><b>Cam kết số <small>mỗi người</small></b><label>Bán mới<input type="number" data-goal="sold" min="0" max="999" inputmode="numeric" placeholder="0"></label><label>Online<input type="number" data-goal="online" min="0" max="999" inputmode="numeric" placeholder="0"></label><p class="st-plan-rule"><b>Nguyên tắc thực hiện:</b> lấy từ kết quả dashboard trong kỳ, không nhập tay. Bán mới tính theo ngày tạo HĐ (tình trạng Bình thường), Online tính theo ngày Online. <b>% hoàn thành = Thực hiện ÷ Cam kết.</b></p></div>'
      + '<div class="st-plan-channels"><b>Theo kênh bán <small>mỗi người</small></b><div data-channels>' + channelRow() + '</div><button type="button" class="st-attach-btn" data-plan-add>＋ Thêm kênh bán</button></div>'
      + '<details class="st-plan-own"><summary>Đặt số riêng cho từng người</summary><div data-own></div></details></div>';
  }
  const planForm = () => root.querySelector('.st-form'), isPlan = () => planForm()?.elements.kind.value === 'plan';
  let titleAuto = '';
  function setTitle() { const f = planForm(), t = f.elements.title; if (t.value && t.value !== titleAuto) return; const s = f.elements.plan_start.value, e = f.elements.plan_end.value; titleAuto = isPlan() && s && e && e >= s ? planTitle({ start: s, end: e }) : ''; t.value = titleAuto; }
  function markPeriod() { const f = planForm(), s = f.elements.plan_start.value, e = f.elements.plan_end.value; let hit = false; f.querySelectorAll('[data-period]').forEach(b => { const p = planPeriod(b.dataset.period, data.today), on = !hit && p.start === s && p.end === e; hit ||= on; b.setAttribute('aria-pressed', on); }); setTitle(); }
  function setPeriod(kind) { const f = planForm(), p = planPeriod(kind, data.today); f.elements.plan_start.value = p.start; f.elements.plan_end.value = p.end; markPeriod(); }
  function syncKind() {
    const f = planForm(), plan = isPlan();
    f.querySelector('.st-plan').hidden = !plan; f.querySelector('.st-due-row').hidden = plan;
    f.querySelector('[data-title-label]').textContent = plan ? 'Tên kế hoạch' : 'Tên công việc'; f.querySelector('[data-body-label]').textContent = plan ? 'Nhiệm vụ khác / ghi chú (không bắt buộc)' : 'Nội dung';
    f.elements.body.placeholder = plan ? 'Ví dụ: Gọi 30 khách cũ, dán 200 tờ rơi khu Hòa Xuân…' : 'Yêu cầu cụ thể, kết quả cần báo lại…';
    f.querySelector('[type=submit]').textContent = plan ? 'Giao kế hoạch' : 'Giao việc';
    if (plan && !f.elements.plan_start.value) setPeriod(defaultPeriod(data.today)); setTitle(); drawOwn();
  }
  const recipients = () => { const f = planForm(), scope = f.elements.scope.value, team = data.isManager ? Number(f.elements.team?.value) : data.myTeam, picked = new Set([...f.querySelectorAll('[name=person]:checked')].map(x => x.value)); return data.people.filter(p => scope === 'all' || (scope === 'team' ? p.team === team : picked.has(p.id))); };
  function planTargets() {
    const f = planForm(), out = [];
    f.querySelectorAll('[data-goal]').forEach(i => out.push({ kind: i.dataset.goal, channel: '', n: i.value }));
    f.querySelectorAll('[data-target]').forEach(r => { const channel = r.querySelector('[data-t-channel]').value; if (channel) out.push({ kind: 'qty', channel, n: r.querySelector('[data-t-n]').value }); });
    return out;
  }
  // Bảng số riêng: để trống = dùng số chung. Giữ số đã gõ khi đổi người nhận hoặc đổi chỉ tiêu.
  const own = new Map();
  function drawOwn() {
    const f = planForm(), box = f.querySelector('[data-own]'); if (!isPlan() || !f.querySelector('.st-plan-own').open) return;
    const ts = planTargets(), people = recipients();
    box.innerHTML = people.length ? '<div class="st-own-grid" style="--n:' + ts.length + '"><span></span>' + ts.map(t => '<small>' + esc(targetLabel(t)) + '</small>').join('') + people.map(p => '<b>' + esc(shortAcc(p.acc)) + '</b>' + ts.map(t => { const k = p.id + '|' + t.kind + '|' + t.channel; return '<input type="number" min="0" max="999" inputmode="numeric" data-own-key="' + esc(k) + '" value="' + esc(own.get(k) ?? '') + '" placeholder="' + esc(t.n || 0) + '" aria-label="' + esc(shortAcc(p.acc) + ' ' + targetLabel(t)) + '">'; }).join('')).join('') + '</div>' : '<p class="st-empty">Chọn người nhận trước.</p>';
  }
  function planPayload() {
    const f = planForm(), ids = recipients().map(p => p.id);
    return { start: f.elements.plan_start.value, end: f.elements.plan_end.value, targets: planTargets().map(t => ({ ...t, n: Number(t.n) || 0, by: Object.fromEntries(ids.map(id => [id, own.get(id + '|' + t.kind + '|' + t.channel)]).filter(([, v]) => v !== undefined && v !== '').map(([id, v]) => [id, Number(v)])) })) };
  }

  function formHtml() {
    const teams = [...new Set(data.people.map(p => p.team))].sort(), ccTeams = [...new Set((data.ccPeople || []).map(p => p.team))].sort();
    const scopes = data.isManager
      ? '<label><input type="radio" name="scope" value="all" checked> Cả phòng</label><label><input type="radio" name="scope" value="team"> Bầy <select name="team">' + teams.map(t => '<option value="' + t + '">' + t + '</option>').join('') + '</select></label>'
      : '<label><input type="radio" name="scope" value="team" checked> Cả bầy ' + esc(data.myTeam) + '</label>';
    return '<div class="st-new-task"><form class="st-form"><div class="st-wide st-kind"><label><input type="radio" name="kind" value="task" checked><span>📋 Việc</span></label><label><input type="radio" name="kind" value="plan"><span>🗓 Kế hoạch tuần</span></label></div>'
      + '<label class="st-wide"><span data-title-label>Tên công việc</span><input name="title" maxlength="200" required placeholder="Ví dụ: Gọi lại khách hẹn lắp ngày mai"></label>'
      + planHtml()
      + '<label class="st-wide"><span data-body-label>Nội dung</span><textarea name="body" maxlength="2000" rows="2" placeholder="Yêu cầu cụ thể, kết quả cần báo lại…"></textarea></label>'
      + '<div class="st-wide">' + composerHtml('new') + '</div>'
      + '<div class="st-wide st-due-row"><label>Ngày hạn<input type="date" name="due_date" min="' + data.today + '"></label><label>Giờ hạn<input type="time" name="due_time" step="300"></label></div>'
      + '<fieldset><legend>Giao cho</legend><div class="st-scopes">' + scopes + '<label><input type="radio" name="scope" value="person"> Chọn nhân sự</label></div>'
      + '<div class="st-people" hidden>' + teams.map(t => '<div><b>Bầy ' + t + '</b>' + data.people.filter(p => p.team === t).map(p => '<label><input type="checkbox" name="person" value="' + esc(p.id) + '"> ' + esc(p.acc.replace(/^DNG\./, '')) + '</label>').join('') + '</div>').join('') + '</div></fieldset>'
      + '<details class="st-wide st-cc"><summary><b>Cc nắm thông tin:</b> <span class="st-cc-picked"></span></summary><div class="st-people">' + ccTeams.map(t => '<div><b>Bầy ' + t + '</b>' + data.ccPeople.filter(p => p.team === t).map(p => '<label><input type="checkbox" name="cc" value="' + esc(p.id) + '"> ' + esc(shortAcc(p.acc)) + '</label>').join('') + '</div>').join('') + '</div></details>'
      + '<div class="st-row"><button type="submit" class="st-primary">Giao việc</button><span class="st-msg" role="status"></span></div></form></div>';
  }

  // Names of the people who received the task, coloured by status; long lists collapse to "+N" until the card is expanded.
  function assigneeChips(task) {
    const list = task.assignees, limit = expanded.has(task.id) ? list.length : 8;
    const chip = a => '<span class="st-who ' + (a.done_at ? 'st-who-done' : a.seen_at ? 'st-who-seen' : 'st-who-new') + '" title="' + esc(a.name) + ' · ' + (a.done_at ? 'Đã xong' : a.seen_at ? 'Đã xem, đang làm' : 'Chưa xem') + '">' + (a.done_at ? '✓ ' : '') + esc(a.name.replace(/^DNG\./, '')) + '</span>';
    return '<div class="st-whos"><span class="st-whos-label">Người nhận:</span>' + list.slice(0, limit).map(chip).join('')
      + (list.length > limit ? '<button type="button" class="st-who st-who-more" data-task-expand>+' + (list.length - limit) + ' người</button>' : '') + '</div>';
  }

  function drawCreated() {
    const list = manageBox.querySelector('.st-created');
    // Trưởng phòng sees every task; the filter splits own tasks from those Trưởng Bầy assigned.
    const shown = data.created.filter(t => createdFilter === 'all' || (createdFilter === 'plan' ? !!t.plan : (createdFilter === 'own') === !!t.own));
    list.innerHTML = shown.length ? shown.map(task => {
      const p = taskProgress(task.assignees), scope = task.scope === 'team' ? 'Bầy ' + task.target_team : TASK_SCOPE_LABEL[task.scope];
      const overdue = p.done < p.total && isOverdue(task, data.today), unread = task.assignees.reduce((n, a) => n + (a.unread || 0), 0);
      return '<article class="st-task' + (overdue ? ' st-overdue' : '') + '" data-created="' + esc(task.id) + '"><header><strong>' + esc(task.title) + '</strong><span class="st-chips">' + (unread ? '<span class="st-unread-chip" title="' + unread + ' trả lời mới">💬 ' + unread + ' mới</span>' : '') + '<button type="button" class="st-progress' + (p.done === p.total ? ' st-complete' : '') + '" data-task-expand aria-expanded="' + expanded.has(task.id) + '">' + p.done + '/' + p.total + ' xong</button></span></header>'
        + planTag(task) + planTotals(task) + (task.body ? '<p>' + rich(task.body) + '</p>' : '') + filesHtml(task.attachments, task.id)
        + assigneeChips(task) + ccLine(task, true)
        + '<small>' + esc(scope) + (task.due_date ? ' · ' + (overdue ? 'Quá hạn ' : 'Hạn ') + dueLabel(task) : '') + ' · Giao bởi ' + esc(task.from) + ' ' + time(task.created_at) + '</small>'
        // Plain rows (not a <table>), so the dashboard's table zoom/scroll wrappers never attach here.
        + (expanded.has(task.id) ? '<div class="st-people-list">' + task.assignees.map(a => { const k = key(task.id, a.assignee_id); return '<div class="st-person' + (openThreads.has(k) ? ' st-open' : '') + '"><div class="st-person-main">' + personHead(a) + assigneeGoals(task, a) + '</div><div class="st-person-acts">' + (a.done_at ? '<button type="button" class="st-reopen-btn" data-person-undo="' + esc(a.assignee_id) + '">Mở lại</button>' : '<button type="button" class="st-done-btn" data-person-done="' + esc(a.assignee_id) + '">✓ Hoàn tất</button>') + replyButton(k, a.reply_count, a.unread) + '</div>' + (openThreads.has(k) ? threadHtml(k) : '') + '</div>'; }).join('') + '</div><div class="st-row">' + (task.assignees.some(a => !a.done_at) ? '<button type="button" class="st-done-btn" data-task-complete>✓ Hoàn tất việc</button>' : '') + '<button type="button" data-task-cancel>Hủy việc này</button></div>' : '')
        + '</article>';
    }).join('') : '<p class="st-empty">' + (createdFilter === 'lead' ? 'Trưởng Bầy chưa giao việc nào.' : 'Chưa có việc nào được giao.') + '</p>';
  }

  // Tab "Giao việc" shows only the form; tab "Việc đã giao" shows only the list with progress.
  function drawManage() {
    manageBox.hidden = !['new', 'assigned'].includes(view) || !data?.canAssign;
    if (manageBox.hidden || !data) return;
    if (!formReady) { manageBox.innerHTML = '<div class="st-new-wrap"><h4>Giao việc mới</h4>' + formHtml() + '</div><div class="st-assigned-wrap"><h4>Việc đã giao <span class="st-count"></span></h4><div class="st-filter" hidden></div><div class="st-created"></div></div>'; formReady = true; syncCc(); }
    manageBox.querySelector('.st-new-wrap').hidden = view !== 'new';
    manageBox.querySelector('.st-assigned-wrap').hidden = view !== 'assigned';
    manageBox.querySelector('.st-count').textContent = data.created.length ? '· ' + data.created.length : '';
    const filter = manageBox.querySelector('.st-filter'), ownCount = data.created.filter(t => t.own).length;
    const plans = data.created.filter(t => t.plan).length; filter.hidden = !data.isManager && !plans;
    filter.innerHTML = [['all', 'Tất cả', data.created.length], ...(data.isManager ? [['own', 'TP giao', ownCount], ['lead', 'Trưởng Bầy giao', data.created.length - ownCount]] : []), ['plan', '🗓 Kế hoạch', plans]]
      .map(([v, label, n]) => '<button type="button" data-created-filter="' + v + '" aria-pressed="' + (createdFilter === v) + '">' + label + ' <b>' + n + '</b></button>').join('');
    drawCreated();
  }
  function addTabs() {
    if (tabAdded) return; tabAdded = true;
    // Order: Chưa xem · Đã xem · Việc được giao (người nhận việc) · Giao việc · Việc đã giao (TP / Trưởng Bầy).
    const items = [];
    if (!data.isManager) items.push(['mine', 'Việc được giao', 'Được giao']);
    if (data.canAssign) items.push(['new', 'Giao việc'], ['assigned', 'Việc đã giao', 'Đã giao']);
    tabs.insertAdjacentHTML('beforeend', items.map(([v, label, short]) => '<button type="button" data-inbox-view="' + v + '" aria-pressed="false" title="' + label + '">' + (short ? '<span class="t-full">' + label + '</span><span class="t-short">' + short + '</span>' : label) + '</button>').join(''));
    tabs.dataset.tabCount = String(tabs.querySelectorAll('[data-inbox-view]').length);
  }
  function tabCounts() {
    const mine = tabs.querySelector('[data-inbox-view="mine"]'), assigned = tabs.querySelector('[data-inbox-view="assigned"]');
    const open = data.assigned.filter(t => !t.done_at).length, replies = data.created.reduce((n, t) => n + t.assignees.reduce((m, a) => m + (a.unread || 0), 0), 0);
    if (mine) { if (open) mine.dataset.count = String(open); else delete mine.dataset.count; }
    if (assigned) { if (replies) assigned.dataset.count = String(replies); else delete assigned.dataset.count; }
  }

  function draw() {
    if (!data) { root.hidden = true; return; }
    counter = null;   // đếm lại theo HĐ mới nhất mỗi lần vẽ
    addTabs(); tabCounts();
    // Keep typed replies/notes and focus across the 20-second refresh.
    root.querySelectorAll('[data-thread-input],[data-done-input]').forEach(el => drafts.set(el.dataset.threadInput || 'done:' + el.dataset.doneInput, el.value));
    const focused = document.activeElement?.closest?.('.st-root') ? (document.activeElement.dataset.threadInput || (document.activeElement.dataset.doneInput && 'done:' + document.activeElement.dataset.doneInput)) : null;
    root.hidden = false; drawMine(); drawManage();
    root.querySelectorAll('[data-thread-input],[data-done-input]').forEach(el => { const k = el.dataset.threadInput || 'done:' + el.dataset.doneInput; if (drafts.has(k)) el.value = drafts.get(k); if (k === focused) el.focus(); });
    root.querySelectorAll('.st-messages').forEach(el => { el.scrollTop = el.scrollHeight; });
    fillThumbs();
    if (view === 'unread' || view === 'mine') {
      const ids = data.assigned.filter(t => !t.done_at && !t.seen_at && !seenSent.has(t.id)).map(t => t.id);
      const ccIds = (data.cc || []).filter(t => !t.seen_at && !seenSent.has(t.id)).map(t => t.id), all = [...ids, ...ccIds];
      if (all.length && root.closest('dialog')?.open) { all.forEach(id => seenSent.add(id)); api('POST', { action: 'task-seen', task_ids: ids, cc_ids: ccIds }).catch(() => all.forEach(id => seenSent.delete(id))).finally(onChange); }
    }
  }

  async function load() {
    if (busy) { pending = true; return; } busy = true;
    try { const next = await api('GET', { tasks: 'mine' }), json = JSON.stringify(next); if (document.activeElement?.dataset?.result) return; data = next; if (json !== lastJson) { lastJson = json; draw(); } onChange(); for (const k of openThreads) loadThread(k, true); }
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
    if (event.target.dataset.result) { saveResult(event.target); return; }
    if (event.target.name === 'scope') root.querySelector('.st-people').hidden = event.target.value !== 'person';
    if (['scope', 'team', 'person', 'cc'].includes(event.target.name)) syncCc();
    if (event.target.name === 'kind') syncKind();
    if (['plan_start', 'plan_end'].includes(event.target.name)) markPeriod();
    if (['scope', 'team', 'person'].includes(event.target.name) || event.target.matches('[data-t-channel],[data-goal],[data-t-n]')) drawOwn();
    if (event.target.matches('[data-attach-file]')) {
      const box = event.target.closest('[data-attach]'), k = box.dataset.attach, status = statusFor(box);
      if (status) status.textContent = '';
      for (const file of event.target.files) {
        try { const v = validateTaskFile({ fileName: file.name, size: file.size }, DOCUMENT_TYPES); addPending(k, { type: 'file', file, name: v.fileName, ext: v.extension, size: v.size }, status); }
        catch (error) { if (status) status.textContent = file.name + ': ' + error.message; }
      }
      drawComposer(k);
    }
  });
  root.addEventListener('input', event => { if (event.target.dataset.result) event.target.setCustomValidity(''); if (event.target.dataset.ownKey) own.set(event.target.dataset.ownKey, event.target.value); });
  root.addEventListener('toggle', event => { if (event.target.classList.contains('st-plan-own')) drawOwn(); }, true);
  const statusFor = el => el.closest('[data-thread]')?.querySelector('.st-msg') || el.closest('form')?.querySelector('.st-msg');
  root.addEventListener('click', event => {
    const article = event.target.closest('[data-task]'), created = event.target.closest('[data-created]');
    const toggle = event.target.closest('[data-thread-toggle]');
    if (toggle) { const k = toggle.dataset.threadToggle; if (openThreads.has(k)) { openThreads.delete(k); draw(); } else { openThreads.add(k); draw(); loadThread(k); } onChange(); return; }
    if (event.target.closest('[data-cc-expand]')) { expanded.add(event.target.closest('[data-cc-task]').dataset.ccTask); draw(); return; }
    const period = event.target.closest('[data-period]'); if (period) { setPeriod(period.dataset.period); return; }
    if (event.target.closest('[data-plan-add]')) { const box = root.querySelector('[data-channels]'); if (box.children.length < PLAN_CHANNELS.length) box.insertAdjacentHTML('beforeend', channelRow()); return; }
    const attachBox = event.target.closest('[data-attach]');
    if (attachBox && event.target.closest('[data-attach-link]')) {
      const value = prompt('Dán link cần đính kèm (http/https):'); if (!value) return;
      const status = statusFor(attachBox);
      try { addPending(attachBox.dataset.attach, { type: 'link', url: normalizeLink(value) }, status); drawComposer(attachBox.dataset.attach); } catch (error) { if (status) status.textContent = error.message; else alert(error.message); }
      return;
    }
    const remove = event.target.closest('[data-attach-remove]');
    if (attachBox && remove) { const list = attachQueue.get(attachBox.dataset.attach) || []; list.splice(Number(remove.dataset.attachRemove), 1); drawComposer(attachBox.dataset.attach); return; }
    const fileButton = event.target.closest('[data-file]');
    if (fileButton) {
      const win = window.open('', '_blank'); if (win) win.opener = null;
      fileUrl(fileButton.dataset.fileTask, fileButton.dataset.file).then(url => { if (win) win.location.href = url; else location.href = url; }).catch(error => { win?.close(); alert(error.message); });
      return;
    }
    const reactBox = event.target.closest('[data-react-msg]');
    if (reactBox) {
      if (event.target.closest('[data-react-more]')) { reactBox.classList.toggle('st-react-open'); return; }
      const b = event.target.closest('[data-react]'); if (!b) return;
      const k = reactBox.closest('[data-thread]').dataset.thread, msgId = reactBox.dataset.reactMsg, cur = threads.get(k)?.find(x => x.id === msgId)?.reactions?.mine;
      react(k, msgId, b.dataset.react === cur ? '' : b.dataset.react, b); return;
    }
    const completeAll = event.target.closest('[data-task-complete]');
    if (completeAll && created) {
      const task = data.created.find(t => t.id === created.dataset.created), left = task?.assignees.filter(a => !a.done_at) || [];
      if (!left.length || !confirm('Xác nhận hoàn tất việc này cho ' + left.length + ' nhân sự chưa xong?')) return;
      completeAll.disabled = true;
      (async () => { try { for (const a of left) await api('POST', { action: 'task-done', task_id: task.id, assignee_id: a.assignee_id }); } catch (error) { alert(error.message); } lastJson = ''; await load(); })();
      return;
    }
    const personDone = event.target.closest('[data-person-done],[data-person-undo]');
    if (personDone && created) {
      const done = personDone.hasAttribute('data-person-done'), who = personDone.dataset.personDone || personDone.dataset.personUndo;
      if (done ? confirm('Xác nhận nhân sự này đã hoàn tất việc?') : confirm('Mở lại việc cho nhân sự này?')) act({ action: done ? 'task-done' : 'task-undo', task_id: created.dataset.created, assignee_id: who }, personDone);
      return;
    }
    const inboxItem = event.target.closest('[data-open-reply]');
    if (inboxItem) { openReply(inboxItem.dataset.openReply, inboxItem.dataset.assignee); return; }
    if (event.target.closest('[data-task-done-open]')) { doneOpen.add(article.dataset.task); draw(); root.querySelector('[data-done-input="' + CSS.escape(article.dataset.task) + '"]')?.focus(); return; }
    if (event.target.closest('[data-task-undo]')) { act({ action: 'task-undo', task_id: article.dataset.task }, event.target); return; }
    const filterButton = event.target.closest('[data-created-filter]');
    if (filterButton) { createdFilter = filterButton.dataset.createdFilter; drawManage(); return; }
    if (event.target.closest('[data-task-expand]')) { const id = created.dataset.created; expanded.has(id) ? expanded.delete(id) : expanded.add(id); drawCreated(); return; }
    if (event.target.closest('[data-task-cancel]') && confirm('Hủy việc này? Nhân sự sẽ không còn thấy việc trong chuông.')) act({ action: 'task-cancel', task_id: created.dataset.created }, event.target);
  });
  root.addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target;
    if (form.classList.contains('st-reply')) {
      const box = form.closest('[data-thread]'), k = box.dataset.thread, [task, assignee] = k.split(':'), input = form.querySelector('textarea'), body = input.value.trim(), button = form.querySelector('button'), msg = box.querySelector('.st-msg');
      const queued = attachQueue.get(k) || [], sig = body + '|' + queued.length;
      if (!body && !queued.length) { msg.textContent = 'Nhập nội dung hoặc đính kèm ảnh, tệp, link.'; return; }
      const pendingReply = replyIds.get(k); const id = pendingReply?.sig === sig ? pendingReply.id : crypto.randomUUID(); replyIds.set(k, { id, sig });
      button.disabled = true; msg.textContent = 'Đang gửi…';
      try {
        const attachments = await uploadAll(k, msg); msg.textContent = 'Đang gửi…';
        const result = await api('POST', { action: 'task-reply', task_id: task, ...(assignee !== 'me' ? { assignee_id: assignee } : {}), body, attachments, request_id: id });
        replyIds.delete(k); drafts.delete(k); attachQueue.delete(k); threads.set(k, result.messages); input.value = ''; lastJson = ''; draw(); load();
      } catch (error) { msg.textContent = error.message + ' Nội dung vẫn được giữ để thử lại.'; }
      finally { if (button.isConnected) button.disabled = false; }
      return;
    }
    if (form.classList.contains('st-done')) { const id = form.closest('[data-task]').dataset.task; if (await act({ action: 'task-done', task_id: id, note: form.querySelector('input').value }, form.querySelector('button'))) { doneOpen.delete(id); drafts.delete('done:' + id); } return; }
    const fd = new FormData(form), msg = form.querySelector('.st-msg'), button = form.querySelector('[type=submit]');
    const payload = { action: 'task-create', title: fd.get('title'), body: fd.get('body'), due_date: fd.get('due_date') || null, due_time: fd.get('due_time') || null, scope: fd.get('scope'), team: Number(fd.get('team')) || null, assignee_ids: fd.getAll('person'), cc_ids: fd.getAll('cc') };
    const plan = fd.get('kind') === 'plan';
    if (plan) {
      payload.plan = planPayload(); payload.due_date = payload.due_time = null;
      if ([...form.querySelectorAll('[data-target]')].some(r => !r.querySelector('[data-t-channel]').value && r.querySelector('[data-t-n]').value)) { msg.textContent = 'Có số lượng chưa chọn kênh.'; return; }
      const blank = payload.plan.targets.find(t => t.kind === 'qty' && !t.n && !Object.values(t.by).some(Boolean)); if (blank) { msg.textContent = 'Nhập số lượng cho ' + blank.channel + '.'; return; }
    }
    if (payload.scope === 'person' && !payload.assignee_ids.length) { msg.textContent = 'Chọn ít nhất 1 nhân sự.'; return; }
    if (payload.due_time && !payload.due_date) { msg.textContent = 'Chọn ngày hạn trước khi chọn giờ hạn.'; return; }
    if (payload.due_time && payload.due_date === data.today && payload.due_time <= vnClock()) { msg.textContent = 'Giờ hạn hôm nay đã qua, chọn giờ muộn hơn.'; return; }
    const k = JSON.stringify(payload) + '|' + (attachQueue.get('new') || []).map(a => a.url || a.name + a.size).join(','); if (k !== lastPayload) { requestId = crypto.randomUUID(); lastPayload = k; }
    button.disabled = true; msg.textContent = plan ? 'Đang giao kế hoạch…' : 'Đang giao việc…';
    try {
      const attachments = await uploadAll('new', msg); msg.textContent = 'Đang giao việc…';
      const result = await api('POST', { ...payload, attachments, request_id: requestId });
      attachQueue.delete('new'); drawComposer('new'); form.reset(); form.querySelector('.st-people').hidden = true; form.querySelector('.st-cc').open = false; syncCc(); lastPayload = '';
      own.clear(); titleAuto = ''; form.querySelector('[data-channels]').innerHTML = channelRow(); form.querySelector('.st-plan-own').open = false; form.elements.kind.value = plan ? 'plan' : 'task'; syncKind(); requestId = crypto.randomUUID();
      msg.textContent = (plan ? 'Đã giao kế hoạch cho ' : 'Đã giao cho ') + result.assigned + ' nhân sự' + (result.cc ? ', Cc ' + result.cc + ' người' : '') + '. Theo dõi ở tab Việc đã giao.'; lastJson = ''; await load();
    } catch (error) { msg.textContent = error.message + ' Nội dung vẫn được giữ để thử lại.'; }
    finally { button.disabled = false; }
  });

  return { load, unseen, show(next) { view = next; if (data) draw(); } };
}
