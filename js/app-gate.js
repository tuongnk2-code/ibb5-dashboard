import { getSession, signIn, signOut, fetchMyProfile } from './auth.js';


const loginScreen = document.getElementById('loginScreen');
const appShell = document.getElementById('appShell');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const loginSubmitBtn = loginForm.querySelector('button[type="submit"]');
const loginSubmitText = loginSubmitBtn.textContent;
const logoutTopBtn = document.getElementById('topLogoutBtn');
const appLoading = document.getElementById('appLoading');

function setLoading(message) {
  if (!appLoading) return;
  appLoading.hidden = !message;
  appShell.setAttribute('aria-busy', String(!!message));
  document.getElementById('appLoadingText').textContent = message || '';
}

function showLogin(message) {
  setLoading(null);
  appShell.style.display = 'none';
  loginScreen.style.display = 'flex';
  if (message) {
    loginError.textContent = message;
    loginError.hidden = false;
  } else {
    loginError.hidden = true;
  }
}

async function showApp(profile) {
  setLoading('Đang chuẩn bị dashboard…');
  if (profile.role === 'ctv') {
    window.IBB5_CURRENT_PROFILE = profile;
    const { renderCtvView } = await import('./ctvView.js');
    await renderCtvView();
    loginScreen.style.display = 'none';
    appShell.style.display = '';
    return;
  }
  await import('./phonePush.js');
  const { bootstrapDashboardSync, installSyncControls } = await import('./dashboardSync.js');
  setLoading('Đang đồng bộ dữ liệu…');
  await bootstrapDashboardSync(profile);
  setLoading('Đang chuẩn bị dashboard…');
  loginScreen.style.display = 'none';
  appShell.style.display = '';
  window.IBB5_CURRENT_PROFILE = profile;
  const dashboard = await import('./main.js');
  dashboard.showDailyEncouragement(profile);
  installSyncControls();
  const { installReportNotifications } = await import('./reportComments.js');
  installReportNotifications({getContractContext:dashboard.getContractNotificationContext,onOpenContract:dashboard.openPendingContract});
  const reportRoot = document.getElementById('dailyReportsRoot');
  if (reportRoot) {
    const { renderDailyReports } = await import('./dailyReports.js');
    renderDailyReports(reportRoot, profile, (month, acc) => window.IBB5_MONTHLY_TARGET?.(month, acc) ?? null);
  }
  const marketRoot = document.getElementById('marketReportsRoot');
  if (marketRoot) {
    const { renderMarketReports } = await import('./marketReports.js');
    renderMarketReports(marketRoot, profile);
  }
  const salaryRoot = document.getElementById('salaryRoot');
  if (salaryRoot) {
    const { renderSalary } = await import('./salary.js');
    renderSalary(salaryRoot, profile);
  }
  const root = document.getElementById('accountPanelRoot');
  if (root) {
    const { renderPermissions } = await import('./permissions.js');
    renderPermissions(root, profile);
  }
}

async function boot() {
  setLoading('Đang kiểm tra phiên đăng nhập…');
  try {
  let session;
  try {
    session = await getSession();
  } catch (err) {
    showLogin('Không kết nối được máy chủ. Thử lại sau.');
    return;
  }
  if (!session) {
    showLogin();
    return;
  }
  let profile;
  try {
    profile = await fetchMyProfile();
  } catch (err) {
    showLogin('Không tải được hồ sơ tài khoản. Thử lại.');
    return;
  }
  if (!profile) {
    await signOut();
    showLogin('Tài khoản chưa được cấp quyền truy cập. Liên hệ Trưởng phòng.');
    return;
  }
  try { await showApp(profile); } catch (err) { showLogin(err.message || 'Không tải được dữ liệu đồng bộ. Vui lòng thử lại.'); }
  } finally { setLoading(null); }
}

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = 'Đang kiểm tra tài khoản…';
  setLoading('Đang kiểm tra tài khoản…');
  loginError.hidden = true;
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  try {
    await signIn(email, password);
    loginSubmitBtn.textContent = 'Đang tải dữ liệu…';
    const profile = await fetchMyProfile();
    if (!profile) {
      await signOut();
      throw new Error('Tài khoản chưa được cấp quyền truy cập. Liên hệ Trưởng phòng.');
    }
    await showApp(profile);
  } catch (err) {
    showLogin(err.message || 'Đăng nhập thất bại.');
  } finally {
    setLoading(null);
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = loginSubmitText;
  }
});

logoutTopBtn?.addEventListener('click', async () => {
  await signOut();
  location.reload();
});

boot();
