// Kho kịch bản IBB5 – một kho chung cho cả phòng, dùng cho Chốt Care và Top Zalo (anh Tường chốt 21/12/2026).
// Trưởng phòng thêm / sửa / nhân bản / bật-tắt / xóa (nút "⋯ Tùy chọn"), đính kèm tối đa 2 ảnh mỗi kịch bản;
// nhân viên xem, sao chép và gọi ra trên Telegram (/kichban, /gui … khtn <mã>).
import { getSession } from './auth.js';
import './scriptLibrary.css';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = v => Number(v || 0).toLocaleString('vi-VN');
const pct = (a, b) => (b ? (Math.round(a / b * 1000) / 10).toLocaleString('vi-VN') + '%' : '—');
export const AUDIENCE = { customer: '🙋 KHTN', partner: '🤝 Đối tác', old: '🔁 KH cũ' };
export const CHANNEL = { chot_care: 'Chốt Care', top_zalo: 'Top Zalo' };
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// Ô tự điền: kịch bản chung, khi chạy thay bằng tên + SĐT của sale đang dùng
export const fillText = (t, me) => String(t).replaceAll('{ten_sale}', me?.name || '{ten_sale}').replaceAll('{sdt_sale}', me?.phone || '{sdt_sale}');
const markVars = html => html.replace(/\{(ten_sale|sdt_sale)\}/g, m => `<mark class="sl-var">${m}</mark>`);

export function installScriptLibrary(root, place) {
  const section = document.createElement('section');
  section.className = 'sl-panel';
  section.innerHTML = `<details open><summary><b>📚 Kho kịch bản IBB5</b><span class="sl-sub">Dùng chung cả phòng · Chốt Care &amp; Top Zalo · gọi trên Telegram: /kichban, /gui 1 khtn &lt;mã&gt; (Maps) · /gui tt khtn &lt;mã&gt; (trang tính)</span>
   <span class="sl-tools"><button type="button" data-sl="add" hidden>＋ Thêm kịch bản</button><button type="button" data-sl="reload" title="Tải lại">↻</button></span></summary>
   <p class="sl-msg" role="status" aria-live="polite"></p>
   <form class="sl-me" data-sl-me><span>📇 Thông tin điền vào kịch bản của bạn:</span>
    <label>Tên xưng <input name="name" maxlength="60" placeholder="vd: Tường"></label>
    <label>SĐT liên hệ <input name="phone" inputmode="tel" maxlength="15" placeholder="0905xxxxxx"></label>
    <button type="submit">Lưu</button><small data-sl-me-note></small>
    <details class="sl-team" hidden><summary data-sl-team-sum></summary><div data-sl-team></div></details></form>
   <form class="sl-me sl-sheets" data-sl-sheet><span>📗 Trang tính data của bạn:</span><span class="sl-sheet-list" data-sl-sheet-list></span>
    <input name="url" type="url" placeholder="Dán link Google Sheets (đã mở quyền xem bằng link)" required>
    <input name="name" maxlength="60" placeholder="Tên (vd: KH cũ Q1)" class="sl-sheet-name">
    <button type="submit">＋ Thêm</button><a class="sl-tpl" data-sl-tpl href="/downloads/IBB5-Mau-data-khach-hang.xlsx" download>⬇ Mẫu chung</a><small data-sl-sheet-note></small></form>
   <div class="sl-scroll"><table><thead><tr><th>Mã</th><th>Kịch bản</th><th>Nội dung</th><th>Hiệu quả</th><th></th></tr></thead><tbody data-sl-rows></tbody></table></div></details>
   <div class="sl-menu" role="menu" hidden></div>
   <dialog class="sl-dlg"><form method="dialog" data-sl-form>
    <div class="sl-dlg-head"><b data-sl-title>Kịch bản</b><button type="button" data-sl="close" class="sl-close">Đóng</button></div>
    <div class="sl-row"><label class="sl-grow">Tên kịch bản<input name="name" maxlength="120" required></label>
     <label>Đối tượng<select name="audience">${Object.entries(AUDIENCE).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label></div>
    <div class="sl-row sl-chk"><span>Kênh gửi:</span>${Object.entries(CHANNEL).map(([k, l]) => `<label><input type="checkbox" name="ch" value="${k}" checked> ${l}</label>`).join('')}
     <label class="sl-on"><input type="checkbox" name="active" checked> Đang bật</label></div>
    <div class="sl-vars">Chèn ô tự điền: <button type="button" data-sl-var="{ten_sale}">＋ Tên sale</button><button type="button" data-sl-var="{sdt_sale}">＋ SĐT sale</button><small>Khi sale chạy, hệ thống thay bằng tên và SĐT của chính sale đó.</small></div>
    ${[1, 2, 3].map(i => `<label>Nội dung ${i}${i > 1 ? ' (không bắt buộc – bản thay phiên để Zalo ít chặn)' : ''}<textarea name="c${i}" rows="${i === 1 ? 6 : 3}" maxlength="2000"></textarea></label>`).join('')}
    <div class="sl-preview"><b>Xem trước (thông tin của bạn):</b><div data-sl-preview></div></div>
    <div class="sl-imgs"><span>🖼 Ảnh đính kèm <small>(tối đa 2 ảnh, PNG/JPG/WEBP ≤ 5 MB – gửi kèm tin nhắn)</small></span>
     <div class="sl-thumbs" data-sl-thumbs></div>
     <label class="sl-pick"><input type="file" accept="image/png,image/jpeg,image/webp" multiple data-sl-file hidden>＋ Chọn ảnh</label></div>
    <label>Ghi chú cho nhân viên<input name="note" maxlength="500" placeholder="vd: dùng cho quán cà phê"></label>
    <p class="sl-dlg-msg" role="status"></p>
    <div class="sl-dlg-actions"><button type="submit" class="primary">Lưu kịch bản</button></div>
   </form></dialog>`;
  place(section);
  const $ = s => section.querySelector(s), msg = t => { $('.sl-msg').textContent = t || ''; };
  const dlg = $('.sl-dlg'), form = $('[data-sl-form]'), menu = $('.sl-menu');
  let data = null, editing = null, images = [], uploading = 0, lastArea = null;

  async function api(body) {
    const session = await getSession();
    if (!session?.access_token) throw Error('Vui lòng đăng nhập lại.');
    const r = await fetch('/api/lead-warehouse?mode=scripts', { method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403 && !body) { section.hidden = true; throw Error(''); }
    if (!r.ok) throw Error(j.error || 'Chưa tải được Kho kịch bản.');
    return j;
  }
  const thumbs = list => (list || []).filter(i => i.url).map(i => `<a href="${esc(i.url)}" target="_blank" rel="noopener" title="${esc(i.name)}"><img src="${esc(i.url)}" alt="${esc(i.name)}" loading="lazy"></a>`).join('');
  function draw() {
    $('[data-sl="add"]').hidden = !data.isManager;
    const rows = data.scripts || [];
    $('[data-sl-rows]').innerHTML = rows.length ? rows.map(s => {
      const st = (data.stats || {})[s.code] || {};
      return `<tr class="${s.active ? '' : 'off'}"><td><b>${s.code}</b></td>
       <td><b>${esc(s.name)}</b><small>${AUDIENCE[s.audience] || ''} · ${s.channels.map(c => CHANNEL[c]).join(' + ')}${s.active ? '' : ' · ⛔ Đang tắt'}</small>${s.note ? `<small>📝 ${esc(s.note)}</small>` : ''}</td>
       <td><div class="sl-text">${markVars(esc(s.contents[0]))}</div>${s.contents.length > 1 ? `<small>+ ${s.contents.length - 1} bản thay phiên</small>` : ''}${(s.images || []).length ? `<div class="sl-row-imgs">${thumbs(s.images)}</div>` : ''}</td>
       <td>${st.camps ? `<b>${pct(st.replied, st.contacts)}</b> phản hồi<small>${n(st.camps)} chiến dịch · ${n(st.contacts)} khách · ${n(st.replied)} trả lời · ${n(st.agreed)} đồng ý${st.won ? ' · ' + n(st.won) + ' ký HĐ' : ''}</small>` : '<small>Chưa chạy</small>'}</td>
       <td><div class="sl-act"><button type="button" data-sl-copy="${s.code}">Sao chép</button>${data.isManager ? `<button type="button" class="sl-opt" data-sl-menu="${s.code}" aria-haspopup="menu">⋯ Tùy chọn</button>` : ''}</div></td></tr>`;
    }).join('') : `<tr><td colspan="5">${data.isManager ? 'Kho chưa có kịch bản. Bấm "＋ Thêm kịch bản" để soạn kịch bản đầu tiên.' : 'Kho chưa có kịch bản. Trưởng phòng sẽ soạn và bật kịch bản.'}</td></tr>`;
  }
  function drawMe() {
    const f = $('[data-sl-me]'), me = data.me || {};
    f.name.value = me.name || ''; f.phone.value = me.phone || '';
    $('[data-sl-me-note]').textContent = me.phone ? '' : '⚠️ Chưa khai SĐT – kịch bản có {sdt_sale} sẽ không chạy được.';
    const t = data.team, box = $('.sl-team');
    box.hidden = !t;
    if (t) {
      $('[data-sl-team-sum]').textContent = `Nhân sự đã khai SĐT: ${t.filter(x => x.phone).length}/${t.length}`;
      $('[data-sl-team]').innerHTML = t.map(x => `<span class="${x.phone ? 'ok' : 'no'}">${esc(x.acc || x.name)}: ${x.phone ? esc(x.name + ' · ' + x.phone) : 'chưa khai'}</span>`).join('');
    }
  }
  function drawSheets() {
    const list = data.sheets || [];
    $('[data-sl-sheet-list]').innerHTML = list.length ? list.map(x => `<span class="sl-chip"><b>tt${x.no}</b> <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>
      <button type="button" data-sl-sheet-check="${x.id}" title="Đọc thử trang tính">Kiểm tra</button><button type="button" data-sl-sheet-del="${x.id}" title="Xóa khỏi danh sách">✕</button></span>`).join('') : '<small>Chưa có</small>';
    $('[data-sl-sheet]').url.disabled = list.length >= (data.maxSheets || 5);
    $('[data-sl-sheet-note]').textContent = list.length ? 'Chạy trên Telegram: /gui tt khtn <mã> · lọc thêm: khcu, nhom <tên>, tu 01/12 den 15/12, thang 12' : 'Nhập data theo Mẫu chung; mở Chia sẻ → Bất kỳ ai có đường liên kết → Người xem.';
  }
  $('[data-sl-sheet]').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    try { data.sheets = (await api({ op: 'sheet-add', url: f.url.value, name: f.name.value })).sheets; f.reset(); drawSheets(); msg('Đã thêm trang tính. Bấm "Kiểm tra" để đọc thử.'); }
    catch (err) { msg(err.message); } finally { btn.disabled = false; }
  });
  $('[data-sl-sheet-list]').addEventListener('click', async e => {
    const chk = e.target.closest('[data-sl-sheet-check]'), del = e.target.closest('[data-sl-sheet-del]');
    if (!chk && !del) return;
    if (del) {
      if (!confirm('Xóa trang tính này khỏi danh sách? (không ảnh hưởng file trên Google)')) return;
      try { data.sheets = (await api({ op: 'sheet-del', id: Number(del.dataset.slSheetDel) })).sheets; drawSheets(); msg('Đã xóa.'); } catch (err) { msg(err.message); }
      return;
    }
    chk.disabled = true; msg('Đang đọc trang tính…');
    try {
      const c = (await api({ op: 'sheet-check', id: Number(chk.dataset.slSheetCheck) })).check;
      const vn = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
      const miss = [['segment', 'Đối tượng'], ['group', 'Nhóm khách'], ['date', 'Ngày nhập']].filter(([k]) => !c.cols[k]).map(([, l]) => l);
      msg([`Đọc được ${n(c.count)} số di động (cột "${c.phoneCol}")`, c.noPhone && `${n(c.noPhone)} dòng không có số di động`, c.dup && `${n(c.dup)} số trùng`, c.skipped && `${n(c.skipped)} dòng Không gửi`,
        c.segments.length && 'Đối tượng: ' + c.segments.map(x => `${x.label} ${n(x.n)}`).join(', '),
        c.groups.length && 'Nhóm: ' + c.groups.slice(0, 5).map(x => `${x.label} ${n(x.n)}`).join(', '),
        c.from && `Ngày nhập ${vn(c.from)} → ${vn(c.to)}`,
        miss.length && `⚠️ Chưa theo mẫu chung (thiếu cột ${miss.join(', ')}) – gửi được nhưng không lọc được`].filter(Boolean).join(' · '));
    } catch (err) { msg(err.message); } finally { chk.disabled = false; }
  });
  async function load() {
    msg('Đang tải…');
    try { data = await api(); section.hidden = false; draw(); drawMe(); drawSheets(); msg(''); } catch (e) { msg(e.message); }
  }
  $('[data-sl-me]').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector('button'); btn.disabled = true;
    try { data.me = (await api({ op: 'me', name: f.name.value, phone: f.phone.value })).me; drawMe(); if (data.isManager) load(); msg('Đã lưu thông tin liên hệ của bạn.'); }
    catch (err) { msg(err.message); } finally { btn.disabled = false; }
  });
  function preview() {
    const raw = [1, 2, 3].map(i => form['c' + i].value).filter(v => v.trim());
    $('[data-sl-preview]').textContent = raw.length ? fillText(raw[0], data?.me) : '—';
  }
  form.addEventListener('input', preview);
  form.addEventListener('focusin', e => { if (e.target.tagName === 'TEXTAREA') lastArea = e.target; });

  // ---------- Ảnh đính kèm trong hộp soạn ----------
  function drawImages() {
    $('[data-sl-thumbs]').innerHTML = images.map((im, i) => `<figure>${im.url ? `<img src="${esc(im.url)}" alt="">` : '<span class="sl-wait">Đang tải…</span>'}<figcaption>${esc(im.name)}</figcaption><button type="button" data-sl-unimg="${i}" title="Bỏ ảnh">✕</button></figure>`).join('');
    $('.sl-pick').hidden = images.length >= 2;
  }
  async function addFiles(files) {
    const box = $('.sl-dlg-msg'); box.textContent = '';
    for (const file of files) {
      if (images.length >= 2) { box.textContent = 'Mỗi kịch bản tối đa 2 ảnh (giới hạn của Chốt Care).'; break; }
      if (!IMAGE_TYPES.includes(file.type)) { box.textContent = 'Chỉ nhận ảnh PNG, JPG hoặc WEBP.'; continue; }
      if (file.size > 5 * 1024 * 1024) { box.textContent = `Ảnh "${file.name}" lớn hơn 5 MB.`; continue; }
      const im = { name: file.name.slice(0, 120), url: '', path: '' };
      images.push(im); drawImages(); uploading++;
      try {
        const up = await api({ op: 'image-upload', mime: file.type, size: file.size });
        const { supabase } = await import('./supabaseClient.js');
        const r = await supabase.storage.from(up.bucket).uploadToSignedUrl(up.path, up.token, file, { contentType: file.type, upsert: false });
        if (r.error) throw r.error;
        im.path = up.path; im.url = URL.createObjectURL(file);
      } catch (e) { images = images.filter(x => x !== im); box.textContent = 'Chưa tải được ảnh: ' + (e.message || e); }
      finally { uploading--; drawImages(); }
    }
  }
  $('[data-sl-file]').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });

  function open(s, copy = false) {
    editing = s && !copy ? s : null;
    $('[data-sl-title]').textContent = editing ? `Sửa kịch bản ${s.code}` : copy ? `Nhân bản từ kịch bản ${s.code}` : 'Thêm kịch bản mới';
    form.reset();
    form.name.value = s ? (copy ? s.name + ' (bản sao)' : s.name) : '';
    form.audience.value = s?.audience || 'customer';
    for (const c of form.querySelectorAll('[name=ch]')) c.checked = s ? s.channels.includes(c.value) : true;
    form.active.checked = s ? s.active : true;
    [1, 2, 3].forEach(i => { form['c' + i].value = s?.contents[i - 1] || ''; });
    form.note.value = s?.note || '';
    images = editing ? (s.images || []).map(i => ({ ...i })) : [];   // bản sao: chọn lại ảnh (mỗi kịch bản giữ ảnh riêng)
    drawImages(); lastArea = form.c1; preview();
    $('.sl-dlg-msg').textContent = copy && (s.images || []).length ? 'Bản sao không chép ảnh – chọn lại ảnh nếu cần.' : '';
    dlg.showModal();
  }
  async function save(script) {
    const r = await api({ script });
    const i = data.scripts.findIndex(s => s.code === r.script.code);
    if (i >= 0) data.scripts[i] = r.script; else data.scripts.push(r.script);
    draw();
    return r.script;
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (uploading) { $('.sl-dlg-msg').textContent = 'Ảnh đang tải lên, chờ vài giây rồi bấm Lưu.'; return; }
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const s = await save({ code: editing?.code, name: form.name.value, audience: form.audience.value,
        channels: [...form.querySelectorAll('[name=ch]:checked')].map(c => c.value), active: form.active.checked,
        contents: [1, 2, 3].map(i => form['c' + i].value), note: form.note.value, images: images.map(({ path, name }) => ({ path, name })) });
      dlg.close(); msg(`Đã lưu kịch bản ${s.code} · ${s.name}.`);
    } catch (err) { $('.sl-dlg-msg').textContent = err.message; } finally { btn.disabled = false; }
  });

  // ---------- Nút "⋯ Tùy chọn" ----------
  function showMenu(btn, s) {
    menu.innerHTML = `<button type="button" role="menuitem" data-sl-do="edit">✏️ Sửa kịch bản</button><button type="button" role="menuitem" data-sl-do="copy">📄 Nhân bản</button>
      <button type="button" role="menuitem" data-sl-do="toggle">${s.active ? '⏸ Tắt (ẩn với nhân viên)' : '▶️ Bật lại'}</button><button type="button" role="menuitem" data-sl-do="delete" class="danger">🗑 Xóa</button>`;
    menu.dataset.code = s.code; menu.hidden = false;
    const r = btn.getBoundingClientRect(), w = 210;
    menu.style.top = Math.min(r.bottom + 4, innerHeight - 170) + 'px';
    menu.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  }
  const hideMenu = () => { menu.hidden = true; };
  document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.sl-menu,[data-sl-menu]')) hideMenu(); });
  window.addEventListener('scroll', hideMenu, true);

  section.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.closest('summary')) e.preventDefault();
    const find = v => data.scripts.find(s => s.code === Number(v));
    if (b.dataset.sl === 'reload') return load();
    if (b.dataset.sl === 'add') return open(null);
    if (b.dataset.sl === 'close') return dlg.close();
    if (b.dataset.slVar) {
      const t = lastArea || form.c1, v = b.dataset.slVar, a = t.selectionStart ?? t.value.length, z = t.selectionEnd ?? a;
      t.value = t.value.slice(0, a) + v + t.value.slice(z); t.focus(); t.setSelectionRange(a + v.length, a + v.length); preview();
      return;
    }
    if (b.dataset.slUnimg) { images.splice(Number(b.dataset.slUnimg), 1); return drawImages(); }
    if (b.dataset.slMenu) { const s = find(b.dataset.slMenu); return menu.hidden || menu.dataset.code !== String(s.code) ? showMenu(b, s) : hideMenu(); }
    if (b.dataset.slDo) {
      const s = find(menu.dataset.code); hideMenu();
      if (b.dataset.slDo === 'edit') return open(s);
      if (b.dataset.slDo === 'copy') return open(s, true);
      if (b.dataset.slDo === 'toggle') {
        try { await save({ ...s, active: !s.active }); msg(`Đã ${s.active ? 'tắt' : 'bật'} kịch bản ${s.code}.`); } catch (err) { msg(err.message); }
        return;
      }
      if (b.dataset.slDo === 'delete') {
        if (!confirm(`Xóa hẳn kịch bản ${s.code} · ${s.name}? Không khôi phục được.\n(Kịch bản đã dùng cho chiến dịch thì chỉ Tắt được.)`)) return;
        try { await api({ op: 'delete', code: s.code }); data.scripts = data.scripts.filter(x => x.code !== s.code); draw(); msg(`Đã xóa kịch bản ${s.code}.`); } catch (err) { msg(err.message); }
      }
      return;
    }
    if (b.dataset.slCopy) {
      const s = find(b.dataset.slCopy);
      const text = s.contents.map(c => fillText(c, data.me)).join('\n\n---\n\n');
      try { await navigator.clipboard.writeText(text); msg(`Đã sao chép kịch bản ${s.code} (đã điền thông tin của bạn).` + (/\{(ten_sale|sdt_sale)\}/.test(text) ? ' ⚠️ Còn ô chưa điền – hãy khai SĐT liên hệ.' : '')); } catch { msg('Trình duyệt không cho sao chép. Bôi đen nội dung để chép.'); }
    }
  });
  load();
  return { reload: load };
}
