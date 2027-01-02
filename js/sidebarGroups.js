import './sidebarGroups.css';
import { installSidebarCollapse } from './sidebarCollapse.js';

export function installSidebarGroups() {
  const sidebar = document.getElementById('dashboardSidebar');
  const groups = [...sidebar.querySelectorAll('[data-nav-group]')];
  const links = [...sidebar.querySelectorAll('.nav a[href^="#"]')];
  const subs = [...sidebar.querySelectorAll('[data-nav-sub]')];   // thư mục con trong một nhóm (Kênh khai thác → từng kênh)
  const sync = id => {
    const current = links.find(link => link.hash === '#' + id);
    const activeGroup = current?.closest('[data-nav-group]');
    groups.forEach(group => {
      group.open = group === activeGroup;
      group.classList.toggle('has-active', group === activeGroup);
    });
    subs.forEach(sub => {
      const on = sub.contains(current);
      sub.classList.toggle('has-active', on);
      if (on) sub.open = true;
    });
    links.forEach(link => {
      if (link === current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };
  groups.forEach(group => group.addEventListener('toggle', () => {
    if (group.open) groups.forEach(other => { if (other !== group) other.open = false; });
  }));
  installSidebarCollapse(sidebar);
  return { sync };
}
