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

export function installScriptLibrary(root, place) {
  const section = document.createElement('section');
  section.className = 'sl-panel';
  section.innerHTML = `<details open><summary><b>📚 Kho kịch bản IBB5</b><span class="sl-sub">Dùng chung cả phòng · Chốt Care &amp; Top Zalo · gọi trên Telegram: /kichban, /gui 1 khtn &lt;mã&gt;</span>
   <span class="sl-tools"><button type="button" data-sl="add" hidden>＋ Thêm kịch bản</button><button type="button" data-sl="reload" title="Tải lại">↻</button></span></summary>
   <p class="sl-msg" role="status" aria-live="polite"></p>
   <div class="sl-scroll"><table><thead><tr><th>Mã</th><th>Kịch bản</th><th>Nội dung</th><th>Hiệu quả</th><th></th></tr></thead><tbody data-sl-rows></tbody></table></div></details>
   <div class="sl-menu" role="menu" hidden></div>
   <dialog class="sl-dlg"><form method="dialog" data-sl-form>
    <div class="sl-dlg-head"><b data-sl-title>Kịch bản</b><button type="button" data-sl="close" class="sl-close">Đóng</button></div>
    <div class="sl-row"><label class="sl-grow">Tên kịch bản<input name="name" maxlength="120" required></label>
     <label>Đối tượng<select name="audience">${Object.entries(AUDIENCE).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label></div>
    <div class="sl-row sl-chk"><span>Kênh gửi:</span>${Object.entries(CHANNEL).map(([k, l]) => `<label><input type="checkbox" name="ch" value="${k}" checked> ${l}</label>`).join('')}
     <label class="sl-on"><input type="checkbox" name="active" checked> Đang bật</label></div>
    ${[1, 2, 3].map(i => `<label>Nội dung ${i}${i > 1 ? ' (không bắt buộc – bản thay phiên để Zalo ít chặn)' : ''}<textarea name="c${i}" rows="${i === 1 ? 6 : 3}" maxlength="2000"></textarea></label>`).join('')}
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
  let data = null, editing = null, images = [], uploading = 0;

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
       <td><div class="sl-text">${esc(s.contents[0])}</div>${s.contents.length > 1 ? `<small>+ ${s.contents.length - 1} bản thay phiên</small>` : ''}${(s.images || []).length ? `<div class="sl-row-imgs">${thumbs(s.images)}</div>` : ''}</td>
       <td>${st.camps ? `<b>${pct(st.replied, st.contacts)}</b> phản hồi<small>${n(st.camps)} chiến dịch · ${n(st.contacts)} khách · ${n(st.replied)} trả lời · ${n(st.agreed)} đồng ý${st.won ? ' · ' + n(st.won) + ' ký HĐ' : ''}</small>` : '<small>Chưa chạy</small>'}</td>
       <td><div class="sl-act"><button type="button" data-sl-copy="${s.code}">Sao chép</button>${data.isManager ? `<button type="button" class="sl-opt" data-sl-menu="${s.code}" aria-haspopup="menu">⋯ Tùy chọn</button>` : ''}</div></td></tr>`;
    }).join('') : `<tr><td colspan="5">${data.isManager ? 'Kho chưa có kịch bản. Bấm "＋ Thêm kịch bản" để soạn kịch bản đầu tiên.' : 'Kho chưa có kịch bản. Trưởng phòng sẽ soạn và bật kịch bản.'}</td></tr>`;
  }
  async function load() {
    msg('Đang tải…');
    try { data = await api(); section.hidden = false; draw(); msg(''); } catch (e) { msg(e.message); }
  }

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
    drawImages();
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
      try { await navigator.clipboard.writeText(s.contents.join('\n\n---\n\n')); msg(`Đã sao chép nội dung kịch bản ${s.code}.`); } catch { msg('Trình duyệt không cho sao chép. Bôi đen nội dung để chép.'); }
    }
  });
  load();
  return { reload: load };
}
