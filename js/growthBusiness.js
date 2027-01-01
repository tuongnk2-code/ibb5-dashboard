// DOANH NGHIỆP MỚI – Trưởng phòng: lọc, giao việc, theo dõi. Nhân sự: chỉ KH được giao, cập nhật tình trạng sau khi gọi.
import './growthBusiness.css';
import { BIZ_STATUS, CARE_CHOICES, MATCH_LABEL, localPhone, careRank, toKey, isMobile } from './growthModel.js';
import { PROVINCES, PROVINCE_BY, SLOTS_DAILY, provincesOfSlot, provinceName } from './growthProvinces.js';

const PAGE = 100;
const vnDay = t => { const x = typeof t === 'string' ? Date.parse(t) : t; return Number.isFinite(x) ? new Date(x + 7 * 3600e3).toISOString().slice(0, 10) : ''; };
const vnTime = iso => { const x = new Date(Date.parse(iso) + 7 * 3600e3).toISOString(); return x.slice(11, 16) + ' ' + x.slice(8, 10) + '/' + x.slice(5, 7); };
const dm = x => x.slice(8, 10) + '/' + x.slice(5, 7);
const lower = s => String(s || '').toLowerCase();
const phoneOf = i => i.info?.maps?.phone ? localPhone(i.info.maps.phone) : '';
const TABS = [
  ['', 'Tất cả', () => true],
  ['ready', 'Có SĐT, chưa giao', i => !i.owner_id && !!phoneOf(i), true],
  ['assigned', 'Chưa gọi', i => !!i.owner_id && ['new', 'assigned'].includes(i.status)],
  ['noanswer', 'Không nghe máy', i => i.status === 'noanswer'],
  ['callback', 'Hẹn gọi lại', i => i.status === 'callback'],
  ['contacted', 'Đang tư vấn', i => i.status === 'contacted'],
  ['won', 'Ra HĐ', i => i.status === 'won'],
  ['lost', 'Không nhu cầu / Sai số', i => i.status === 'skip' || i.status === 'wrong'],
];

// Lọc theo việc giao / cập nhật (TP). "Đã cập nhật" = đã có kết quả liên hệ; "Chưa cập nhật" chỉ tính khách đã giao.
const updated = i => !['new', 'assigned'].includes(i.status);
const PROGRESS = [
  ['', 'Giao & cập nhật: tất cả', () => true],
  ['given', 'Đã giao', i => !!i.owner_id],
  ['free', 'Chưa giao', i => !i.owner_id],
  ['waiting', 'Đã giao, chưa cập nhật', i => !!i.owner_id && !updated(i)],
  ['updated', 'Đã cập nhật tình trạng', updated],
  ['due', 'Đến hẹn gọi lại', i => i.status === 'callback' && Date.parse(i.care_next) <= Date.now()],
];

// Lọc cột "Liên hệ" (dùng chung với ô SĐT / Maps trong "Lọc thêm")
const CONTACT = [
  ['', 'Tất cả', () => true],
  ['todo', 'Đang chờ tra Maps', i => !i.info?.maps],
  ...['high', 'addr', 'medium', 'low'].map(k => [k, MATCH_LABEL[k], i => !!i.info?.maps?.found && i.info.maps.level === k]),
];
// Chỉ giữ DN có SĐT di động hoặc khách đã giao / đã cập nhật; không SĐT và số bàn thì bỏ khỏi danh sách, thống kê
const keep = i => !!i.owner_id || updated(i) || isMobile(i.info?.maps?.phone);

export function createBusiness({ section, body, api, msg, esc, n, short, peopleSelect, isOpen, canLookup }) {
  let data = null, rows = [], limit = PAGE, lookupTimer = 0, searchTimer = 0, dialog = null;
  const picked = new Set(), $ = s => body.querySelector(s), today = () => vnDay(Date.now()), ago = x => vnDay(Date.now() - x * 864e5);
  let prov = []; try { prov = JSON.parse(localStorage.getItem('gr-prov') || '["Da-Nang"]').filter(s => PROVINCE_BY[s]); } catch { prov = ['Da-Nang']; }
  const f = { q: '', tab: '', who: '', prog: '', from: ago(6), to: today(), range: '7', ph: '', sort: 'phone', place: '', prov, name: '', addr: '', st: '' };   // name, addr, st: ô lọc dưới tiêu đề cột
  const RANGES = [['0', 'Hôm nay', () => [today(), today()]], ['1', 'Hôm qua', () => [ago(1), ago(1)]], ['7', '7 ngày qua', () => [ago(6), today()]], ['m', 'Tháng này', () => [today().slice(0, 8) + '01', today()]], ['30', '30 ngày qua', () => [ago(29), today()]], ['x', 'Tùy chọn…', null]];

  const dayOf = i => i.info?.founded || vnDay(i.created_at);      // chi nhánh không có ngày: lấy ngày hệ thống ghi nhận
  const accOf = id => short(data.people.find(p => p.id === id)?.acc);
  const mapsUrl = i => i.info?.maps?.url || 'https://www.google.com/maps/search/' + encodeURIComponent(i.title + ' ' + (i.place || provinceName(i.province)));
  const statusOf = i => i.owner_id && i.status === 'new' ? 'assigned' : i.status;
  const due = i => i.status === 'callback' && Date.parse(i.care_next) <= Date.now();

  async function load() {
    const from = f.from, key = f.prov.join(','), todo = f.ph === 'todo';
    const d = await api('business&province=' + encodeURIComponent(key) + '&from=' + from + (todo ? '&todo=1' : ''));
    if (!d.isManager && !data) Object.assign(f, { range: 'all', sort: 'care' });      // nhân sự, CTV: mở ra thấy đủ mọi khách được giao
    data = Object.assign(d, { _from: from, _prov: key, _todo: todo });
  }
  async function reload() { msg('Đang tải…'); await load(); msg(''); draw(); }

  function scheduleLine() {
    if (data.off.includes('business')) return '<span class="bz-sched off">⏸ Lịch quét tự động đang tắt (bật lại ở VP 3D)</span>';
    const hr = new Date(Date.now() + 7 * 3600e3).getUTCHours();
    return SLOTS_DAILY.map(s => {
      const x = data.daily?.date === today() ? data.daily.slots?.[s.key] : null, all = provincesOfSlot(s.key).length;
      const txt = !x ? (hr < s.hour ? 'chưa tới giờ' : 'đang chờ lượt chạy') : x.looked ? `xong · ${n(x.phones)} SĐT`
        : x.queue?.length ? `đang quét ${all - x.queue.length}/${all} tỉnh` : !x.detail && x.crawled ? 'đang đọc ngành chính'
        : x.lookup?.wait === 'device' ? '⚠ đợi máy TP mở GM Scanner' : x.lookup?.wait === 'captcha' ? '⚠ Google hỏi captcha, nghỉ 1 giờ' : 'đang tra Google Maps';
      return `<span class="bz-sched${x?.looked ? ' ok' : ''}">${esc(s.label)}: <b>${txt}</b>${x?.looked ? '' : ` <button type="button" data-bz-run="${s.key}" title="Chạy ngay ca này, không đợi lịch">Chạy ngay</button>`}</span>`;
    }).join('') + backlogLine();
  }
  function backlogLine() {      // DN cũ chưa tra Maps: máy tự tra bù khi các ca trong ngày đã xong
    const b = data.daily?.date === today() ? data.daily.backlog : null; if (!b?.left) return '';
    const why = { device: 'đợi máy TP mở GM Scanner', captcha: 'Google hỏi xác minh hoặc máy bận, nghỉ 1 giờ', busy: 'máy đang chạy' }[b.wait] || 'đang tra';
    return `<span class="bz-sched" title="Máy bật là tự tra bù, từ ngày gần nhất lùi dần đến ngày xa nhất, kể cả trước 08:00; từ 08:00 thì tra sau khi các ca trong ngày đã xong">Tra bù Maps: <b>còn ${n(b.left)} DN · ${why}</b></span>`;
  }
  function provincePicker() {
    const c = new Map((data.counts || []).map(r => [r.province, r])), sel = new Set(f.prov);
    const label = !sel.size ? 'Toàn quốc' : sel.size === 1 ? provinceName(f.prov[0]) : sel.size + ' tỉnh/thành';
    const box = (title, region) => `<fieldset><legend>${title} <button type="button" data-bz-pall="${region}">chọn cả vùng</button></legend>${PROVINCES.filter(p => p.region === region).map(p => { const r = c.get(p.slug);
      return `<label><input type="checkbox" data-bz-prov="${p.slug}"${sel.has(p.slug) ? ' checked' : ''}>${esc(p.name)}${Number(r?.phones) ? ` <small>📞 ${n(r.phones)}</small>` : ''}</label>`; }).join('')}</fieldset>`;
    return `<details class="bz-pop"><summary>📍 ${esc(label)} ▾</summary><div class="bz-pop-box wide">${box('Miền Trung – Tây Nguyên (ca 8h)', 'mt')}${box('Các tỉnh còn lại (ca 14h)', 'other')}
      <div class="bz-pop-foot"><small>📞 Số DN có SĐT di động, 30 ngày qua</small><button type="button" data-bz-pnone>Bỏ chọn (toàn quốc)</button><button type="button" class="pri" data-bz-papply>Xem</button></div></div></details>`;
  }
  const options = (list, val) => list.map(([k, l]) => `<option value="${k}"${k === val ? ' selected' : ''}>${l}</option>`).join('');

  // Chọn nhân sự, có thêm "Chưa giao" – hàng công cụ và tiêu đề cột dùng chung một lựa chọn
  const whoSelect = label => peopleSelect(data.people, f.who, `data-bz-who aria-label="Nhân sự"${f.who ? ' class="on"' : ''}`, label).replace('</option>', `</option><option value="none"${f.who === 'none' ? ' selected' : ''}>Chưa giao</option>`);
  const headFiltered = () => !!(f.name || f.addr || f.st || f.who || f.ph);
  const customDays = () => f.range === 'x' ? `<input type="date" data-bz-from aria-label="Từ ngày" value="${f.from}" max="${today()}">–<input type="date" data-bz-to aria-label="Đến ngày" value="${f.to}" max="${today()}">` : '';
  function headFilters(boss) {
    const text = (key, label) => `<input type="search" data-bz-h="${key}" aria-label="Lọc ${label}" placeholder="Lọc ${label}…" value="${esc(f[key])}"${f[key] ? ' class="on"' : ''}>`;
    const statuses = Object.entries(BIZ_STATUS).filter(([k]) => boss || k !== 'new');
    return `<tr class="bz-hf">${boss ? '<th></th>' : ''}<th>${text('name', 'tên, MST, ngành')}</th>
      <th><select data-bz-ph aria-label="Lọc liên hệ"${f.ph ? ' class="on"' : ''}>${options(CONTACT, f.ph)}</select></th><th>${text('addr', 'phường, tỉnh')}</th>
      ${boss ? `<th>${whoSelect('Tất cả')}</th>` : ''}<th><select data-bz-st aria-label="Lọc tình trạng"${f.st ? ' class="on"' : ''}>${options([['', 'Tất cả'], ...statuses], f.st)}</select></th>
      <th class="bz-c">${headFiltered() ? '<button type="button" data-bz-hclear title="Xóa các ô lọc ở tiêu đề">Xóa lọc</button>' : ''}</th></tr>`;
  }

  function chart() {
    const days = [];
    for (let t = Date.parse(f.to + 'T00:00:00Z'); t >= Date.parse(f.from + 'T00:00:00Z') && days.length < 62; t -= 864e5) days.unshift(new Date(t).toISOString().slice(0, 10));
    const per = new Map(days.map(x => [x, 0]));
    for (const i of data.items) if (keep(i) && per.has(dayOf(i))) per.set(dayOf(i), per.get(dayOf(i)) + 1);
    const max = Math.max(1, ...per.values()), total = [...per.values()].reduce((a, b) => a + b, 0);
    return { total, avg: total / Math.max(1, days.length), html: `<div class="bz-days">${days.map(x => `<button type="button" data-bz-day="${x}" title="${dm(x)}: ${per.get(x)} DN có SĐT – bấm để xem riêng ngày này"><b>${per.get(x)}</b><i style="height:${Math.round(per.get(x) / max * 44)}px"></i><small>${dm(x)}</small></button>`).join('')}</div>` };
  }

  // Danh sách trước khi áp thẻ tình trạng (để số trên thẻ khớp đúng danh sách khi bấm)
  function baseRows() {
    const boss = data.isManager, name = toKey(f.name), where = toKey(f.addr), contactOk = CONTACT.find(c => c[0] === f.ph)[2];
    return data.items.filter(i => (boss || ((!f.place || i.province === f.place) && (f.range === 'all' || (dayOf(i) >= f.from && dayOf(i) <= f.to)))) && (!boss || ((f.ph === 'todo' || keep(i)) && dayOf(i) >= f.from && dayOf(i) <= f.to && (!f.who || (f.who === 'none' ? !i.owner_id : i.owner_id === f.who))))
      && contactOk(i) && (!f.st || statusOf(i) === f.st)
      && (!name || toKey([i.title, i.ext_id, i.info?.industry?.name].join(' ')).includes(name)) && (!where || toKey([i.ward, i.place, provinceName(i.province)].join(' ')).includes(where))
      && (!f.q || lower([i.title, i.ext_id, i.place, i.info?.industry?.name, i.info?.maps?.name, i.note, phoneOf(i).replace(/\s/g, ''), phoneOf(i)].join(' ')).includes(lower(f.q.trim()))));
  }
  function sortRows(list) {
    const rank = i => phoneOf(i) ? 0 : i.info?.maps?.found ? 1 : !i.info?.maps ? 2 : 3;
    const care = f.sort === 'care' || f.tab === 'callback';
    return list.sort((a, b) => care ? careRank(a) - careRank(b) || (a.status === 'callback' && b.status === 'callback' ? Date.parse(a.care_next) - Date.parse(b.care_next) : 0) || rank(a) - rank(b) || dayOf(b).localeCompare(dayOf(a))
      : (f.sort === 'phone' ? rank(a) - rank(b) : 0) || dayOf(b).localeCompare(dayOf(a)) || (b.score - a.score));
  }

  const contact = i => { const m = i.info?.maps, p = phoneOf(i), link = `<a href="${esc(mapsUrl(i))}" target="_blank" rel="noopener noreferrer">Maps ↗</a>`;
    return (p ? `<a class="bz-phone" href="tel:${esc(p.replace(/[^\d+]/g, ''))}">${esc(p)}</a>` : `<span class="bz-nophone">${m ? (m.found ? 'Maps không có SĐT' : 'Không thấy trên Maps') : 'Chưa tra Maps'}</span>`)
      + `<small>${m?.found ? `<span class="bz-match ${esc(m.level)}" title="Trên Maps: ${esc([m.name, m.category, m.address].filter(Boolean).join(' · '))}">${MATCH_LABEL[m.level] || ''}</span> ` : ''}${link}</small>`
      + (m?.found && m.level === 'addr' ? `<small class="bz-warn">Maps ghi: ${esc(m.name)}</small>` : ''); };
  const addr = i => { const ward = String(i.ward || ''), rest = String(i.place || '').split(',').map(x => x.trim()).filter(x => x && x !== ward).join(', '); return `${ward ? `<b>${esc(ward)}</b>` : ''}<small class="bz-clamp" title="${esc(i.place || '')}">${esc(rest)}</small>`; };
  const state = i => { const st = statusOf(i);
    const chip = `<span class="bz-st ${st}">${BIZ_STATUS[st] || st}</span>`;
    const info = (i.status === 'callback' && i.care_next ? `<small class="${due(i) ? 'bz-due' : ''}">${due(i) ? 'Đến hẹn: ' : 'Hẹn: '}${vnTime(i.care_next)}</small>` : '') + (i.note ? `<small class="bz-clamp" title="${esc(i.note)}">${esc(i.note)}</small>` : '')
      + (i.care_at && data.isManager ? `<small>Cập nhật ${vnTime(i.care_at)}</small>` : '');
    return chip + info; };
  const openButton = i => `<button type="button" class="${data.isManager ? '' : 'pri'}" data-bz-open="${i.id}">${data.isManager ? 'Chi tiết' : 'Cập nhật'}</button>`;

  function row(i) {
    const boss = data.isManager;
    return `<tr>${boss ? `<td class="bz-c"><input type="checkbox" data-bz-pick="${i.id}" aria-label="Chọn ${esc(i.title)}"${picked.has(i.id) ? ' checked' : ''}></td>` : ''}
      <td data-l="Doanh nghiệp"><b class="bz-name">${esc(i.title)}</b><small>${i.info?.founded ? 'Lập ' : 'Ghi nhận '}${dm(dayOf(i))} · MST ${esc(i.ext_id)}${i.info?.branch ? ' · chi nhánh' : ''}</small><small class="bz-clamp">${esc(i.info?.industry?.name || '')}</small></td>
      <td data-l="Liên hệ">${contact(i)}</td><td data-l="Địa chỉ">${addr(i)}</td>
      ${boss ? `<td data-l="Giao cho">${peopleSelect(data.people, i.owner_id, `data-bz-owner="${i.id}" aria-label="Giao cho"`)}</td>` : ''}
      <td data-l="Tình trạng">${state(i)}</td><td class="bz-c">${openButton(i)}</td></tr>`;
  }

  function draw() {
    if (!data || !isOpen()) return;
    const boss = data.isManager, all = baseRows(), steps = PROGRESS.filter(p => boss || !['given', 'free'].includes(p[0])), base = all.filter(PROGRESS.find(p => p[0] === f.prog)[2]), tabs = TABS.filter(t => boss || !t[3]);
    if (!tabs.some(t => t[0] === f.tab)) f.tab = '';
    rows = sortRows(base.filter(tabs.find(t => t[0] === f.tab)[2]));
    for (const id of [...picked]) if (!rows.some(r => r.id === id)) picked.delete(id);
    const ready = rows.filter(i => phoneOf(i) && !i.owner_id).length, c = boss ? chart() : null, openMore = $('.bz-more')?.open, dueN = base.filter(due).length;
    const queued = boss && f.ph === 'todo' ? data.items.filter(i => !i.info?.maps && !i.info?.branch).length : 0;
    const todo = rows.filter(i => !i.info?.maps && !i.info?.branch).length;
    body.innerHTML = `${boss ? `<div class="bz-bar bz-scheds">${scheduleLine()}</div>
      <div class="bz-bar">${provincePicker()}
        <select data-bz-range aria-label="Ngày thành lập" title="Ngày thành lập">${options(RANGES, f.range)}</select>${customDays()}
        <input type="search" data-bz-q placeholder="Tìm tên, MST, SĐT, phường, ngành…" value="${esc(f.q)}">
        ${whoSelect('Mọi nhân sự')}
        <select data-bz-prog class="${f.prog ? 'on' : ''}" aria-label="Lọc đã giao, chưa giao, đã cập nhật" title="Lọc theo việc giao và cập nhật tình trạng">${options(steps.map(([k, l, fn]) => [k, k ? `${l} (${n(all.filter(fn).length)})` : l]), f.prog)}</select>
        <details class="bz-pop bz-more"${openMore ? ' open' : ''}><summary>Lọc thêm${f.ph || f.sort !== 'phone' ? ' •' : ''} ▾</summary><div class="bz-pop-box">
          <label>Liên hệ / Maps<select data-bz-ph>${options(CONTACT, f.ph)}</select></label>
          <label>Sắp xếp<select data-bz-sort>${options([['phone', 'Có SĐT lên trước'], ['day', 'Ngày mới nhất trước']], f.sort)}</select></label></div></details>
        <span class="bz-right"><button type="button" data-bz-lookup title="Máy tự tra lần lượt. Muốn tra tay: cột Liên hệ chọn Đang chờ tra Maps rồi bấm nút này"${todo ? '' : ' disabled'}>Tra Maps (${n(Math.min(40, todo))})</button><button type="button" data-bz-csv>⬇ Xuất Excel</button></span></div>`
      : `<div class="bz-bar"><select data-bz-place class="${f.place ? 'on' : ''}" aria-label="Tỉnh/thành">${options([['', '📍 Mọi tỉnh/thành'], ...[...data.items.reduce((m, i) => m.set(i.province, (m.get(i.province) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([k, c]) => [k, `${provinceName(k)} (${n(c)})`])], f.place)}</select>
        <select data-bz-range class="${f.range !== 'all' ? 'on' : ''}" aria-label="Ngày thành lập" title="Ngày thành lập">${options([['all', 'Mọi ngày'], ...RANGES], f.range)}</select>${customDays()}
        <input type="search" data-bz-q placeholder="Tìm tên, SĐT, địa chỉ, ghi chú…" value="${esc(f.q)}">
        <select data-bz-prog class="${f.prog ? 'on' : ''}" aria-label="Lọc chưa cập nhật, đã cập nhật">${options(steps.map(([k, l, fn]) => [k, k ? `${l.replace('Đã giao, chưa', 'Chưa')} (${n(all.filter(fn).length)})` : 'Cập nhật: tất cả']), f.prog)}</select>
        <select data-bz-ph class="${f.ph ? 'on' : ''}" aria-label="Lọc liên hệ">${options(CONTACT.map(([k, l]) => [k, k ? l : 'Liên hệ: tất cả']), f.ph)}</select>
        <select data-bz-sort aria-label="Sắp xếp" title="Sắp xếp">${options([['care', 'Cần gọi trước'], ['day', 'Ngày mới nhất trước'], ['phone', 'Có SĐT lên trước']], f.sort)}</select>
        ${f.place || f.range !== 'all' || f.q || f.prog || headFiltered() ? '<button type="button" data-bz-reset>Đặt lại</button>' : ''}${dueN ? `<b class="bz-due">${n(dueN)} khách đến hẹn gọi lại</b>` : ''}${data.items.some(i => !i.info?.maps && !i.info?.branch) && canLookup ? `<button type="button" data-bz-lookup>Tra Maps</button>` : ''}</div>`}
      ${queued && data.waiting > queued ? `<div class="bz-bar"><small class="bz-warn" data-bz-part>Đang chờ tra Maps: ${n(data.waiting)} DN, hiện ${n(queued)} DN mới nhất. Tra xong, DN nào có SĐT di động mới vào danh sách.</small></div>` : ''}
      <div class="bz-tabs" role="group" aria-label="Lọc theo tình trạng">${tabs.map(([k, l, fn]) => `<button type="button" data-bz-tab="${k}" aria-pressed="${k === f.tab}">${l} <b>${n(base.filter(fn).length)}</b></button>`).join('')}</div>
      ${boss ? `<div class="bz-bar bz-assign">${picked.size ? `<b>Đã chọn ${n(picked.size)} → giao cho</b>${peopleSelect(data.people, '', 'data-bz-bulkowner aria-label="Nhân sự nhận việc"', '— Chọn nhân sự —')}<button type="button" class="pri" data-bz-bulk>Giao</button><button type="button" data-bz-clear>Bỏ chọn</button>`
        : `<button type="button" data-bz-pickready${ready ? '' : ' disabled'}>☑ Chọn ${n(ready)} DN có SĐT chưa giao</button><small>hoặc tích từng dòng để giao nhiều khách một lần</small>`}
        <details class="bz-pop bz-right"><summary>📊 ${n(c.total)} DN có SĐT · TB ${c.avg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}/ngày ▾</summary><div class="bz-pop-box end">${c.html}</div></details></div>` : ''}
      <div class="bz-table"><table class="${boss ? 'boss' : 'sale'}"><thead><tr>${boss ? `<th class="bz-c"><input type="checkbox" data-bz-pickall aria-label="Chọn tất cả dòng đang lọc" title="Chọn tất cả ${n(rows.length)} dòng đang lọc"${rows.length && picked.size === rows.length ? ' checked' : ''}></th>` : ''}<th>Doanh nghiệp</th><th>Liên hệ</th><th>Địa chỉ</th>${boss ? '<th>Giao cho</th>' : ''}<th>Tình trạng</th><th></th></tr>${headFilters(boss)}</thead>
        <tbody>${rows.slice(0, limit).map(row).join('') || `<tr><td colspan="${boss ? 7 : 5}" class="bz-empty">${boss ? 'Không có doanh nghiệp phù hợp bộ lọc.' : data.items.length ? 'Không có khách ở mục này.' : 'Anh/chị chưa được giao khách nào.'}</td></tr>`}</tbody></table></div>
      ${rows.length > limit ? `<div class="bz-bar bz-pages"><span>Đang hiện ${n(limit)}/${n(rows.length)} dòng</span><button type="button" data-bz-next>Xem thêm ${n(Math.min(PAGE, rows.length - limit))}</button></div>` : ''}
      ${boss ? `<details class="bz-help"><summary>Nguồn dữ liệu và cách đọc</summary><p>Nguồn: infodoanhnghiep.com (đăng lại dữ liệu mã số thuế từ cơ quan thuế), 34 tỉnh/thành; trang nguồn không đăng đủ 100% DN mỗi ngày. Mỗi ngày 08:00 quét Miền Trung – Tây Nguyên, 14:00 các tỉnh còn lại, rồi GM Scanner trên máy Trưởng phòng tra Google Maps; máy tắt đúng giờ thì chạy bù ngay khi bật máy lại, bất kể giờ nào (khoảng 3 phút sau khi GM Scanner kết nối). "Khớp chắc" = đúng tên, cùng phường/đường. "Đúng địa chỉ" = đúng số nhà, đường, phường nhưng biển hiệu khác tên đăng ký, cần hỏi lại khi gọi. Danh sách và thống kê chỉ tính DN có SĐT di động; DN không có SĐT, chỉ có số bàn hoặc tổng đài 1800/1900 bị loại và không lưu, trừ khách đã giao.</p></details>` : ''}`;
  }

  // ---- Cửa sổ chi tiết + cập nhật tình trạng ----
  const localInput = iso => iso ? new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16) : '';
  function openCare(id) {
    const i = data.items.find(x => x.id === id); if (!i) return;
    dialog?.remove(); dialog = document.createElement('dialog'); dialog.className = 'bz-dialog'; dialog.setAttribute('aria-labelledby', 'bzDialogTitle');
    const m = i.info?.maps, line = (l, v) => v ? `<dt>${l}</dt><dd>${v}</dd>` : '', log = [...(i.care_log || [])].reverse();
    const by = x => data.people.find(p => p.id === x)?.acc ? accOf(x) : 'Trưởng phòng / người phụ trách trước';
    dialog.innerHTML = `<form method="dialog"><header><h3 id="bzDialogTitle">${esc(i.title)}</h3><button type="button" data-bz-close aria-label="Đóng">Đóng</button></header>
      <dl>${line('Điện thoại', phoneOf(i) ? `<a class="bz-phone" href="tel:${esc(phoneOf(i).replace(/[^\d+]/g, ''))}">${esc(phoneOf(i))}</a>` : 'Chưa có')}
        ${line('MST', esc(i.ext_id))}${line(i.info?.founded ? 'Thành lập' : 'Ghi nhận', dm(dayOf(i)) + '/' + dayOf(i).slice(0, 4))}${line('Ngành', esc(i.info?.industry?.name))}${line('Địa chỉ', esc(i.place))}
        ${line('Trên Maps', (m?.found ? `${esc([m.name, m.category, m.address].filter(Boolean).join(' · '))}${m.level === 'addr' ? '<span class="bz-warn"> Tên khác tên đăng ký, xác nhận lại khi gọi.</span>' : ''} · ` : m ? 'Không thấy · ' : 'Chưa tra · ') + `<a href="${esc(mapsUrl(i))}" target="_blank" rel="noopener noreferrer">Mở Maps ↗</a>`)}
        ${line('Phụ trách', i.owner_id ? esc(accOf(i.owner_id)) : 'Chưa giao')}</dl>
      ${i.owner_id ? `<fieldset><legend>Kết quả liên hệ</legend><div class="bz-choices">${CARE_CHOICES.map(k => `<label><input type="radio" name="status" value="${k}"${i.status === k ? ' checked' : ''}><span>${BIZ_STATUS[k]}</span></label>`).join('')}</div>
        <label data-bz-nextrow${i.status === 'callback' ? '' : ' hidden'}>Gọi lại lúc<input type="datetime-local" name="next" value="${localInput(i.care_next)}"></label>
        <label>Ghi chú<textarea name="note" maxlength="500" rows="3" placeholder="Nhu cầu, gói đang dùng, người phụ trách…">${esc(i.note || '')}</textarea></label></fieldset>
        <p class="bz-err" role="alert" data-bz-err></p><button type="button" class="pri" data-bz-save="${i.id}">Lưu tình trạng</button>` : '<p class="bz-note">Giao khách cho nhân sự trước khi cập nhật tình trạng.</p>'}
      ${log.length ? `<div class="bz-log"><b>Lịch sử cập nhật (${n(log.length)})</b><ul>${log.map(x => `<li><b>${BIZ_STATUS[x.status] || esc(x.status)}</b> · ${vnTime(x.at)} · ${esc(by(x.by))}${x.next ? ` · hẹn ${vnTime(x.next)}` : ''}${x.note ? `<br>${esc(x.note)}` : ''}</li>`).join('')}</ul></div>` : ''}</form>`;
    section.append(dialog); dialog.showModal();
  }
  async function saveCare(button) {
    const form = dialog.querySelector('form'), v = Object.fromEntries(new FormData(form)), err = dialog.querySelector('[data-bz-err]'); err.textContent = '';
    if (!v.status) { err.textContent = 'Chọn kết quả liên hệ trước khi lưu.'; return; }
    if (v.status === 'callback' && !v.next) { err.textContent = 'Chọn ngày giờ gọi lại.'; return; }
    button.disabled = true;
    try {
      const { item } = await api('', { op: 'care', id: +button.dataset.bzSave, status: v.status, note: v.note, next: v.status === 'callback' ? v.next + ':00+07:00' : null });
      patch(item); dialog.close(); draw(); msg(`Đã lưu: ${item.title} – ${BIZ_STATUS[item.status]}.`);
    } catch (e) { err.textContent = e.message; } finally { button.disabled = false; }
  }
  const patch = item => { const at = data.items.findIndex(x => x.id === item.id); if (at >= 0) data.items[at] = item; };

  function exportCsv() {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const head = ['Ngày thành lập', 'Tỉnh/thành', 'Tên đăng ký', 'MST', 'Ngành chính (đăng ký)', 'Địa chỉ đăng ký', 'Phường', 'Tên trên Google Maps', 'SĐT (Google Maps)', 'Ngành (Google Maps)', 'Địa chỉ (Google Maps)', 'Độ khớp', 'Link Maps', 'Giao cho', 'Tình trạng', 'Hẹn gọi lại', 'Ghi chú', 'Cập nhật lúc'];
    const lines = rows.map(i => { const m = i.info?.maps?.found ? i.info.maps : {}; return [i.info?.founded || '', provinceName(i.province), i.title, i.ext_id, i.info?.industry?.name, i.place, i.ward, m.name, m.phone, m.category, m.address, m.level ? MATCH_LABEL[m.level] : i.info?.maps ? 'Không thấy' : 'Chưa tra', i.info?.maps?.url, i.owner_id ? accOf(i.owner_id) : '', BIZ_STATUS[statusOf(i)], i.care_next ? vnTime(i.care_next) : '', i.note, i.care_at ? vnTime(i.care_at) : ''].map(q).join(','); });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `doanh-nghiep-moi_${f.from}_${f.to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    msg(`Đã xuất ${n(rows.length)} dòng (mở bằng Excel).`);
  }
  // khoảng ngày lùi trước mốc đã tải hoặc đổi tỉnh → tải lại; còn lại lọc tại chỗ
  const refilter = () => { limit = PAGE; return data.isManager && (f.from < data._from || f.prov.join(',') !== data._prov || (f.ph === 'todo' && !data._todo)) ? reload() : draw(); };

  section.addEventListener('click', async ev => {
    if (!isOpen()) return;
    for (const p of body.querySelectorAll('.bz-pop[open]')) if (!p.contains(ev.target)) p.open = false;
    const b = ev.target.closest('button'); if (!b) return; const d = b.dataset, has = a => b.hasAttribute('data-bz-' + a);
    try {
      if (has('close')) return dialog.close();
      if (has('save')) return await saveCare(b);
      if (has('open')) return openCare(+d.bzOpen);
      if (has('tab')) { f.tab = d.bzTab; limit = PAGE; return draw(); }
      if (has('reset')) { Object.assign(f, { q: '', tab: '', prog: '', place: '', range: 'all', name: '', addr: '', st: '', who: '', ph: '' }); return await refilter(); }
      if (has('hclear')) { Object.assign(f, { name: '', addr: '', st: '', who: '', ph: '' }); return await refilter(); }
      if (has('next')) { limit += PAGE; return draw(); }
      if (has('day')) { Object.assign(f, { from: d.bzDay, to: d.bzDay, range: 'x' }); return await refilter(); }
      if (has('csv')) return exportCsv();
      if (has('pall')) { body.querySelectorAll('[data-bz-prov]').forEach(x => { if (PROVINCE_BY[x.dataset.bzProv]?.region === d.bzPall) x.checked = true; }); return; }
      if (has('pnone')) { body.querySelectorAll('[data-bz-prov]').forEach(x => { x.checked = false; }); return; }
      if (has('papply')) { f.prov = [...body.querySelectorAll('[data-bz-prov]:checked')].map(x => x.dataset.bzProv); localStorage.setItem('gr-prov', JSON.stringify(f.prov)); picked.clear(); return await refilter(); }
      if (has('pickready')) { rows.filter(i => phoneOf(i) && !i.owner_id).forEach(i => picked.add(i.id)); return draw(); }
      if (has('clear')) { picked.clear(); return draw(); }
      if (has('bulk')) {
        const ids = [...picked], owner = $('[data-bz-bulkowner]').value;
        if (!owner) return msg('Chọn nhân sự nhận việc.', true);
        if (ids.length > 200) return msg('Mỗi lần giao tối đa 200 doanh nghiệp. Lọc bớt rồi giao tiếp.', true);
        b.disabled = true;
        try { const r = await api('', { op: 'assign-many', ids, owner }); picked.clear(); await load(); draw(); msg(`Đã giao ${n(r.assigned)} DN cho ${accOf(owner)}, nhân sự nhận 1 tin Telegram gộp.${r.held ? ` 🛡 FTQ AI giữ lại ${n(r.held)} DN có số trong danh sách chặn.` : ''}`); } finally { b.disabled = false; }
        return;
      }
      if (has('run')) { b.disabled = true; msg('Đang chạy ca ' + d.bzRun + 'h (có thể mất 1–2 phút)…'); const r = await api('', { op: 'run-now', slot: d.bzRun }); await load(); draw(); return msg((r.steps || []).join(' · ') || r.skip || 'Đã chạy.'); }
      if (has('lookup')) {
        const ids = rows.filter(i => !i.info?.maps && !i.info?.branch).slice(0, 40).map(i => i.id);
        if (!ids.length) return msg('Các DN trong bộ lọc đã tra hết.');
        const r = await api('', { op: 'lookup', ids });
        msg(`Đã gửi ${n(r.queued)} DN sang GM Scanner trên máy anh/chị (~10 giây/DN). Kết quả tự hiện, Telegram báo khi xong.`);
        clearInterval(lookupTimer); let k = 0;
        lookupTimer = setInterval(async () => { if (++k > 40 || !isOpen()) return clearInterval(lookupTimer); if (dialog?.open || body.contains(document.activeElement) && document.activeElement.matches('input,select')) return; try { await load(); draw(); } catch { /* thử lại lượt sau */ } }, 20000);
      }
    } catch (e) { b.disabled = false; msg(e.message, true); }
  });
  section.addEventListener('change', async ev => {
    if (!isOpen()) return; const el = ev.target, d = el.dataset;
    try {
      if (el.name === 'status' && dialog?.contains(el)) { dialog.querySelector('[data-bz-err]').textContent = ''; dialog.querySelector('[data-bz-nextrow]').hidden = el.value !== 'callback'; return; }
      if (d.bzOwner) {
        const old = data.items.find(i => i.id === +d.bzOwner); el.disabled = true;
        try { const { item } = await api('', { op: 'item', id: old.id, owner: el.value || null }); patch(item); draw(); msg(item.owner_id ? `Đã giao cho ${accOf(item.owner_id)}, nhân sự nhận Telegram.` : 'Đã bỏ giao.'); }
        catch (e) { el.value = old.owner_id || ''; el.disabled = false; throw e; }
        return;
      }
      if (d.bzPick) { const id = d.bzPick; el.checked ? picked.add(+id) : picked.delete(+id); draw(); return $(`[data-bz-pick="${id}"]`)?.focus({ preventScroll: true }); }
      if (el.matches('[data-bz-pickall]')) { rows.forEach(i => el.checked ? picked.add(i.id) : picked.delete(i.id)); return draw(); }
      if (el.matches('[data-bz-range]')) { f.range = el.value; const r = RANGES.find(x => x[0] === el.value)?.[2]; if (r) [f.from, f.to] = r(); return await refilter(); }
      if (el.matches('[data-bz-from],[data-bz-to]')) { f.from = $('[data-bz-from]').value || f.from; f.to = $('[data-bz-to]').value || f.to; if (f.from > f.to) [f.from, f.to] = [f.to, f.from]; return await refilter(); }
      if (el.matches('[data-bz-prog]')) { f.prog = el.value; f.tab = ''; return await refilter(); }   // về thẻ Tất cả để không lọc chồng ra rỗng
      for (const k of ['who', 'ph', 'sort', 'st', 'place']) if (el.matches(`[data-bz-${k}]`)) { f[k] = el.value; return await refilter(); }
    } catch (e) { msg(e.message, true); }
  });
  section.addEventListener('input', ev => {
    if (!ev.target.matches('[data-bz-q],[data-bz-h]')) return; const key = ev.target.dataset.bzH || 'q'; f[key] = ev.target.value; clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { if (!isOpen()) return; limit = PAGE; const now = document.activeElement, mine = now?.matches('[data-bz-q],[data-bz-h]') ? now : null, sel = mine?.dataset.bzH ? `[data-bz-h="${mine.dataset.bzH}"]` : '[data-bz-q]', at = mine?.selectionStart; draw(); if (mine) { const q = $(sel); q.focus({ preventScroll: true }); q.setSelectionRange(at, at); } }, 300);
  });
  section.addEventListener('submit', ev => { if (dialog?.contains(ev.target)) ev.preventDefault(); });
  return { async open() { await load(); draw(); } };
}
