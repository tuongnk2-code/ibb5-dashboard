// Bộ nối Chốt Care (care.chotnhanh.vn) – dùng API nội bộ của chính web Chốt Care.
// Mọi lệnh chạy BÊN TRONG một tab Chốt Care mà anh đã đăng nhập trên Chrome này (dùng lại phiên đăng nhập đó),
// nên extension không lưu mật khẩu / mã đăng nhập ở đâu cả.
// AN TOÀN: danh sách tài khoản của Chốt Care có kèm cookie / imei / mã đăng nhập Zalo. Các hàm dưới đây
// chỉ trả về id + tên tài khoản, KHÔNG BAO GIỜ trả các trường đó ra ngoài tab Chốt Care.
// Lưu ý: đây không phải API công bố chính thức, Chốt Care đổi giao diện thì có thể phải sửa lại.

const CC_ORIGIN = 'https://care.chotnhanh.vn';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Tìm tab Chốt Care đang mở; chưa có thì mở 1 tab nền (không giành màn hình).
// open=false (việc tự chạy ngầm: canh phản hồi, nhận chiến dịch, cập nhật số liệu): KHÔNG tự mở tab mới,
// chỉ dùng tab Chốt Care người dùng đang mở sẵn; không có thì bỏ qua lượt này.
async function ccTab(open = true) {
  const tabs = await chrome.tabs.query({ url: CC_ORIGIN + '/*' });
  if (tabs.length) return tabs[0].id;
  if (!open) throw new Error('Chưa mở tab Chốt Care – bỏ qua lượt kiểm tra tự động.');
  const t = await chrome.tabs.create({ url: CC_ORIGIN + '/accounts', active: false });
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    const cur = await chrome.tabs.get(t.id).catch(() => null);
    if (cur && cur.status === 'complete') break;
  }
  return t.id;
}

// Chạy 1 hàm trong tab Chốt Care. Hàm phải tự chứa đủ mọi thứ (không dùng biến bên ngoài).
async function inCc(func, args = [], open = true) {
  const tabId = await ccTab(open);
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  const v = r && r.result;
  if (v && v.__error) throw new Error(v.__error);
  return v;
}

// ---------- Các hàm chạy trong tab Chốt Care (mỗi hàm tự chứa, không dùng biến bên ngoài) ----------

function _ccListScripts() {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      if (!tok) return { __error: 'Chốt Care chưa đăng nhập trên Chrome này. Mở care.chotnhanh.vn và đăng nhập.' };
      const r = await fetch('/api/message/phone-number/category', { headers: { Authorization: 'Bearer ' + tok } });
      if (r.status === 401 || r.status === 403) return { __error: 'Phiên đăng nhập Chốt Care đã hết hạn. Mở care.chotnhanh.vn và đăng nhập lại.' };
      const list = await r.json();
      return list.map(c => ({ id: c.id, name: c.name, count: c.phone_numbers_count, status: c.status, start: c.start_time }));
    } catch (e) { return { __error: 'Không đọc được danh sách kịch bản Chốt Care: ' + e.message }; }
  })();
}

function _ccAccounts() {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const r = await fetch('/api/message/show-all-account-mess', { headers: { Authorization: 'Bearer ' + tok } });
      if (!r.ok) return { __error: 'Không đọc được danh sách tài khoản Zalo trên Chốt Care (HTTP ' + r.status + ').' };
      // CHỈ lấy id, tên, uid – bỏ toàn bộ cookie / imei / mã đăng nhập Zalo
      return (await r.json()).map(a => ({ id: a.id, name: a.name, uid: a.uid, checkpoint: !!a.checkpoint }));
    } catch (e) { return { __error: e.message }; }
  })();
}

// Tạo kịch bản mới bằng cách CHÉP kịch bản mẫu anh soạn sẵn (nội dung, ảnh/album/video, tài khoản gửi,
// khung giờ, giãn cách, số tin mỗi lượt) và chỉ thay danh sách số điện thoại. Không bấm chạy ở bước này.
function _ccCreateFromTemplate(templateId, name, phones) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
      const t = await (await fetch('/api/message/phone-number/category?id_category=' + templateId, { headers: H })).json();
      if (!t || !t.id) return { __error: 'Không tìm thấy kịch bản mẫu số ' + templateId + ' trên Chốt Care.' };
      const body = {
        id_category: null, name, phone_numbers: phones, contents: t.contents || [], images: t.images || [],
        type: t.type, delay_time: t.delay_time, number_count: t.number_count, divide: !!t.divide,
        split_attachment: !!t.split_attachment, id_accounts: t.accounts || [], from_time: t.from_time, to_time: t.to_time,
      };
      if (t.type === 'album' && t.album) body.id_album = t.album.id || t.album;
      if (t.type === 'video' && t.video) body.id_video = t.video.id || t.video;
      const r = await fetch('/api/message/phone-number/category/create-or-edit', { method: 'POST', headers: H, body: JSON.stringify(body) });
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = j.error || j.message || j.detail || ''; } catch (e) { /* */ } return { __error: 'Chốt Care từ chối tạo kịch bản (HTTP ' + r.status + ') ' + m }; }
      // tìm lại kịch bản vừa tạo theo tên
      const list = await (await fetch('/api/message/phone-number/category', { headers: H })).json();
      const made = list.filter(c => c.name === name).sort((a, b) => b.id - a.id)[0];
      if (!made) return { __error: 'Đã gửi lệnh tạo nhưng không tìm thấy kịch bản "' + name + '" trên Chốt Care.' };
      return { id: made.id, count: made.phone_numbers_count, accounts: (t.accounts || []).length, from: t.from_time, to: t.to_time };
    } catch (e) { return { __error: 'Lỗi tạo kịch bản Chốt Care: ' + e.message }; }
  })();
}

// Kho kịch bản IBB5: nội dung lấy từ kho; tài khoản gửi, khung giờ, giãn cách lấy từ kịch bản "CẤU HÌNH" của nhân viên
// trên Chốt Care (tên có chữ "cấu hình"), không có thì từ kịch bản tin chữ mới nhất có tài khoản gửi. Không chép ảnh/album.
// images: [{name, url}] – ảnh trong Kho (URL ký tạm thời) → tải về rồi đưa lên Chốt Care qua /api/upload/file (tối đa 2 ảnh)
function _ccCreateFromContent(contents, name, phones, images) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      if (!tok) return { __error: 'Chốt Care chưa đăng nhập trên Chrome này. Mở care.chotnhanh.vn và đăng nhập.' };
      const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
      const key = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
      const list = await (await fetch('/api/message/phone-number/category', { headers: H })).json();
      const order = list.slice().sort((a, b) => (/cau hinh/.test(key(b.name)) - /cau hinh/.test(key(a.name))) || b.id - a.id).slice(0, 12);
      let t = null;
      for (const c of order) {
        const d = await (await fetch('/api/message/phone-number/category?id_category=' + c.id, { headers: H })).json();
        if (d && d.id && (d.accounts || []).length && d.type !== 'album' && d.type !== 'video') { t = d; break; }
      }
      if (!t) return { __error: 'Chưa có kịch bản nào trên Chốt Care để lấy cài đặt gửi. Tạo 1 kịch bản tên "CẤU HÌNH" trên Chốt Care (chọn tài khoản Zalo gửi, khung giờ, thời gian chờ), rồi gõ lại lệnh.' };
      const files = [];
      for (const im of (images || []).slice(0, 2)) {
        const src = await fetch(im.url);
        if (!src.ok) return { __error: 'Không tải được ảnh "' + im.name + '" từ Kho kịch bản (link hết hạn?). Gõ lại lệnh /gui.' };
        const fd = new FormData();
        fd.append('file', await src.blob(), im.name || 'anh.jpg');
        const up = await fetch('/api/upload/file', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: fd });
        const uj = up.ok ? await up.json().catch(() => null) : null;
        if (!uj || !uj.file) return { __error: 'Chốt Care không nhận ảnh "' + im.name + '" (HTTP ' + up.status + '). Chưa tạo chiến dịch.' };
        files.push(uj.file);
      }
      const body = {
        id_category: null, name, phone_numbers: phones, contents: contents, images: files,
        type: t.type, delay_time: t.delay_time, number_count: t.number_count, divide: !!t.divide,
        split_attachment: !!t.split_attachment, id_accounts: t.accounts || [], from_time: t.from_time, to_time: t.to_time,
      };
      const r = await fetch('/api/message/phone-number/category/create-or-edit', { method: 'POST', headers: H, body: JSON.stringify(body) });
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = j.error || j.message || j.detail || ''; } catch (e) { /* */ } return { __error: 'Chốt Care từ chối tạo kịch bản (HTTP ' + r.status + ') ' + m }; }
      const after = await (await fetch('/api/message/phone-number/category', { headers: H })).json();
      const made = after.filter(c => c.name === name).sort((a, b) => b.id - a.id)[0];
      if (!made) return { __error: 'Đã gửi lệnh tạo nhưng không tìm thấy kịch bản "' + name + '" trên Chốt Care.' };
      return { id: made.id, count: made.phone_numbers_count, accounts: (t.accounts || []).length, from: t.from_time, to: t.to_time, base: t.name, images: files.length };
    } catch (e) { return { __error: 'Lỗi tạo kịch bản Chốt Care: ' + e.message }; }
  })();
}

function _ccStartStop(ids, start) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
      const url = '/api/message/phone-number/category/' + (start ? 'start' : 'stop');
      const r = await fetch(url, { method: 'POST', headers: H, body: JSON.stringify(start ? { id_categories: ids, type: 'new' } : { id_categories: ids }) });
      if (!r.ok) { let m = ''; try { const j = await r.json(); m = j.message || j.error || j.detail || ''; } catch (e) { /* */ } return { __error: (start ? 'Chạy' : 'Dừng') + ' kịch bản thất bại (HTTP ' + r.status + ') ' + m }; }
      return { ok: true };
    } catch (e) { return { __error: e.message }; }
  })();
}

function _ccStats(id) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const H = { Authorization: 'Bearer ' + tok };
      const s = await (await fetch('/api/message/phone-number/statistics?id_category=' + id, { headers: H })).json();
      const d = await (await fetch('/api/message/phone-number/category?id_category=' + id, { headers: H })).json();
      return { success: s.mess_phone_number_success || 0, failed: s.mess_phone_number_failure || 0, total: (d.phone_numbers || []).length, status: d.status, current: d.current_count };
    } catch (e) { return { __error: e.message }; }
  })();
}

// Tìm tin KHÁCH TRẢ LỜI: hội thoại 1-1 có tin do chính khách gửi (uidFrom = uid của khách) sau mốc `sinceMs`,
// và số điện thoại của khách nằm trong danh sách `phones` của các chiến dịch.
function _ccReplies(sinceMs, phones) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const H = { Authorization: 'Bearer ' + tok };
      const want = new Set(phones);
      const norm = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('84')) d = '0' + d.slice(2); return d; };
      const textOf = (m) => {
        const parts = [];
        for (const t of m.text_message || []) parts.push(typeof t === 'string' ? t : (t && (t.content || t.message || t.text || t.msg)) || '');
        for (const a of m.attachments || []) parts.push([a.title, a.description].filter(Boolean).join(' – '));
        const s = parts.filter(Boolean).join(' ').trim();
        return s || (m.msgType === 'chat.photo' ? '[ảnh]' : m.msgType === 'chat.sticker' ? '[sticker]' : m.msgType === 'chat.voice' ? '[tin thoại]' : '[' + (m.msgType || 'tin nhắn') + ']');
      };
      const accs = await (await fetch('/api/message/show-all-account-mess', { headers: H })).json();
      const out = [];
      for (const a of accs) {
        for (let page = 1; page <= 5; page++) {
          const res = await (await fetch('/api/message/get-conversations?id_account=' + a.id + '&page=' + page, { headers: H })).json();
          const convs = (res.results || []).filter(c => !c.group);
          let older = false;
          for (const c of convs) {
            const upd = Number(c.updated_time) || Date.parse(c.updated_time) || 0;   // Chốt Care trả mili-giây
            if (upd < sinceMs) { older = true; continue; }
            const info = await (await fetch('/api/message/get-conversation?id_conversation=' + c.id, { headers: H })).json();
            const f = info.friend || {};
            const phone = norm(f.phone_number);
            if (!phone || !want.has(phone)) continue;
            const ms = (await (await fetch('/api/message/get-message?id_conversation=' + c.id + '&page=1', { headers: H })).json()).results || [];
            const mine = ms.filter(m => String(m.uidFrom) === String(f.uid) && Number(m.ts) >= sinceMs).sort((x, y) => x.ts - y.ts);
            if (!mine.length) continue;
            out.push({ phone, name: f.display_name || f.name || '', account: a.name, accountId: a.id, conversationId: c.id,
              firstTs: Number(mine[0].ts), lastTs: Number(mine[mine.length - 1].ts), count: mine.length,
              text: mine.map(textOf).join(' | ').slice(0, 600) });
          }
          if (older || !res.links || !res.links.next) break;
        }
      }
      return out;
    } catch (e) { return { __error: 'Lỗi đọc tin phản hồi trên Chốt Care: ' + e.message }; }
  })();
}

// Danh sách SĐT của 1 chiến dịch (kịch bản) – dùng để nhận chiến dịch nhân viên tự tạo trên Chốt Care
function _ccPhones(id) {
  return (async () => {
    try {
      const tok = (JSON.parse(localStorage.getItem('access') || 'null') || {}).value;
      const d = await (await fetch('/api/message/phone-number/category?id_category=' + id, { headers: { Authorization: 'Bearer ' + tok } })).json();
      const norm = (p) => { let x = String(p || '').replace(/\D/g, ''); if (x.startsWith('84')) x = '0' + x.slice(2); if (x.length === 9) x = '0' + x; return /^0[35789]\d{8}$/.test(x) ? x : ''; };
      const list = (d.phone_numbers || []).map(p => norm(typeof p === 'object' && p ? (p.phone_number || p.phone || p.number) : p)).filter(Boolean);
      return { phones: [...new Set(list)], status: d.status, name: d.name };
    } catch (e) { return { __error: e.message }; }
  })();
}

// ---------- Giao diện cho phần còn lại của extension ----------
export const cc = {
  listScripts: () => inCc(_ccListScripts),
  accounts: () => inCc(_ccAccounts),
  createFromTemplate: (templateId, name, phones) => inCc(_ccCreateFromTemplate, [templateId, name, phones]),
  createFromContent: (contents, name, phones, images = []) => inCc(_ccCreateFromContent, [contents, name, phones, images]),
  start: (ids) => inCc(_ccStartStop, [ids, true]),
  stop: (ids) => inCc(_ccStartStop, [ids, false]),
  stats: (id) => inCc(_ccStats, [id]),
  replies: (sinceMs, phones) => inCc(_ccReplies, [sinceMs, phones]),
  phones: (id) => inCc(_ccPhones, [id]),
};
// Bản dùng cho việc tự chạy ngầm: chỉ dùng tab Chốt Care đang mở, không tự mở tab mới
export const ccQuiet = {
  listScripts: () => inCc(_ccListScripts, [], false),
  stats: (id) => inCc(_ccStats, [id], false),
  replies: (sinceMs, phones) => inCc(_ccReplies, [sinceMs, phones], false),
  phones: (id) => inCc(_ccPhones, [id], false),
};
// Mã trạng thái kịch bản theo đúng giao diện Chốt Care (null = chưa chạy lần nào)
export const CC_STATUS = { null: 'Chưa chạy', undefined: 'Chưa chạy', 0: 'Tạm dừng', 1: 'Đang chạy', 2: 'Hoàn thành', 3: 'Dừng do bị hạn chế', 5: 'Tạm dừng (do khóa TK)' };
