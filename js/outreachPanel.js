// Tiếp cận Zalo (Digital Worker) – thống kê chiến dịch Chốt Care và phản hồi KHTN / đối tác. Chỉ Trưởng phòng.
import { getSession } from './auth.js';
import './outreachPanel.css';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = v => v ? new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—';
const n = v => Number(v || 0).toLocaleString('vi-VN');
const pct = (a, b) => b ? (Math.round(a / b * 1000) / 10).toLocaleString('vi-VN') + '%' : '—';
const SEG = { partner: '🤝 Đối tác', customer: '🙋 KHTN' };

export function outreachStats(campaigns, contacts, includeTest = false) {
  const camps = campaigns.filter(c => includeTest || !c.is_test), ids = new Set(camps.map(c => c.id));
  const rows = contacts.filter(c => ids.has(c.campaign_id)), segOf = new Map(camps.map(c => [c.id, c.segment]));
  const blank = () => ({ contacts: 0, replied: 0, agreed: 0, won: 0 });
  const add = (o, c) => { o.contacts++; if (c.status !== 'sent') o.replied++; if (['agreed', 'assigned', 'won'].includes(c.status)) o.agreed++; if (c.status === 'won') o.won++; };
  const total = blank(), bySeg = { partner: blank(), customer: blank() }, byCamp = {}, byModel = {};
  for (const c of rows) {
    add(total, c); add(bySeg[segOf.get(c.campaign_id)] || blank(), c);
    add(byCamp[c.campaign_id] ||= blank(), c);
    add(byModel[c.model || 'Chưa phân loại'] ||= blank(), c);
  }
  const sent = camps.reduce((s, c) => s + (c.sent_success ?? 0), 0);
  return { camps, total, bySeg, byCamp, byModel, sent };
}

// place(section): chèn bảng vào trang; mặc định sau .lw-notice (Kho dữ liệu)
export function installOutreachPanel(root, place = s => root.querySelector('.lw-notice').after(s), title = '📨 Tiếp cận Zalo – Digital Worker', readOnly = false) {
  const section = document.createElement('section');
  section.className = 'or-panel';
  section.innerHTML = `<details open><summary><b>${esc(title)}</b><span data-or-sub>Chiến dịch gửi qua Chốt Care từ GM Scanner · phản hồi tự cập nhật</span>
   <span class="or-tools"><label><input type="checkbox" data-or-test> Gồm gửi thử</label><button type="button" data-or="reload">↻</button></span></summary>
   <p class="or-msg" role="status" aria-live="polite"></p><div class="or-kpis"></div>
   <div class="or-grid"><div><h4>Phản hồi cần xử lý</h4><div class="or-scroll"><table><thead><tr><th>Khách / Đối tác</th><th>Tin trả lời</th><th>Trạng thái</th></tr></thead><tbody data-or-replies></tbody></table></div></div>
   <div><div><h4>Theo chiến dịch</h4><div class="or-scroll"><table><thead><tr><th>Chiến dịch</th><th>Số</th><th>Gửi OK</th><th>Phản hồi</th></tr></thead><tbody data-or-camps></tbody></table></div></div>
   <div><h4>Theo mô hình kinh doanh</h4><div class="or-scroll"><table><thead><tr><th>Mô hình</th><th>Số</th><th>Phản hồi</th><th>Tỷ lệ</th></tr></thead><tbody data-or-models></tbody></table></div></div></div></div>
   <details class="or-com"><summary>💰 Chính sách hoa hồng đối tác (AI dùng khi trả lời đối tác)</summary><table><thead><tr><th>Dịch vụ</th><th>Hoa hồng (đ)</th><th>Đơn vị</th><th></th></tr></thead><tbody data-or-com></tbody></table>
   <div class="or-com-actions"><button type="button" data-or="com-add">＋ Thêm dòng</button><button type="button" data-or="com-save" class="primary">Lưu chính sách</button></div></details></details>`;
  place(section);
  const $ = s => section.querySelector(s), msg = t => { $('.or-msg').textContent = t; };
  let data = null, loading = false;
  async function api(body) {
    const session = await getSession();
    if (!session?.access_token) throw Error('Vui lòng đăng nhập lại.');
    const r = await fetch('/api/lead-warehouse?mode=outreach', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) { section.hidden = true; throw Error(''); }   // chỉ Trưởng phòng
    if (!r.ok) throw Error(j.error || 'Chưa tải được dữ liệu tiếp cận.');
    return j;
  }
  function aiBox(r) {
    if (!r.ai_reply) return readOnly ? '' : `<div class="or-ai"><button type="button" data-or-suggest="${r.id}">🤖 AI soạn gợi ý trả lời</button></div>`;
    return `<div class="or-ai"><b>🤖 Gợi ý · ${esc((data.intents || {})[r.ai_intent] || '')}${r.ai_package ? ' · ' + esc(r.ai_package) : ''}</b><p>${esc(r.ai_reply)}</p>${r.ai_next ? `<small>➡ ${esc(r.ai_next)}</small>` : ''}<span><button type="button" data-or-copy="${r.id}">Sao chép</button>${readOnly ? '' : `<button type="button" data-or-suggest="${r.id}">Soạn lại</button>`}</span></div>`;
  }
  // Chốt Care: #mã kịch bản; Top Zalo: nhãn TZ. Trưởng phòng thấy thêm tên nhân viên.
  function campTag(c) {
    const who = data && data.isManager && data.owners && data.owners[c.owner_id] ? ' · ' + esc(data.owners[c.owner_id]) : '';
    return (c.tool === 'top_zalo' ? 'Top Zalo' : '#' + esc(c.cc_id)) + (c.source === 'import' ? ' · 📥 Nạp data' : '') + who;
  }
  function drawCommission() {
    $('.or-com').hidden = !(data && data.isManager);
    const rows = (data && data.commission) || [];
    $('[data-or-com]').innerHTML = rows.map((r, i) => `<tr><td><input data-com-s="${i}" value="${esc(r.service)}" maxlength="120"></td><td><input data-com-a="${i}" value="${esc(r.amount)}" inputmode="numeric"></td><td><input data-com-u="${i}" value="${esc(r.unit)}" maxlength="40"></td><td><button type="button" data-com-del="${i}">✕</button></td></tr>`).join('');
  }
  function readCommission() {
    return [...section.querySelectorAll('[data-com-s]')].map(el => { const i = el.dataset.comS; return { service: el.value.trim(), amount: Number(String(section.querySelector(`[data-com-a="${i}"]`).value).replace(/\D/g, '')), unit: section.querySelector(`[data-com-u="${i}"]`).value.trim() }; });
  }
  // Nhắc 5/10/15 phút: phản hồi chưa xử lý thì hiện thời gian khách đã chờ
  function slaTag(r) {
    if (!r.sla_start || !r.last_reply_at || (r.handled_at && r.handled_at >= r.last_reply_at)) return '';
    const m = Math.max(0, Math.floor((Date.now() - Date.parse(r.sla_start)) / 60000));
    return m >= 15 || r.sla_level >= 3 ? `<span class="or-sla late">🚨 Chờ ${m} phút · đã báo TP</span>` : `<span class="or-sla${m >= 5 ? ' warn' : ''}">⏳ Chờ ${m} phút</span>`;
  }
  function draw() {
    if (!data) return;
    const withTest = $('[data-or-test]').checked, s = outreachStats(data.campaigns, data.contacts, withTest), ids = new Set(s.camps.map(c => c.id));
    const kpi = (label, value, sub = '') => `<div><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;
    $('.or-kpis').innerHTML = kpi('Chiến dịch', n(s.camps.length)) + kpi('Số đưa vào gửi', n(s.total.contacts), `Chốt Care báo gửi OK: ${n(s.sent)}`)
      + kpi('Phản hồi', n(s.total.replied), 'Tỷ lệ ' + pct(s.total.replied, s.sent || s.total.contacts))
      + kpi('🙋 KHTN phản hồi', n(s.bySeg.customer.replied), `/ ${n(s.bySeg.customer.contacts)} số`) + kpi('🤝 Đối tác phản hồi', n(s.bySeg.partner.replied), `/ ${n(s.bySeg.partner.contacts)} số`)
      + kpi('Đồng ý tư vấn', n(s.total.agreed), `Đã ký HĐ: ${n(s.total.won)}`);
    const camp = new Map(data.campaigns.map(c => [c.id, c]));
    const replies = data.replies.filter(r => ids.has(r.campaign_id));
    $('[data-or-replies]').innerHTML = replies.length ? replies.map(r => { const c = camp.get(r.campaign_id) || {}; return `<tr><td>${slaTag(r)}<b>${esc(r.name || r.phone)}</b><small>${esc(r.phone)} · ${SEG[c.segment] || ''}${c.is_test ? ' · thử' : ''}</small><small>${esc([r.model, r.category].filter(Boolean).join(' · '))}</small>${r.offer ? `<small>Gợi ý: ${esc(r.offer)}</small>` : ''}${r.address ? `<small>📍 ${esc(r.address)}</small>` : ''}</td>
      <td>${r.reply_text === '[chat.reaction]' ? '👍 Tin gần nhất: khách thả cảm xúc' : `“${esc(r.reply_text)}”`}<small>${time(r.last_reply_at)} · Zalo ${esc(r.zalo_account)}${r.reply_count > 1 ? ` · ${n(r.reply_count)} tin` : ''}</small><small>${campTag(c)} ${esc(c.name || '')}</small>${aiBox(r)}</td>
      <td>${readOnly ? `<b>${esc(data.statuses[r.status] || r.status)}</b><small>${esc(r.note)}</small>` : `<select data-or-id="${r.id}">${Object.entries(data.statuses).map(([k, v]) => `<option value="${k}"${k === r.status ? ' selected' : ''}>${v}</option>`).join('')}</select><input data-or-note="${r.id}" value="${esc(r.note)}" placeholder="Ghi chú" maxlength="1000">`}</td></tr>`; }).join('')
      : '<tr><td colspan="3">Chưa có phản hồi nào.</td></tr>';
    $('[data-or-camps]').innerHTML = s.camps.length ? s.camps.map(c => { const b = s.byCamp[c.id] || { contacts: 0, replied: 0 }; return `<tr><td><b>${campTag(c)}</b> ${esc(c.name)}<small>${SEG[c.segment]}${c.is_test ? ' · gửi thử' : ''} · ${time(c.started_at)}${c.created_by ? ' · ' + esc(c.created_by) : ''}</small></td><td>${n(c.phones_count || b.contacts)}</td><td>${c.sent_success == null ? '—' : n(c.sent_success)}${c.sent_failed ? `<small>lỗi ${n(c.sent_failed)}</small>` : ''}</td><td>${n(b.replied)}<small>${pct(b.replied, c.sent_success || b.contacts)}</small></td></tr>`; }).join('')
      : '<tr><td colspan="4">Chưa có chiến dịch. Ra lệnh /gui trên Telegram để bắt đầu.</td></tr>';
    const models = Object.entries(s.byModel).sort((a, b) => b[1].contacts - a[1].contacts);
    $('[data-or-models]').innerHTML = models.length ? models.map(([m, b]) => `<tr><td>${esc(m)}</td><td>${n(b.contacts)}</td><td>${n(b.replied)}</td><td>${pct(b.replied, b.contacts)}</td></tr>`).join('') : '<tr><td colspan="4">—</td></tr>';
  }
  async function load() {
    if (loading) return; loading = true; msg('');
    try { data = await api(); section.hidden = false; draw(); drawCommission(); } catch (e) { msg(e.message); } finally { loading = false; }
  }
  async function save(id) {
    const status = $(`[data-or-id="${id}"]`).value, note = $(`[data-or-note="${id}"]`).value;
    try { await api({ id, status, note }); await load(); msg('Đã lưu trạng thái.'); } catch (e) { msg(e.message); }
  }
  section.addEventListener('change', e => { if (e.target.closest('.or-com')) return; const id = Number(e.target.dataset.orId || e.target.dataset.orNote); if (e.target.matches('[data-or-test]')) draw(); else if (id) save(id); });
  $('[data-or="reload"]').addEventListener('click', e => { e.preventDefault(); load(); });
  section.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !data) return;
    if (b.dataset.orCopy) { const r = data.replies.find(x => x.id === Number(b.dataset.orCopy)); try { await navigator.clipboard.writeText(r.ai_reply); msg('Đã sao chép gợi ý. Dán vào Zalo / Chốt Care, xem lại rồi gửi.'); } catch { msg('Trình duyệt chặn sao chép, anh bôi đen nội dung để chép.'); } return; }
    if (b.dataset.orSuggest) { b.disabled = true; b.textContent = 'AI đang soạn…'; try { await api({ action: 'suggest', id: Number(b.dataset.orSuggest) }); await load(); msg('AI đã soạn gợi ý. Anh xem lại trước khi gửi.'); } catch (err) { msg(err.message); b.disabled = false; b.textContent = '🤖 Thử lại'; } return; }
    if (b.dataset.comDel) { data.commission = readCommission().filter((_, i) => i !== Number(b.dataset.comDel)); drawCommission(); return; }
    if (b.dataset.or === 'com-add') { data.commission = readCommission().concat({ service: '', amount: 0, unit: 'Dịch vụ' }); drawCommission(); return; }
    if (b.dataset.or === 'com-save') { try { const r = await api({ action: 'commission', rows: readCommission() }); data.commission = r.commission; drawCommission(); msg('Đã lưu chính sách hoa hồng.'); } catch (err) { msg(err.message); } }
  });
  load();
  return { reload: load, clear() { data = null; $('[data-or-replies]').textContent = ''; $('[data-or-camps]').textContent = ''; $('.or-kpis').textContent = ''; } };
}
