import './responsive.js';
import { installSidebarGroups } from './sidebarGroups.js';

const pages = { scripts: 'Kịch bản gợi ý', regulations: 'Quy trình quy định', channelDocuments: 'Tài liệu kênh bán' };
// Nhân Sự Số: CTV dùng như nhân viên (01/01/2027), lấy đúng nhóm menu của dashboard
const digital = { digitalWorker: 'VP Digital Worker', channels: 'Kênh khai thác' };

// CTV never bootstraps the operational dashboard or fetches its datasets.
export async function renderCtvView() {
  const nav = document.querySelector('#dashboardSidebar .nav');
  const care = nav.querySelector('[data-nav-group="care"]');
  const assigned = care?.querySelector('a[href="#channels/business"]'); if (assigned) assigned.textContent = '🏢 DN mới được giao';
  nav.replaceChildren();
  const links = document.createElement('div');
  links.className = 'nav-main';
  for (const [id, title] of Object.entries(pages)) {
    const link = document.createElement('a');
    link.href = '#' + id;
    link.textContent = title;
    links.append(link);
  }
  if (care) links.append(care);
  // Keep the PWA action host hidden, including buttons installed asynchronously.
  const actions = document.createElement('div');
  actions.id = 'sidebarAppActions';
  actions.hidden = true;
  nav.append(links, actions);
  const groups = installSidebarGroups();
  document.querySelectorAll('.content > section').forEach(panel => {
    if (!Object.hasOwn(pages, panel.id) && !Object.hasOwn(digital, panel.id)) panel.remove();
    else panel.replaceChildren();
  });
  document.querySelector('.ibb-top-subtitle')?.remove();
  document.querySelector('.top-right .tag')?.remove();
  document.querySelector('.mobile-brand')?.setAttribute('href', '#scripts');
  const loaded = new Map();
  async function activate() {
    let id = location.hash.slice(1);
    if (![...links.querySelectorAll('a')].some(link => link.hash === '#' + id)) {
      id = 'scripts';
      history.replaceState(null, '', '#scripts');
    }
    const page = id.split('/')[0];
    document.querySelector('.top h1').textContent = pages[page] || digital[page];
    document.querySelectorAll('.content > section').forEach(panel => panel.classList.toggle('page-active', panel.id === page));
    groups.sync(id);
    links.querySelectorAll('a').forEach(link => {
      const current = link.hash === '#' + id;
      link.classList.toggle('active', current);
      if (current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (Object.hasOwn(digital, page)) return openDigital(page);
    if (!loaded.has(id)) {
      const root = document.getElementById(id);
      root.textContent = 'Đang tải nội dung…';
      const work = (id === 'scripts'
        ? import('./salesPlaybook.js').then(module => module.renderSalesPlaybook(root))
        : id === 'channelDocuments' ? import('./channelDocuments.js').then(module => module.renderChannelDocuments(root))
        : import('./regulations.js').then(module => module.renderRegulations(root)))
        .catch(() => { loaded.delete(id); root.textContent = 'Chưa tải được nội dung. Anh/chị tải lại trang để thử lại.'; });
      loaded.set(id, work);
    }
    await loaded.get(id);
  }
  async function openDigital(page) {
    const root = document.getElementById(page), me = window.IBB5_CURRENT_PROFILE;
    if (!loaded.has(page)) {
      root.textContent = 'Đang tải nội dung…';
      loaded.set(page, (page === 'channels' ? import('./growth.js').then(module => module.renderGrowth(root, me)) : import('./digitalWorker.js').then(module => module.renderDigitalWorker(root, me)))
        .then(() => import('./tableZoom.js')).then(module => { if (!loaded.has('zoom')) { loaded.set('zoom', true); module.installTableZoom(); } })
        .catch(() => { loaded.delete(page); root.textContent = 'Chưa tải được nội dung. Anh/chị tải lại trang để thử lại.'; }));
    }
    await loaded.get(page);
    window.dispatchEvent(new CustomEvent('ibb5:page'));
  }
  window.addEventListener('hashchange', activate);
  await activate();
}
