// Doanh nghiệp mới: chạy ứng dụng thật với API giả. SHOTS=<thư mục> để lưu ảnh.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const people = [{ id: 'tp', role: 'manager', full_name: 'Trưởng phòng', acc: 'DNG.TP', team: null }, { id: 'a', role: 'staff', full_name: 'Sale A', acc: 'DNG.Nhannt137', team: 2 }, { id: 'c', role: 'ctv', full_name: 'CTV', acc: null }];
const day = n => new Date(Date.now() + 7 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const names = ['CÔNG TY CỔ PHẦN ĐẠI HỌC UEF', 'CÔNG TY TNHH THƯƠNG MẠI VÀ DỊCH VỤ KỸ THUẬT XÂY DỰNG QUANG HUY MIỀN TRUNG', 'CÔNG TY TNHH LOGISTICS CLM VIỆT NAM'];
const make = i => ({ id: i, kind: 'business', ext_id: '03198378' + i, title: names[i % 3] + (i > 3 ? ' ' + i : ''), place: '938/180 Nguyễn Thị Định, Khu Phố 3, Phường Cát Lái, TP Hồ Chí Minh', ward: 'Phường Cát Lái', province: 'Da-Nang', score: i % 3,
  info: { founded: day(i % 6), industry: { name: 'Hoạt động dịch vụ hỗ trợ khác liên quan đến vận tải' }, maps: i % 3 ? { found: true, level: i % 2 ? 'high' : 'addr', name: 'Công ty Cổ phần Tiếp vận Đông Sài Gòn', phone: '+84 905 111 ' + String(i).padStart(3, '0'), category: 'Dịch vụ', address: '938/180 Nguyễn Thị Định', url: 'https://maps.example/' + i } : null },
  owner_id: i <= 4 ? 'a' : null, status: i <= 4 ? 'assigned' : 'new', note: null, care_log: [], care_at: null, care_next: null, created_at: new Date().toISOString() });
(async () => {
  const { createServer } = await import('../node_modules/vite/dist/node/index.js');
  const { carePatch } = await import('../js/growthModel.js');
  const server = await createServer({ server: { host: '127.0.0.1', port: 5296, strictPort: true } }); await server.listen();
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
  try {
    await Promise.all([['tp', 1600], ['tp', 1280], ['tp', 390], ['a', 1600], ['a', 390], ['c', 1440], ['c', 390]].map(async ([who, width]) => {
      const me = people.find(p => p.id === who), items = Array.from({ length: 195 }, (_, i) => make(i + 1)), posts = [], errors = []; let extra = 0; if (who === 'c') for (const i of items.slice(4, 6)) Object.assign(i, { owner_id: 'c', status: 'assigned' });
      const page = await browser.newPage({ viewport: { width, height: 950 } }); page.setDefaultTimeout(8000); page.on('console', m => { if (process.env.DEBUG && m.type() === 'error') console.log(who, width, m.text().slice(0, 300)); }); page.on('pageerror', e => { errors.push(e.message); if (process.env.DEBUG) console.log('pageerror', e.stack.slice(0, 400)); });
      const shot = name => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${who}-${width}-${name}.png` }) : null;
      await page.route('https://**/*', r => r.abort());
      await page.route('**/api/**', r => r.fulfill({ json: {} }));
      await page.route('**/js/auth.js', r => r.fulfill({ contentType: 'application/javascript', body: `export async function getSession(){return {access_token:"t",user:{id:"${who}"}}};export async function fetchMyProfile(){return ${JSON.stringify(me)}};export async function signIn(){};export async function signOut(){};export async function callAdminUsersApi(){return {profiles:[]}}` }));
      await page.route('**/js/api.js', r => r.fulfill({ contentType: 'application/javascript', body: 'import * as data from "/js/mockData.sample.js";export async function fetchDashboardData(){return data}' }));
      if (who !== 'c') await page.route('**/js/app-gate.js', r => r.fulfill({ contentType: 'application/javascript', body: `window.IBB5_CURRENT_PROFILE=${JSON.stringify(me)};document.getElementById("loginScreen").style.display="none";document.getElementById("appShell").style.display="";await import("/js/main.js");` }));
      await page.route('**/api/lead-warehouse?mode=growth*', r => {
        const req = r.request();
        if (req.method() === 'GET') return r.fulfill({ json: who === 'tp' ? { items, people, canAssign: true, isManager: true, me: who, counts: [], daily: null, off: [], waiting: extra } : { items: items.filter(i => i.owner_id === who), people: [me], canAssign: false, isManager: false, me: who, counts: [], daily: null, off: [] } });
        const b = req.postDataJSON(), it = items.find(i => i.id === b.id); posts.push(b);
        if (b.op === 'item') Object.assign(it, { owner_id: b.owner, status: b.owner ? 'assigned' : 'new' });
        if (b.op === 'care') { const p = carePatch(it, b, who); if (p.error) return r.fulfill({ status: 400, json: p }); Object.assign(it, p.patch); }
        if (b.op === 'assign-many') items.filter(i => b.ids.includes(i.id)).forEach(i => Object.assign(i, { owner_id: b.owner, status: 'assigned' }));
        return r.fulfill({ json: { item: it, assigned: b.ids?.length } });
      });
      await page.goto('http://127.0.0.1:5296/#channels/business', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.locator('.bz-table tbody tr').first().waitFor({ timeout: 30000 }).catch(async e => { await shot('fail'); throw Error(e.message + JSON.stringify(errors) + (await page.locator('body').innerText()).slice(0, 500)); });
      await page.addStyleTag({ content: '.se-overlay,.se-dialog{display:none!important}' });
      const tab = name => page.locator('.bz-tabs button', { hasText: name });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'cuộn ngang ' + width);
      assert.equal(await page.evaluate(() => { const t = document.querySelector('.bz-table'); return t.scrollWidth > t.clientWidth + 1; }), false, 'bảng cuộn ngang');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('.bz-table tr button,.bz-table .bz-st')].some(x => x.getBoundingClientRect().right > innerWidth - 8 || (x.matches('.bz-st') && x.getBoundingClientRect().height > 30))), false, 'nút hoặc nhãn bị cắt ' + width);
      await shot('list');
      if (who === 'tp') {
        assert.equal(await page.locator('.bz-table tbody tr').count(), 100); await page.locator('[data-bz-next]').click(); assert.equal(await page.locator('.bz-table tbody tr').count(), 131);   // 130 có di động + 1 đã giao chưa có SĐT; 64 chưa tra không hiện
        await tab('Có SĐT, chưa giao').click(); const count = Number(await tab('Có SĐT, chưa giao').locator('b').textContent()); assert.equal(await page.locator('.bz-table tbody tr').count(), Math.min(100, count));
        await page.locator('[data-bz-pick]').first().click(); await page.locator('[data-bz-pick]').nth(1).click(); await shot('assign');
        await page.locator('[data-bz-bulkowner]').selectOption('a'); await page.locator('[data-bz-bulk]').click(); await page.locator('[data-gr-msg]', { hasText: 'Đã giao 2 DN' }).waitFor();
        // Lọc giao / cập nhật: 4 KH giao sẵn + 2 vừa giao; 1 KH đã có kết quả
        assert.equal(await page.locator('[data-bz-part]').count(), 0);
        items[0].status = 'contacted'; extra = 13726; await page.locator('[data-bz-range]').selectOption('30');
        await page.waitForFunction(() => /Đã cập nhật tình trạng \(1\)/.test(document.querySelector('[data-bz-prog]').textContent));
        for (const [k, want] of [['given', 6], ['free', 125], ['waiting', 5], ['updated', 1], ['due', 0]]) {
          await page.locator('[data-bz-prog]').selectOption(k); assert.ok((await page.locator('[data-bz-prog] option:checked').textContent()).endsWith('(' + want + ')'), k);
          assert.equal(await tab('Tất cả').getAttribute('aria-pressed'), 'true'); assert.equal(Number(await tab('Tất cả').locator('b').textContent()), want, k);
          assert.equal(await page.locator('.bz-table tbody tr:not(:has(.bz-empty))').count(), Math.min(100, want), k); if (k === 'waiting') await shot('progress');
        }
        assert.match(await page.locator('.bz-pop.bz-right summary').textContent(), /131 DN có SĐT/); await page.locator('[data-bz-prog]').selectOption('updated'); await shot('part');
        await page.locator('[data-bz-prog]').selectOption('');
        if (width > 760) {      // ô lọc dưới tiêu đề cột
          const total = async () => Number(await tab('Tất cả').locator('b').textContent()), all = await total(), h = s => page.locator('.bz-hf ' + s);
          await h('[data-bz-h=name]').pressSequentially('dai hoc uef'); await page.waitForFunction(n => +document.querySelector('.bz-tabs b').textContent < n, all);
          const named = await total(); assert.ok(named > 0); assert.ok((await page.locator('.bz-table tbody .bz-name').allTextContents()).every(t => t.includes('ĐẠI HỌC UEF')));
          assert.equal(await page.evaluate(() => document.activeElement.dataset.bzH), 'name'); await h('[data-bz-hclear]').click(); assert.equal(await total(), all); assert.equal(await h('[data-bz-hclear]').count(), 0);
          await h('[data-bz-h=addr]').fill('cat lai'); await h('[data-bz-hclear]').waitFor(); assert.equal(await total(), all); await h('[data-bz-hclear]').click();
          await h('[data-bz-who]').selectOption('none'); assert.equal(await total(), all - 6); assert.equal(await page.locator('.bz-bar [data-bz-who]').first().inputValue(), 'none');
          await h('[data-bz-ph]').selectOption('todo'); await page.locator('[data-bz-part]').waitFor(); assert.match(await page.locator('[data-bz-part]').textContent(), /13\.726 DN, hiện 65 DN/); assert.equal(await total(), 64); assert.ok(await page.locator('.bz-table tbody .bz-phone').count() === 0); assert.ok(await page.locator('.bz-bar [data-bz-lookup]').isEnabled()); await shot('todo'); await h('[data-bz-hclear]').click();
          await h('[data-bz-st]').selectOption('contacted'); assert.equal(await total(), 1); await shot('header'); await h('[data-bz-hclear]').click(); assert.equal(await total(), all);
          assert.equal(await page.evaluate(() => { const t = document.querySelector('.bz-table'); return t.scrollWidth > t.clientWidth + 1; }), false, 'ô lọc làm bảng cuộn ngang');
        }
        await tab('Tất cả').click(); await page.locator('.bz-pop.bz-right summary').click(); await shot('chart'); await page.locator('[data-bz-day]').last().click(); await page.locator('[data-bz-from]').waitFor();
      } else {
        const mine = who === 'a' ? 4 : 2, rowsN = () => page.locator('.bz-table tbody tr:not(:has(.bz-empty))').count(), bar = s => page.locator('.bz-bar ' + s);
        assert.equal(await page.locator('.bz-table tbody tr').count(), mine);
        for (const s of ['[data-bz-owner]', '.bz-bar [data-bz-who]', '[data-bz-bulk]', '[data-bz-pick]', '[data-bz-csv]', '[data-bz-run]']) assert.equal(await page.locator(s).count(), 0, s);
        assert.deepEqual(await page.locator('.nav a[href^="#channels"],.nav a[href="#digitalWorker"]').evaluateAll(a => a.map(x => x.getAttribute('href'))), who === 'a' ? ['#channels/business', '#digitalWorker', '#channels/zalo', '#channels/radar', '#channels/neighbor', '#channels/learn', '#channels/partners'] : ['#digitalWorker', '#channels/zalo', '#channels/radar', '#channels/business', '#channels/neighbor', '#channels/learn', '#channels/partners']);   // từ 26/12/2026 nhân sự được xem Nhân Sự Số
        // Hàng lọc trên cùng: mặc định thấy đủ mọi khách được giao
        assert.equal(await bar('[data-bz-range]').inputValue(), 'all'); assert.equal(await bar('[data-bz-prog] option').count(), 4);
        assert.equal(await bar('[data-bz-place] option').count(), 2); await bar('[data-bz-place]').selectOption('Da-Nang'); assert.equal(await rowsN(), mine); await shot('filters');
        await bar('[data-bz-prog]').selectOption('updated'); assert.equal(await rowsN(), 0); await bar('[data-bz-prog]').selectOption('waiting'); assert.equal(await rowsN(), mine);
        await bar('[data-bz-reset]').click(); assert.equal(await bar('[data-bz-reset]').count(), 0); await bar('[data-bz-range]').selectOption('x');
        const d1 = day(1); await bar('[data-bz-from]').fill(d1); await bar('[data-bz-to]').fill(d1); assert.equal(await rowsN(), items.filter(i => i.owner_id === who && i.info.founded === d1).length); await bar('[data-bz-reset]').click(); assert.equal(await rowsN(), mine);
        await bar('[data-bz-ph]').selectOption('todo'); assert.equal(await rowsN(), items.filter(i => i.owner_id === who && !i.info.maps).length); await bar('[data-bz-reset]').click(); await bar('[data-bz-sort]').selectOption('day'); await bar('[data-bz-sort]').selectOption('care');
        if (width > 760) { await page.locator('.bz-hf [data-bz-st]').selectOption('won'); assert.equal(await page.locator('.bz-table .bz-empty').count(), 1); await shot('header'); await page.locator('[data-bz-hclear]').click(); assert.equal(await page.locator('.bz-hf [data-bz-who]').count(), 0); }
        await page.locator('[data-bz-open]').first().click(); const d = page.locator('.bz-dialog'); await d.locator('[data-bz-save]').click(); await d.getByText('Chọn kết quả liên hệ trước khi lưu.').waitFor();
        await d.locator('[value=callback]').check(); await d.locator('[data-bz-save]').click(); await d.getByText('Chọn ngày giờ gọi lại.').waitFor();
        await d.locator('[name=next]').fill('2026-01-02T09:30'); await d.locator('[name=note]').fill('Đang dùng mạng khác, hết hạn tháng sau'); await shot('dialog');
        await d.locator('[data-bz-save]').click(); await d.waitFor({ state: 'hidden' });
        assert.equal(posts.at(-1).next, '2026-01-02T09:30:00+07:00'); await page.getByText('1 khách đến hẹn gọi lại').waitFor();
        assert.match(await page.locator('.bz-table tbody tr').first().innerText(), /Đến hẹn: 09:30 02\/01[\s\S]*Đang dùng mạng khác/);
        await tab('Hẹn gọi lại').click(); assert.equal(await page.locator('.bz-table tbody tr').count(), 1); await page.locator('[data-bz-open]').click(); await page.locator('.bz-dialog').getByText('Lịch sử cập nhật (1)').waitFor(); await shot('history'); await page.locator('[data-bz-close]').click();
      }
      assert.deepEqual(errors, []); await page.close();
    }));
    console.log('PASS: TP giao việc, sale chỉ thấy KH của mình và cập nhật tình trạng, CTV dùng như nhân viên, không cuộn ngang');
  } finally { await browser.close(); await server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
