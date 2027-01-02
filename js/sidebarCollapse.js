import './sidebarCollapse.css';

// Nút "Thu gọn" cuối menu trái (máy tính): menu còn dải biểu tượng, nhớ lựa chọn trên từng máy.
// Khi đang thu gọn, bấm biểu tượng nhóm → menu mở tạm đè lên trang, chọn mục hoặc bấm ra ngoài thì tự thu lại.
const KEY = 'ibb5-nav-collapsed';
// Biểu tượng riêng cho chế độ thu gọn (menu mở giữ biểu tượng cũ), để nhìn hình là phân biệt được
const ICO = { '#overview': '🏠', '#performance': '🏆', '#dailyReports': '📝', '#materials': '⛑', '#scriptLibrary': '📚', '#scripts': '💬', '#regulations': '📘', '#channelDocuments': '📁',
  reports: '📊', contracts: '📄', sales: '🛒', care: '🤖', reference: '🔎', system: '⚙' };
const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18M3 12h11M3 19h18M21 9l-3 3 3 3"/></svg>';

export function installSidebarCollapse(sidebar) {
  if (sidebar.querySelector('.nav-collapse')) return;
  const body = document.body, desktop = matchMedia('(min-width: 1001px)');
  const tops = [...sidebar.querySelectorAll('.nav-shortcuts>a,.nav-main>a')], folders = [...sidebar.querySelectorAll('.nav-folder>summary')];
  const names = new Map();
  for (const link of tops) {
    const text = link.textContent.trim();
    link.dataset.ico = ICO[link.hash] || text[0]; names.set(link, text.replace(/^[^\p{L}]+/u, ''));
  }
  for (const folder of folders) folder.dataset.ico = ICO[folder.parentElement.dataset.navGroup] || '•';
  for (const folder of folders) names.set(folder, [...folder.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim());
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'nav-collapse';
  button.innerHTML = ICON + '<span></span>';
  sidebar.append(button);

  const collapsed = () => body.classList.contains('nav-collapsed');
  const peek = on => body.classList.toggle('nav-peek', on);
  function set(on, save) {
    body.classList.toggle('nav-collapsed', on); peek(false);
    const label = on ? 'Mở rộng' : 'Thu gọn';
    button.querySelector('span').textContent = label; button.title = label + ' menu'; button.setAttribute('aria-label', label + ' menu'); button.setAttribute('aria-expanded', String(!on));
    for (const [el, name] of names) if (on) { el.title = name; el.setAttribute('aria-label', name); } else { el.removeAttribute('title'); el.removeAttribute('aria-label'); }
    if (save) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* chế độ riêng tư: chỉ nhớ trong phiên */ } }
    window.dispatchEvent(new Event('resize'));       // biểu đồ, bản đồ, VP 3D tính lại bề rộng
  }
  button.addEventListener('click', () => set(!collapsed(), true));
  sidebar.addEventListener('click', event => {
    if (!collapsed() || !desktop.matches) return;
    const folder = event.target.closest('.nav-folder>summary');
    if (folder && !body.classList.contains('nav-peek')) { event.preventDefault(); folder.parentElement.open = true; peek(true); }
    else if (event.target.closest('.nav a')) peek(false);
  });
  document.addEventListener('pointerdown', event => { if (body.classList.contains('nav-peek') && !sidebar.contains(event.target)) peek(false); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') peek(false); });
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch { /* không đọc được thì để mở */ }
  set(saved, false);
}
