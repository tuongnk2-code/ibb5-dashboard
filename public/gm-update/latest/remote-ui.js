// Nút "📱 Telegram" trên thanh menu: bật/tắt điều khiển từ xa qua AI Zalo Maps (dashboard IBB5), nhập mã kết nối.
const $ = (id) => document.getElementById(id);

// Lưu kích thước màn hình để lệnh /quet từ xa xếp cửa sổ quét đúng như khi bấm trên trang này
chrome.storage.local.set({ lastScreen: { w: screen.availWidth, h: screen.availHeight, left: screen.availLeft || 0, top: screen.availTop || 0 } });

const css = `
.tgbtn{display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:12px;cursor:pointer;border:1.5px solid #e3e6ec;background:#fafbfd;font-weight:700;font-size:12.5px;white-space:nowrap}
.tgbtn i{width:9px;height:9px;border-radius:50%;background:#98a2b3;display:inline-block}
.tgbtn.on i{background:#16a34a}.tgbtn.err i{background:#e11d48}
#tgDlg{border:2.5px solid #12151c;border-radius:14px;padding:0;width:min(440px,92vw);box-shadow:0 6px 0 #12151c}
#tgDlg::backdrop{background:rgba(18,21,28,.35)}
#tgDlg .hd{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1.5px solid #e3e6ec}
#tgDlg .hd b{flex:1;font-size:15px}
#tgDlg .bd{padding:14px 16px;display:grid;gap:10px;font-size:13px}
#tgDlg label.f{display:grid;gap:4px;font-weight:600}
#tgDlg input[type=text],#tgDlg input[type=password]{padding:7px 9px;border:1.5px solid #d0d5dd;border-radius:8px;font:inherit}
#tgDlg .row{display:flex;gap:8px;align-items:center}
#tgDlg .st{padding:7px 10px;border-radius:8px;background:#f2f4f7}
#tgDlg .st.ok{background:#ecfdf3;color:#15803d}#tgDlg .st.err{background:#fff1f3;color:#be123c}
#tgDlg .muted{color:#667085;font-size:12px}
#tgDlg button{padding:7px 14px;border-radius:9px;border:1.5px solid #12151c;background:#fff;font-weight:700;cursor:pointer}
#tgDlg button.pri{background:#2563eb;border-color:#2563eb;color:#fff}`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);

const btn = document.createElement('button');
btn.className = 'tgbtn'; btn.id = 'btnTg'; btn.title = 'Điều khiển từ xa qua Telegram';
btn.innerHTML = '<i></i> 📱 Telegram';
const userbox = $('userbox');
userbox.parentNode.insertBefore(btn, userbox);

document.body.insertAdjacentHTML('beforeend', `
<dialog id="tgDlg">
  <div class="hd"><b>📱 AI Zalo Maps – điều khiển qua Telegram</b><button id="tgClose">Đóng</button></div>
  <div class="bd">
    <label class="row"><input type="checkbox" id="tgOn"> <b>Bật điều khiển từ xa</b></label>
    <label class="f">Mã kết nối GM Scanner (lấy trên dashboard → Nhân sự số → AI Zalo Maps)
      <input type="password" id="tgKey" autocomplete="off" placeholder="zm_…"></label>
    <div class="st" id="tgState">–</div>
    <div class="muted">Giữ Chrome mở trong lúc làm việc. Trên Telegram: gõ /trogiup với bot IBB5 để xem lệnh (/quet, /xacnhan, /gui, /phanhoi…).</div>
    <div class="row" style="justify-content:flex-end"><button class="pri" id="tgSave">Lưu</button></div>
  </div>
</dialog>`);

async function load() {
  const { remote } = await chrome.storage.local.get('remote');
  const r = { enabled: false, deviceKey: '', ...(remote || {}) };
  $('tgOn').checked = !!r.enabled;
  $('tgKey').value = r.deviceKey || '';
}
async function showState() {
  const { remote, remoteState } = await chrome.storage.local.get(['remote', 'remoteState']);
  const on = remote && remote.enabled;
  const st = remoteState || { ok: false, text: on ? 'Đang kết nối…' : 'Đang tắt' };
  btn.classList.toggle('on', !!(on && st.ok));
  btn.classList.toggle('err', !!(on && !st.ok));
  const el = $('tgState');
  el.textContent = on ? st.text : 'Đang tắt';
  el.className = 'st' + (on ? (st.ok ? ' ok' : ' err') : '');
}
btn.onclick = async () => { await load(); await showState(); $('tgDlg').showModal(); };
$('tgClose').onclick = () => $('tgDlg').close();
$('tgSave').onclick = async () => {
  const key = $('tgKey').value.trim();
  if ($('tgOn').checked && !/^zm_[A-Za-z0-9_-]{30,}$/.test(key)) {
    $('tgState').textContent = 'Mã kết nối chưa đúng. Dán nguyên mã bắt đầu bằng zm_ lấy trên dashboard.';
    $('tgState').className = 'st err';
    return;
  }
  await chrome.storage.local.set({ remote: { enabled: $('tgOn').checked, deviceKey: key } });
  $('tgState').textContent = 'Đã lưu, đang kết nối…'; $('tgState').className = 'st';
};
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.remote || ch.remoteState)) showState(); });
showState();
