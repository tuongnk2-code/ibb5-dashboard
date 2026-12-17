// Các hàm này được tiêm vào trang Google Maps bằng chrome.scripting.executeScript.
// Mỗi hàm phải tự chứa đủ mọi thứ nó cần (không dùng biến bên ngoài).
// Tất cả đều chạy ĐỒNG BỘ, không dùng setTimeout trong trang: việc chờ đợi do service worker
// đảm nhiệm, nhờ vậy tab nằm phía sau (bị Chrome làm chậm hẹn giờ) vẫn quét bình thường.

// Tình trạng trang hiện tại sau khi mở một trang tìm kiếm.
export function pageState() {
  const bodyText = (document.body ? document.body.innerText : '').slice(0, 2000).toLowerCase();
  const blocked = location.pathname.startsWith('/sorry') ||
    !!document.querySelector('#captcha-form, iframe[src*="recaptcha"]') ||
    bodyText.includes('unusual traffic') || bodyText.includes('lưu lượng truy cập bất thường');
  const feed = document.querySelector('div[role="feed"]');
  const h1 = document.querySelector('h1.DUwDvf');
  const mainText = (document.querySelector('div[role="main"]')?.innerText || '').toLowerCase();
  return {
    blocked,
    feed: !!feed,
    single: !feed && h1 && h1.textContent.trim() ? h1.textContent.trim() : null,
    noResult: mainText.includes('không tìm thấy') || mainText.includes("can't find") || mainText.includes('không có kết quả'),
    url: location.href,
  };
}

// Cuộn danh sách một nhịp. Trả về số kết quả đang có và đã tới cuối danh sách chưa.
export function scrollStep() {
  const t = (document.body ? document.body.innerText : '').slice(0, 2000).toLowerCase();
  if (location.pathname.startsWith('/sorry') || t.includes('unusual traffic') || t.includes('lưu lượng truy cập bất thường')) {
    return { blocked: true };
  }
  const feed = document.querySelector('div[role="feed"]');
  if (!feed) return { count: 0, ended: true };
  const anchors = feed.querySelectorAll('a.hfpxzc');
  const tail = (feed.lastElementChild?.innerText || '').toLowerCase();
  const ended = !!feed.querySelector('span.HlvSq') ||
    tail.includes('đã xem hết danh sách') || tail.includes('reached the end of the list');
  // khung "đang tải" (ô xám nhấp nháy) ở cuối danh sách
  const loading = !!feed.querySelector('.lXJj5c') || !!feed.querySelector('[role="progressbar"]');
  if (!ended) {
    feed.scrollTop = feed.scrollHeight;
    feed.dispatchEvent(new Event('scroll'));
  }
  return { count: anchors.length, ended, loading, visible: document.visibilityState === 'visible' };
}

// Lấy toàn bộ kết quả đang có trong danh sách.
export function listItems() {
  const feed = document.querySelector('div[role="feed"]') || document;
  const items = [];
  const seen = new Set();
  for (const a of feed.querySelectorAll('a.hfpxzc')) {
    const href = a.href;
    if (!href || seen.has(href)) continue;
    seen.add(href);
    const card = a.closest('.Nv2PK') || a.parentElement;
    const text = card ? card.innerText : '';
    items.push({ name: a.getAttribute('aria-label') || '', href, card: text, ad: /được tài trợ|sponsored/i.test(text) });
  }
  const mainText = (document.querySelector('div[role="main"]')?.innerText || '').toLowerCase();
  const limited = mainText.includes('chế độ bị hạn chế') || mainText.includes('limited view');
  return { items, limited };
}

// Bấm vào một địa điểm trong danh sách đang mở.
export function clickPlace(href) {
  const id = (decodeURIComponent(href).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1];
  const anchors = [...document.querySelectorAll('a.hfpxzc')];
  const a = anchors.find(x => x.href === href) || (id && anchors.find(x => decodeURIComponent(x.href).includes(id)));
  if (!a) return { needNav: true };
  a.scrollIntoView({ block: 'center' });
  a.click();
  return { clicked: true };
}

// Đọc khung chi tiết địa điểm nếu đã hiện ra đúng địa điểm cần đọc.
// mode 'click': vừa bấm trong danh sách; mode 'read': trang đã mở thẳng địa điểm.
export function readPlace(name, href, mode, elapsed, prevName) {
  const clean = (s) => String(s || '').replace(/[-]/g, '').replace(/\s+/g, ' ').trim();
  const nrm = (s) => clean(s).toLowerCase();
  const t = (document.body ? document.body.innerText : '').slice(0, 2000).toLowerCase();
  if (location.pathname.startsWith('/sorry') || t.includes('unusual traffic') || t.includes('lưu lượng truy cập bất thường')) {
    return { blocked: true };
  }
  const all = document.querySelectorAll('h1.DUwDvf');
  const h1 = all.length ? all[all.length - 1] : null;
  if (!h1 || !h1.textContent.trim()) return { ready: false };
  const id = (decodeURIComponent(href).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i) || [])[1];
  const urlOk = id && decodeURIComponent(location.href).includes(id);
  const nameOk = nrm(h1.textContent) === nrm(name);
  // Chỉ đọc khi khung chi tiết chắc chắn là của ĐÚNG địa điểm này:
  // - đường dẫn trang đã đổi sang đúng mã địa điểm, và
  // - tên trên khung trùng tên trong danh sách (hoặc đã đổi khác tên địa điểm vừa đọc trước đó).
  let ok;
  if (id) ok = urlOk && (nameOk || (elapsed > 3000 && nrm(h1.textContent) !== nrm(prevName || '')));
  else ok = nameOk || mode === 'read';
  if (!ok) return { ready: false };

  const main = h1.closest('div[role="main"]') || document;
  const q = (s) => main.querySelector(s);
  const addrBtn = q('button[data-item-id="address"]');
  // chờ khối địa chỉ hiện ra, tối đa ~4 giây (một số địa điểm không có địa chỉ)
  if (!addrBtn && elapsed < 4000) return { ready: false };
  const phoneBtn = q('button[data-item-id^="phone:tel:"]');
  const head = clean(main.innerText).slice(0, 900).toLowerCase();
  let status = 'Đang hoạt động';
  if (/đóng cửa vĩnh viễn|permanently closed/.test(head)) status = 'Đóng cửa vĩnh viễn';
  else if (/tạm thời đóng cửa|tạm đóng cửa|temporarily closed/.test(head)) status = 'Tạm thời đóng cửa';
  else if (/có thể đã đóng cửa|may be (permanently )?closed/.test(head)) status = 'Đang hoạt động (Google nghi đã đóng cửa)';
  return {
    ready: true,
    data: {
      name: clean(h1.textContent),
      category: clean(q('button.DkEaL')?.textContent) || clean(q('[jsaction*="category"]')?.textContent),
      address: clean(addrBtn?.querySelector('.Io6YTe')?.textContent) ||
        clean((addrBtn?.getAttribute('aria-label') || '').replace(/^(Địa chỉ|Address):\s*/i, '')),
      phone: clean(phoneBtn?.querySelector('.Io6YTe')?.textContent) ||
        (phoneBtn?.getAttribute('data-item-id') || '').replace('phone:tel:', ''),
      status,
    },
  };
}
