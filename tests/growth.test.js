import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRss, newsSignal, parseBusinessList, parseIndustry, businessPriority, learnStats, wilson, clusterCells, cleanPhone } from '../js/growthModel.js';
import { leadCampaignId } from '../api/_growth.js';

test('Radar: đọc tin và chỉ giữ tin khu dân cư mới ở Đà Nẵng', () => {
  const xml = `<rss><channel><item><title>Đà Nẵng bàn giao 320 lô đất tái định cư Hòa Liên - Báo Đà Nẵng</title><link>https://example.vn/a</link><pubDate>Tue, 15 Dec 2026 02:00:00 GMT</pubDate><source url="x">Báo Đà Nẵng</source></item>
  <item><title>Hà Nội lên kế hoạch nhà tái định cư - Mekong</title><link>https://example.vn/b</link><source>Mekong</source></item></channel></rss>`;
  const items = parseRss(xml);
  assert.equal(items[0].title, 'Đà Nẵng bàn giao 320 lô đất tái định cư Hòa Liên');
  const s = newsSignal(items[0]);
  assert.ok(s.score >= 5); assert.equal(s.qty, '320 lô'); assert.ok(s.tags.includes('Tái định cư'));
  assert.equal(newsSignal(items[1]), null);
});

test('Săn doanh nghiệp mới: đọc danh sách công khai và ưu tiên ngành cần mạng', () => {
  const html = `<h3 class="company-name"><a href="https://infodoanhnghiep.com/thong-tin/Cong-Ty-TNHH-Pallet-Beer-69076.html" title="CÔNG TY TNHH PALLET BEER">CÔNG TY TNHH PALLET BEER</a></h3>
   <div>Đà Nẵng</div><div>16/12/2026</div><div>Mã số thuế: 0402369076</div><div>Địa chỉ: Số 12 Nguyễn Sinh Sắc, Phường Hòa Khánh, TP Đà Nẵng</div><span>ĐN</span><h3 class="x">`;
  const [b] = parseBusinessList(html);
  assert.equal(b.mst, '0402369076'); assert.equal(b.founded, '2026-12-16'); assert.equal(b.ward, 'Phường Hòa Khánh');
  b.industry = parseIndustry('<td>5610</td><td>Nhà hàng và các dịch vụ ăn uống phục vụ lưu động (Ngành chính)</td>');
  assert.equal(b.industry.code, '5610');
  assert.equal(businessPriority(b), 2);
});

test('Chiến dịch tự học: mẫu nhiều tin ổn định thắng mẫu ít tin may mắn', () => {
  assert.ok(wilson(1, 3) < wilson(40, 200));
  const camps = [
    { id: 'a1', template_name: 'Mẫu A', sent_success: 200, started_at: '2026-12-01T02:00:00Z', owner_id: 'x', tool: 'chot_care' },
    { id: 'b1', template_name: 'Mẫu B', sent_success: 6, started_at: '2026-12-01T09:00:00Z', owner_id: 'y', tool: 'chot_care' },
  ];
  const rep = new Map([['a1', { replies: 40, positive: 6, won: 2 }], ['b1', { replies: 3, positive: 0, won: 0 }]]);
  const r = learnStats(camps, rep);
  assert.equal(r.winner.key, 'Mẫu A'); assert.equal(r.challenger.key, 'Mẫu B'); assert.equal(r.bestSlot.key, '9–11h');
});

test('Gom ô vệ tinh thành khu, mã chiến dịch khách giới thiệu đúng định dạng', () => {
  const cl = clusterCells([{ lat: 15.9, lng: 108.2, change: 0.8 }, { lat: 15.9018, lng: 108.2, change: 0.6 }, { lat: 16.05, lng: 108.22, change: 0.5 }]);
  assert.equal(cl.length, 2); assert.equal(cl[0].cells.length, 2); assert.equal(cl[0].ha, 8);
  assert.match(leadCampaignId('3f2a9c10-aaaa', Date.parse('2026-12-18T03:00:00Z')), /^gt-202612[0-9]{6}$/);
  assert.equal(cleanPhone('+84 905 123 456'), '0905123456'); assert.equal(cleanPhone('0236 123'), '');
});

test('Tra Maps: lấy tên thương mại và chỉ nhận địa điểm khớp tên', async () => {
  const { coreName, mapsMatch } = await import('../js/growthModel.js');
  assert.equal(coreName('CÔNG TY TNHH PALLET BEER'), 'pallet beer');
  assert.equal(coreName('CÔNG TY TNHH THƯƠNG MẠI DỊCH VỤ ĐIỆN LẠNH ĐĂNG KHOA'), 'điện lạnh đăng khoa');
  assert.equal(coreName('CÔNG TY TNHH 1 THÀNH VIÊN TEX.TURE'), 'tex ture');
  assert.equal(mapsMatch({ title: 'CÔNG TY TNHH THƯƠNG MẠI NGUYÊN YÊN', ward: 'Phường Hòa Cường', place: 'x' }, { name: 'Yến Nguyễn', address: '356 Lê Duẩn, Thanh Khê, Đà Nẵng' }).level, 'none');
  assert.equal(mapsMatch({ title: 'CÔNG TY TNHH HOÀ PHÁT', ward: 'Phường Hải Châu', place: 'x' }, { name: 'Hòa Phát Store', address: 'Hải Châu, Đà Nẵng' }).level, 'high');
  const it = { title: 'CÔNG TY TNHH PALLET BEER', ward: 'Phường Hòa Khánh', place: 'Số 12 Nguyễn Sinh Sắc, Phường Hòa Khánh, TP Đà Nẵng' };
  assert.equal(mapsMatch(it, { name: 'Pallet Beer', address: '12 Nguyễn Sinh Sắc, Hoà Khánh Bắc, Liên Chiểu, Đà Nẵng' }).level, 'high');
  assert.equal(mapsMatch(it, { name: 'Pallet Beer Club', address: 'Hải Châu, Đà Nẵng' }).level, 'none');   // đúng tên, khác khu vực → không nhận
  assert.equal(mapsMatch(it, { name: 'Beer Club', address: 'Sơn Trà, Đà Nẵng' }).level, 'none');
  assert.equal(mapsMatch({ title: 'CÔNG TY TNHH ANCIENT PALM VILLAS & SPA', ward: 'Phường Hội An Đông', place: '252 Cửa Đại, Phường Hội An Đông' }, { name: 'Hoi An Ancient House Resort & Spa', address: '377 Cửa Đại, Hội An, Quảng Nam' }).level, 'none');
  assert.equal(mapsMatch(it, { name: 'Pallet Beer Station', address: '68A Bùi Thiện Ngộ, Nam Nha Trang, Khánh Hòa' }).level, 'none');
});

test('Tra Maps: lưu kết quả GM Scanner, địa điểm không khớp ghi "không thấy"', async () => {
  const { growthLookupResult } = await import('../api/_growth.js');
  const rows = [{ id: 1, title: 'CÔNG TY TNHH PALLET BEER', ward: 'Phường Hòa Khánh', place: 'Số 12 Nguyễn Sinh Sắc, Phường Hòa Khánh', info: { founded: '2026-12-16' } },
    { id: 2, title: 'CÔNG TY CỔ PHẦN LCT GAMES', ward: 'Phường Cẩm Lệ', place: 'Tổ 31', info: {} }];
  const saved = {};
  const admin = { from: () => { const o = { _id: null, select: () => o, eq: (k, v) => { if (k === 'id') o._id = v; return o; }, in: () => Promise.resolve({ data: rows }), update: p => { o._p = p; return o; }, then: r => { if (o._p) saved[o._id] = o._p; r({ data: null }); } }; return o; } };
  const r = await growthLookupResult(admin, 'pid', { results: [{ id: 1, place: { name: 'Pallet Beer', address: '12 Nguyễn Sinh Sắc, Hòa Khánh, Đà Nẵng', phone: '0905 123 456', category: 'Quán bia' } }, { id: 2, place: { name: 'Quán Nhậu Cẩm Lệ', address: 'Cẩm Lệ, Đà Nẵng' } }] });
  assert.equal(r.found, 1);
  assert.equal(saved[1].info.maps.phone, '0905 123 456'); assert.equal(saved[1].info.founded, '2026-12-16');
  assert.equal(saved[2].info.maps.found, false);
});

// Cơ sở dữ liệu giả trong bộ nhớ (đủ cho các truy vấn của lịch quét)
function memDb(tables) {
  const get = (o, k) => k.includes('->>') ? (v => v == null ? null : String(v))(k.split(/->>?/).reduce((v, p) => v?.[p], o)) : k.includes('->') ? k.split('->').reduce((v, p) => v?.[p], o) : o[k];
  return { tables, rpc: async () => ({ data: [] }), from(name) {
    const T = (tables[name] ||= []); let rows = null, f = [], op = 'select', payload, lim = Infinity, single = false;
    const q = {
      select() { return q; }, order(k, o = {}) { (q._ord ||= []).push([k, o.ascending === false ? -1 : 1]); return q; }, limit(n) { lim = n; return q; },
      eq(k, v) { f.push(r => get(r, k) === v); return q; }, in(k, vs) { f.push(r => vs.includes(get(r, k))); return q; },
      is(k, v) { f.push(r => (get(r, k) ?? null) === v); return q; }, not(k, o, v) { if (o === 'is') f.push(r => (get(r, k) ?? null) !== v); else if (o === 'in') f.push(r => !v.slice(1, -1).split(',').includes(get(r, k))); else f.push(r => !String(get(r, k) ?? '').startsWith(v.replace('%', ''))); return q; },
      lt(k, v) { f.push(r => get(r, k) != null && String(get(r, k)) < v); return q; },
      gte(k, v) { f.push(r => String(get(r, k) ?? '') >= v); return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; },
      insert(p) { op = 'insert'; payload = [].concat(p); return q; }, update(p) { op = 'update'; payload = p; return q; },
      upsert(p, o = {}) { op = 'upsert'; payload = [].concat(p); q._on = (o.onConflict || 'id').split(','); q._ign = o.ignoreDuplicates; return q; },
      then(res) {
        if (op === 'insert') { payload.forEach(p => T.push({ id: T.length + 1, ...p })); return res({ data: payload }); }
        if (op === 'upsert') { for (const p of payload) { const ex = T.find(r => q._on.every(k => r[k] === p[k])); if (ex) { if (!q._ign) Object.assign(ex, p); } else T.push({ id: T.length + 1, ...p }); } return res({ data: payload }); }
        rows = T.filter(r => f.every(fn => fn(r)));
        if (op === 'update') { rows.forEach(r => Object.assign(r, payload)); return res({ data: single ? rows[0] : rows }); }
        if (q._ord) rows = [...rows].sort((a, b) => { for (const [k, d] of q._ord) { const x = get(a, k), y = get(b, k); if (x === y) continue; if (x == null) return 1; if (y == null) return -1; return x < y ? -d : d; } return 0; });
        rows = rows.slice(0, lim); return res({ data: single ? rows[0] ?? null : rows, count: rows.length });
      } };
    return q;
  } };
}

test('Lịch quét: chưa tới 8h không làm gì; 8h quét các tỉnh Miền Trung, đợi máy TP rồi gửi tra Maps', async () => {
  const { growthTick } = await import('../api/_growth.js');
  const { provincesOfSlot } = await import('../js/growthProvinces.js');
  let mst = 4101700000;
  const page = slug => `<div class="company-item"><h3 class="company-name"><a href="https://infodoanhnghiep.com/thong-tin/Cty-${slug}.html" title="x">CÔNG TY TNHH ABC ${slug}</a></h3><p class="description"><i></i> ${slug} <i class="icon-clock-o"></i> ${new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/')}</p><p>Mã số thuế: ${++mst}</p><p>Địa chỉ: 1 Lê Lợi, Phường X, ${slug}</p></div><!-- /.company-item -->`;
  const fetched = [];
  const fetcher = async url => { fetched.push(url); const slug = url.split('/')[3]; return { text: async () => url.includes('trang-') || url.includes('thong-tin') ? '' : page(slug) }; };
  const db = memDb({ profiles: [{ id: 'tp', role: 'manager' }], zm_devices: [], zm_commands: [], growth_items: [], growth_settings: [] });
  const at = h => Date.parse(new Date().toISOString().slice(0, 10) + `T${String(h).padStart(2, '0')}:05:00+07:00`);
  assert.deepEqual((await growthTick(db, { now: at(7), fetcher })).steps, []);
  const r = await growthTick(db, { now: at(8), fetcher, budget: 1e9 });
  const mt = provincesOfSlot('08');
  assert.equal(mt.length, 11);
  assert.ok(mt.every(p => fetched.some(u => u === `https://infodoanhnghiep.com/${p.slug}/`)));
  assert.ok(!fetched.some(u => u.includes('/Ha-Noi/')));                       // tỉnh ca 14h chưa quét
  assert.match(r.steps[0], /đợi máy TP/);
  // máy TP mở lên → lượt sau gửi lệnh tra Maps đúng tỉnh
  db.tables.zm_devices.push({ id: 'd1', profile_id: 'tp', last_seen: new Date().toISOString(), version: '3.6.0', name: 'GM Scanner', revoked_at: null });
  db.tables.growth_items.forEach(i => { i.published_at = new Date().toISOString(); });
  const r2 = await growthTick(db, { now: at(9), fetcher });
  assert.match(r2.steps[0], /đã gửi \d+ DN/);
  const cmd = db.tables.zm_commands[0];
  assert.equal(cmd.type, 'lookup');
  const gl = cmd.args.items.find(i => i.q.endsWith('1 Lê Lợi, Phường X, Gia-Lai'));
  assert.ok(gl && Array.isArray(gl.center));
  assert.deepEqual(gl.addr, { no: '1', street: 'le loi' });
});

test('Tra Maps: nhận theo địa chỉ khi biển hiệu khác tên; loại đơn vị chỉ giống một phần tên', async () => {
  const { mapsMatch, houseAddr } = await import('../js/growthModel.js');
  const m = (title, place, ward, name, address, province = 'Da-Nang', status) => mapsMatch({ title, place, ward, province }, { name, address, status }).level;
  assert.deepEqual(houseAddr('Số nhà 158, đường 3/2, Thôn Xuân Giang 1'), { no: '158', street: '3/2' });
  assert.deepEqual(houseAddr('Tầng 2, 381 Trần Hưng Đạo, Phường An Hải'), { no: '381', street: 'tran hung dao' });
  assert.deepEqual(houseAddr('62 Đ. Chi Lăng, Phú Xuân'), { no: '62', street: 'chi lang' });
  assert.deepEqual(houseAddr('Số 196, Đường Trần Phú, Phường Trường Vinh'), houseAddr('196, Trần Phú/206 Đường Lê Mao, Trường Vinh'));
  assert.equal(houseAddr('Thửa đất số 24, tờ bản đồ số 4, thôn Túy Loan'), null);
  const yk = ['CÔNG TY TNHH Y KHOA AN BÌNH', '233 Duy Tân, Phường Quảng Phú, TP Đà Nẵng', 'Phường Quảng Phú', 'Phòng khám đa khoa - Nhà thuốc Thái Bình'];
  assert.equal(m(...yk, '233 Duy Tân, Quảng Phú, Đà Nẵng, Việt Nam'), 'addr');
  assert.equal(m(...yk, '23 Duy Tân, Quảng Phú, Đà Nẵng, Việt Nam'), 'none');
  assert.equal(m(...yk, '233 Duy Tân, Hòa Cường, Đà Nẵng, Việt Nam'), 'none');
  assert.equal(m(...yk, '233 Duy Tân, Quảng Phú, Đà Nẵng, Việt Nam', 'Da-Nang', 'Đóng cửa vĩnh viễn'), 'none');
  // các ca ghép nhầm thật ngày 19/12
  assert.equal(m('DOANH NGHIỆP TƯ NHÂN NHÀ MÁY TÔN TRƯỜNG THỊNH', 'Thửa đất số 24, tờ bản đồ số 4', 'Xã Hòa Vang', 'Nhà Máy Cán Tôn Thép - Xà Gồ Trường Thịnh 1', 'V7J3+G7C, Trần Nhân Tông, Điện Bàn, Đà Nẵng, Việt Nam'), 'none');
  assert.equal(m('CÔNG TY TNHH THƯƠNG MẠI DỊCH VỤ ĐIỆN LẠNH ĐĂNG KHOA', '19 Nguyễn Hoàng, Phường Tam Kỳ', 'Phường Tam Kỳ', 'Cơ điện lạnh Tuấn Khoa', 'X4WP+HPG, Quảng Xương, Hòa Vang, Đà Nẵng, Việt Nam'), 'none');
  assert.equal(m('CÔNG TY TNHH DỊCH VỤ TƯ VẤN KẾ TOÁN THUẾ BVM', 'Tầng trệt B1', 'Phường Bắc Nha Trang', 'KẾ TOÁN THUẾ VIỆT AN', '57 Điện Biên Phủ, Ba Làng, Bắc Nha Trang, Khánh Hòa 57134, Việt Nam', 'Khanh-Hoa'), 'none');
  assert.equal(m('CÔNG TY TNHH ĐẦU TƯ THƯƠNG MẠI VÀ SẢN XUẤT HẢI ĐĂNG', 'Thôn Gia Đại', 'Xã Quảng Ngọc', 'Hải Đăng Hotel', '1176 Đ. Quang Trung, Quảng Phú, Thanh Hóa, Việt Nam', 'Thanh-Hoa'), 'none');
  assert.equal(m('CÔNG TY TNHH SẢN XUẤT DỆT MAY APEX', 'Xóm Thành Lộc', 'Xã Nghĩa Lộc', 'CÔNG TY TNHH SẢN XUẤT DỆT MAY APEX', 'Xóm Thành Lộc, Nghĩa Lộc, Nghệ An, Việt Nam', 'Nghe-An'), 'high');
});

test('channelStates: nhãn BẬT/TẮT theo hoạt động thật, không theo công tắc ẩn cũ', async () => {
  const { channelStates } = await import('../js/growthModel.js');
  // tình huống thật 19/12/2026: TP + Bách đang nối Chốt Care và có chiến dịch; Hòa chọn Top Zalo nhưng chưa có máy đồng bộ
  const office = { desks: [{ device: { online: true, tool: 'chot_care' } }, { device: { online: true, tool: 'chot_care' } }, { device: { online: true, tool: 'top_zalo' }, watch: null }, { device: null }],
    campaigns: [{ tool: 'chot_care', source: 'maps' }] };
  const s = channelStates(['chotcare'], office, {});
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.on])), { business: true, radar: true, partners: true, maps: true, import: false, chotcare: true, topzalo: false });
  assert.deepEqual([s.maps.note, s.import.note, s.chotcare.note, s.topzalo.note], ['3 máy sẵn sàng', 'đang tắt', '2 máy sẵn sàng', 'đang tắt']);   // chữ dưới trạm 3D khớp nhãn
  assert.deepEqual([channelStates([], {}, {}, { topzalo: 1 }).topzalo.on, channelStates([], {}, {}, { topzalo: 1 }).topzalo.note], [true, '1 người đang gửi']);
  assert.equal('hidden' in s.chotcare, false);   // trạm luôn hiện, kể cả khi công tắc ẩn cũ còn lưu
  assert.equal(channelStates(['radar'], office).radar.on, false);
  assert.equal(channelStates([], { desks: [{ watch: { online: true } }] }).topzalo.on, true);
  assert.equal(channelStates([], {}).maps.on, false);
});

test('radarTick: tự lấy tin khi quá 6 giờ; bỏ qua khi còn mới hoặc TP đã tắt kênh', async () => {
  const { radarTick } = await import('../api/_growth.js');
  const run = async (hoursAgo, off = []) => {
    const saved = []; let fetched = 0;
    const admin = { from: () => ({
      select: () => ({ eq: (c, key) => ({ maybeSingle: async () => ({ data: { value: key === 'growth_channels' ? { off } : { at: new Date(Date.now() - hoursAgo * 3600e3).toISOString() } } }) }) }),
      upsert: async row => { saved.push(row); return { data: null, error: null }; } }) };
    const r = await radarTick(admin, async () => { fetched++; return new Response('<rss><channel></channel></rss>'); });
    return { r, fetched, marked: saved.some(x => x.key === 'growth_refresh_news') };
  };
  const due = await run(7); assert.equal(due.r.found, 0); assert.ok(due.fetched > 0); assert.equal(due.marked, true);
  assert.deepEqual(await run(2), { r: { skip: 'fresh' }, fetched: 0, marked: false });
  assert.deepEqual(await run(7, ['radar']), { r: { skip: 'off' }, fetched: 0, marked: false });
});

test('Radar: tên khu chỉ lấy tên riêng, không dính số tiền hay cả câu', async () => {
  const { newsPlace } = await import('../js/growthModel.js');
  for (const [title, want] of [
    ['Khu đô thị 19.000 tỷ ở Đà Nẵng có lịch đấu thầu quốc tế', ''],
    ['Dự án nhà ở xã hội hơn 1.000 tỷ đồng tại Đà Nẵng được yêu cầu rà soát giá', ''],
    ['Đà Nẵng nêu giải pháp xử lý các khu đô thị không đầu tư hạ tầng xã hội', ''],
    ['Mời gọi đầu tư khu đô thị Hòa Vang gần 18.923 tỷ đồng', 'khu đô thị Hòa Vang'],
    ['Đà Nẵng tìm nhà đầu tư khu đô thị hơn 18.900 tỉ đồng tại Hòa Vang', 'Hòa Vang'],
    ['Dự án Khu dân cư Xuân Thiều được Đà Nẵng tháo gỡ vướng mắc', 'Khu dân cư Xuân Thiều'],
    ['Đà Nẵng mở rộng Khu dân cư số 2 tại Quế Sơn', 'Khu dân cư số 2 tại Quế Sơn'],
    ['Đà Nẵng hé lộ giá bán 849 căn nhà ở xã hội tại Khu dân cư Nam cầu Cẩm Lệ', 'Khu dân cư Nam cầu Cẩm Lệ'],
    ['Đà Nẵng bàn giao 320 lô đất tái định cư Hòa Liên', 'tái định cư Hòa Liên'],
    ['Ngày 01/12/2026, đấu giá quyền sử dụng đất tại xã Chiên Đàn, TP Đà Nẵng', 'xã Chiên Đàn'],
  ]) assert.equal(newsPlace(title), want, title);
});

test('Quét DN: lượt trước dở dang thì đọc tiếp qua trang đã có; nguồn chặn 429 thì đọc lại, không ghi là 0 DN', async () => {
  const { refreshBusinesses, growthTick, fillIndustry } = await import('../api/_growth.js');
  const vn = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10).split('-').reverse().join('/');
  const item = (m, d) => `<h3 class="company-name"><a href="https://infodoanhnghiep.com/thong-tin/C-${m}.html" title="x">CÔNG TY TNHH SỐ ${m}</a></h3><p>${d == null ? '' : vn(d)}</p><p>Mã số thuế: ${m}</p><p>Địa chỉ: 1 Lê Lợi, Phường X, Hà Nội</p></div><!-- /.company-item -->`;
  const pages = { 1: [['0100000001', 1], ['0100000002', null]], 2: [['0100000003', 2]], 3: [['0100000004', 3]], 4: [['0100000005', 20]], 5: [['0100000006', 25]] };
  let block = 0; const read = [];
  const fetcher = async url => { if (block) return { status: 429, text: async () => '' }; if (url.includes('thong-tin')) return { status: 200, text: async () => '4711 Bán lẻ (Ngành chính)' }; const p = +(url.match(/trang-(\d+)/) || [0, 1])[1]; read.push(p); return { status: 200, text: async () => (pages[p] || []).map(x => item(...x)).join('') }; };
  const db = memDb({ profiles: [], zm_devices: [], growth_settings: [], growth_items: [{ id: 1, kind: 'business', ext_id: '0100000001', info: { industry: {}, branch: false } }, { id: 2, kind: 'business', ext_id: '0100000002', info: { industry: {}, branch: false } }] });
  assert.equal(await refreshBusinesses(db, fetcher, { province: 'Ha-Noi' }), 3);           // trang 1 đã có đủ nhưng chưa từng đọc trọn → vẫn đọc tiếp
  assert.deepEqual(read.splice(0), [1, 2, 3, 4]);                                          // dừng khi hết DN trong 7 ngày
  assert.equal(await refreshBusinesses(db, fetcher, { province: 'Ha-Noi' }), 0);
  assert.deepEqual(read.splice(0), [1]);                                                   // đã đọc trọn → chỉ đọc trang đầu
  pages[1].unshift(['0100000009', null]);
  assert.equal(await refreshBusinesses(db, fetcher, { province: 'Ha-Noi' }), 1);
  assert.ok(db.tables.growth_items.find(i => i.ext_id === '0100000009').published_at);      // không có ngày thành lập vẫn hiện và được tra
  assert.equal(await fillIndustry(db, ['Ha-Noi'], fetcher), true);
  assert.equal(db.tables.growth_items.find(i => i.ext_id === '0100000009').info.industry.code, '4711');
  block = 1;
  await assert.rejects(refreshBusinesses(db, fetcher, { province: 'Ha-Noi' }), /429/);
  const now = Date.parse(new Date().toISOString().slice(0, 10) + 'T08:05:00+07:00');
  await growthTick(db, { now, fetcher });
  const st = db.tables.growth_settings.find(r => r.key === 'growth_daily').value.slots['08'];
  assert.equal(st.queue.length, 11); assert.equal(st.crawled, undefined);
});

test('Tra Maps: cao ốc nhiều công ty chung số nhà → không lấy SĐT của tòa nhà', async () => {
  const { mapsMatch } = await import('../js/growthModel.js');
  const it = { title: 'CÔNG TY TNHH DDT GLOBAL', place: 'Tầng 46, Tòa nhà Bitexco Financial Tower, số 2 Hải Triều, Phường Sài Gòn, TP Hồ Chí Minh', ward: 'Phường Sài Gòn', province: 'TP-Ho-Chi-Minh' };
  assert.equal(mapsMatch(it, { name: 'Bitexco Financial Tower', address: '2 Đ. Hải Triều, Sài Gòn, Hồ Chí Minh 700000' }).level, 'none');
  assert.equal(mapsMatch(it, { name: 'DDT Global', address: '2 Đ. Hải Triều, Sài Gòn, Hồ Chí Minh 700000' }).level, 'high');
});

test('Tra bù Maps: chỉ chạy khi ca trong ngày đã xong, gồm DN quá 7 ngày, nhường máy đang quét, bỏ chi nhánh', async () => {
  const { growthTick } = await import('../api/_growth.js');
  const day = new Date().toISOString().slice(0, 10), now = Date.parse(day + 'T09:05:00+07:00'), old = new Date(Date.now() - 20 * 864e5).toISOString();
  const biz = (id, info) => ({ id, kind: 'business', title: 'DN ' + id, place: '1 Lê Lợi', province: 'Ha-Noi', published_at: old, info: { branch: false, ...info } });
  const make = (looked, status) => memDb({ profiles: [{ id: 'tp', role: 'manager' }], zm_commands: [], zm_devices: [{ id: 'd', profile_id: 'tp', last_seen: new Date().toISOString(), version: '3.9.8', name: 'GM', revoked_at: null, status: { status } }],
    growth_items: [biz(1), biz(2, { maps: { found: false } }), biz(3, { branch: true }), biz(4)], growth_settings: [{ key: 'growth_daily', value: { date: day, slots: { '08': { queue: [], found: {}, crawled: 'x', detail: 'x', started: new Date(now).toISOString(), ...(looked ? { looked: 'x' } : {}) } } } }] });
  const daily = db => db.tables.growth_settings.find(r => r.key === 'growth_daily').value, fetcher = async () => ({ status: 200, text: async () => '' });
  const a = make(true, 'stopped'); await growthTick(a, { now, fetcher });
  assert.deepEqual(a.tables.zm_commands.map(c => c.args.items.map(i => i.id)), [[1, 4]]); assert.equal(a.tables.zm_commands[0].args.auto, true); assert.equal(daily(a).backlog.left, 2);
  Object.assign(a.tables.zm_commands[0], { status: 'queued', created_at: new Date().toISOString() }); await growthTick(a, { now, fetcher });
  assert.equal(a.tables.zm_commands.length, 1); assert.equal(daily(a).backlog.wait, 'busy');       // lượt trước chưa xong thì không gửi chồng
  const b = make(true, 'running'); await growthTick(b, { now, fetcher }); assert.equal(b.tables.zm_commands.length, 0); assert.equal(daily(b).backlog.wait, 'busy');
  const c = make(false, 'stopped'); c.tables.zm_devices = []; await growthTick(c, { now, fetcher }); assert.equal(daily(c).slots['08'].looked, undefined); assert.equal(daily(c).backlog, undefined);
});

test('Bật máy trước 08:00: tra bù ngay từ ngày gần nhất đến ngày xa nhất, không quét nguồn sớm', async () => {
  const { growthTick } = await import('../api/_growth.js');
  const day = new Date().toISOString().slice(0, 10), now = Date.parse(day + 'T06:30:00+07:00'), at = d => new Date(Date.now() - d * 864e5).toISOString();
  const biz = (id, province, d) => ({ id, kind: 'business', title: 'DN ' + id, place: '1 Lê Lợi', province, published_at: at(d), info: { branch: false } });
  const make = (seen, items, status = 'stopped') => memDb({ profiles: [{ id: 'tp', role: 'manager' }], zm_commands: [], zm_devices: [{ id: 'd', profile_id: 'tp', last_seen: seen, version: '3.9.8', name: 'GM', revoked_at: null, status: { status } }],
    growth_items: items, growth_settings: [{ key: 'growth_daily', value: { date: '2020-01-01', slots: { '14': { queue: [] } } } }] });
  const daily = db => db.tables.growth_settings.find(r => r.key === 'growth_daily').value, sent = db => db.tables.zm_commands.map(c => c.args.items.map(i => i.id));
  let reads = 0; const fetcher = async () => { reads++; return { status: 200, text: async () => '' }; }, on = new Date().toISOString();
  const a = make(on, [biz(1, 'Ha-Noi', 1), biz(2, 'Gia-Lai', 2), biz(3, 'Gia-Lai', 20)]); await growthTick(a, { now, fetcher });
  assert.deepEqual(sent(a), [[1, 2, 3]]); assert.equal(daily(a).backlog.left, 3); assert.deepEqual(daily(a).slots, {}); assert.equal(reads, 0);
  const many = (from, n, prov, d) => Array.from({ length: n }, (_, i) => biz(from + i, prov, d));       // hết ngày gần nhất mới sang ngày trước, dù ngày trước là Miền Trung
  const b = make(on, [...many(200, 50, 'Gia-Lai', 2), ...many(100, 30, 'Ha-Noi', 1), ...many(1, 20, 'Gia-Lai', 1)]); await growthTick(b, { now, fetcher });
  assert.ok(sent(b)[0].length === 40 && sent(b)[0].every(id => id < 200)); assert.deepEqual(sent(b)[0].slice(0, 20).sort((x, y) => x - y), Array.from({ length: 20 }, (_, i) => i + 1));
  const c = make(on, [biz(3, 'Gia-Lai', 20)]); await growthTick(c, { now, fetcher }); assert.deepEqual(sent(c), [[3]]);
  const off = make(at(1), [biz(2, 'Gia-Lai', 2)]); await growthTick(off, { now, fetcher }); assert.deepEqual(sent(off), []); assert.equal(daily(off).backlog.wait, 'device');
  off.tables.zm_devices[0].last_seen = new Date().toISOString(); await growthTick(off, { now, fetcher }); assert.deepEqual(sent(off), [[2]]);   // máy vừa bật → chạy bù
  const busy = make(on, [biz(2, 'Gia-Lai', 2)], 'running'); await growthTick(busy, { now, fetcher }); assert.deepEqual(sent(busy), []);
});

test('Ca trong ngày chỉ tra DN ghi nhận hôm nay; DN hôm qua để tra bù theo ngày', async () => {
  const { growthTick } = await import('../api/_growth.js');
  const day = new Date().toISOString().slice(0, 10), now = Date.parse(day + 'T09:05:00+07:00'), slot = { queue: [], found: {}, crawled: 'x', detail: 'x', started: new Date(now).toISOString() };
  const biz = (id, province, t) => ({ id, kind: 'business', title: 'DN ' + id, place: '1 Lê Lợi', province, published_at: new Date(t).toISOString(), info: { branch: false } });
  const db = memDb({ profiles: [{ id: 'tp', role: 'manager' }], zm_commands: [], zm_devices: [{ id: 'd', profile_id: 'tp', last_seen: new Date().toISOString(), version: '3.9.8', name: 'GM', revoked_at: null }],
    growth_items: [biz(1, 'Gia-Lai', now - 864e5), biz(2, 'Gia-Lai', Date.parse(day + 'T00:00:00+07:00')), biz(3, 'Ha-Noi', now - 2 * 864e5)], growth_settings: [{ key: 'growth_daily', value: { date: day, slots: { '08': slot } } }] });
  const fetcher = async () => ({ status: 200, text: async () => '' }), sent = () => db.tables.zm_commands.map(c => c.args.items.map(i => i.id));
  await growthTick(db, { now, fetcher }); assert.deepEqual(sent(), [[2]]);
  db.tables.growth_items[1].info.maps = { found: false }; db.tables.zm_commands[0].status = 'done';
  await growthTick(db, { now, fetcher }); assert.deepEqual(sent(), [[2], [1, 3]]);
});

test('FTQ AI: tỉnh lỗi hẳn thì ca tự động đọc lại; lượt tra Maps treo được gửi lại phần còn thiếu', async () => {
  const { growthTick, recoverLookups } = await import('../api/_growth.js');
  const { provincesOfSlot } = await import('../js/growthProvinces.js');
  const day = new Date().toISOString().slice(0, 10), now = Date.parse(day + 'T08:05:00+07:00'), slugs = provincesOfSlot('08').map(p => p.slug);
  const found = Object.fromEntries(slugs.map(s => [s, 0])); found.Hue = -1;
  const db = memDb({ profiles: [{ id: 'tp', role: 'manager' }], zm_devices: [], zm_commands: [], growth_items: [], growth_settings: [{ key: 'growth_daily', value: { date: day, slots: { '08': { queue: [], found, tries: { Hue: 8 }, started: new Date(now).toISOString() } } } }] });
  const fetcher = async () => ({ status: 200, text: async () => '' });
  assert.match((await growthTick(db, { now, fetcher })).steps[0], /quét lại 1 tỉnh/);
  const slot = () => db.tables.growth_settings.find(r => r.key === 'growth_daily').value.slots['08'];
  assert.deepEqual(slot().queue, ['Hue']); assert.equal(slot().crawled, undefined);
  assert.deepEqual(db.tables.zm_gate_checks.map(r => [r.result, r.blocked]), [['redo', 1]]);
  const old = new Date(Date.now() - 30 * 60e3).toISOString();
  const d2 = memDb({ zm_commands: [{ id: 1, type: 'lookup', status: 'claimed', profile_id: 'p', created_at: old, args: { items: [{ id: 1 }, { id: 2 }] } }, { id: 2, type: 'lookup', status: 'claimed', profile_id: 'tp', created_at: old, args: { auto: true, items: [{ id: 2 }] } }], growth_items: [{ id: 1, info: { maps: {} } }, { id: 2, info: {} }] });
  assert.equal(await recoverLookups(d2), 2);
  assert.deepEqual(d2.tables.zm_commands.map(c => c.status), ['expired', 'expired', undefined]);
  assert.deepEqual(d2.tables.zm_commands[2].args, { items: [{ id: 2 }], redo: 1 });
});

test('Doanh nghiệp mới: chỉ lấy DN có SĐT di động và KH đã giao / cập nhật; DN chờ tra chỉ khi hỏi riêng', async () => {
  const { businessItems } = await import('../api/_growth.js');
  const biz = (id, x = {}) => ({ id, kind: 'business', province: 'Ha-Noi', published_at: new Date(Date.UTC(2026, 11, 1) + id * 1000).toISOString(), owner_id: null, status: 'new', info: { branch: false }, ...x }), tel = phone => ({ info: { branch: false, maps: { found: true, phone } } });
  const db = memDb({ growth_items: [biz(1, { owner_id: 'a', status: 'skip' }), biz(2, { owner_id: 'a', status: 'assigned' }), biz(3, { status: 'noanswer' }), biz(4, tel('+84 905 456 005')), biz(5, tel('+84 236 3825 755')), biz(6, tel('+84 1900 999972')), biz(7, { info: { branch: false, maps: { found: false } } }), biz(8, { info: { branch: true } }), ...Array.from({ length: 2500 }, (_, k) => biz(k + 9))] });
  const from = db.from; db.from = name => { const q = from(name), then = q.then; let r = null; q.range = (a, b) => { r = [a, b + 1]; return q; }; q.then = res => then(o => res(r ? { ...o, data: o.data.slice(...r) } : o)); return q; };
  const since = '2026-12-01T00:00:00.000Z', ids = r => r.items.map(i => i.id);
  assert.deepEqual(ids(await businessItems(db, { from: since })).sort(), [1, 2, 3, 4]);      // bỏ số bàn, tổng đài, không SĐT, chi nhánh, chưa tra
  const todo = await businessItems(db, { from: since, todo: true, max: 1500 });
  assert.equal(todo.waiting, 2503); assert.equal(todo.items.length, 1504); assert.ok([1, 2, 3, 4, 2508].every(i => ids(todo).includes(i))); assert.ok(![5, 6, 7, 8].some(i => ids(todo).includes(i)));
  assert.deepEqual(ids(await businessItems(db, { from: since, todo: true, maxBytes: 10 })).sort(), [1, 2, 3, 4]);   // chật dung lượng: khách có SĐT, đã giao không bị bỏ
  assert.equal((await businessItems(db, { from: since, provinces: ['Da-Nang'] })).items.length, 0);
  const { isMobile } = await import('../js/growthModel.js');
  for (const p of ['0905 456 005', '+84 905 456 005', '84905456005', '+84 (0)905456005']) assert.ok(isMobile(p), p);
  for (const p of ['', null, '028 3742 2411', '+84 236 3825 755', '1900 9696', '1800 6229', '+33 619049603', '0905 456']) assert.ok(!isMobile(p), String(p));
});

test('Doanh nghiệp mới: chi nhánh và DN đã bỏ không lưu lại khi quét', async () => {
  const { refreshBusinesses, purgeNoMobile } = await import('../api/_growth.js');
  const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');
  const item = (mst, name) => `<div class="company-item"><h3 class="company-name"><a href="https://infodoanhnghiep.com/thong-tin/C-${mst}.html" title="x">${name}</a></h3><p class="description"><i></i> x <i class="icon-clock-o"></i> ${day}</p><p>Mã số thuế: ${mst}</p><p>Địa chỉ: 1 Lê Lợi, Phường Hải Châu, Đà Nẵng</p></div>`;
  const html = item('0402370001', 'CÔNG TY TNHH MỚI') + item('0402370002', 'CÔNG TY TNHH ĐÃ BỎ') + item('0402370003-001', 'CHI NHÁNH CÔNG TY TNHH ABC');
  const db = memDb({ growth_items: [], growth_settings: [], growth_skip: [{ ext_id: '0402370002', reason: 'phone' }] }), run = () => refreshBusinesses(db, async url => ({ text: async () => url.includes('trang-') ? '' : html }));
  await run(); await run();
  assert.deepEqual(db.tables.growth_items.map(i => i.ext_id), ['0402370001']);
  assert.deepEqual(db.tables.growth_skip.map(i => [i.ext_id, i.reason]), [['0402370002', 'phone'], ['0402370003-001', 'branch']]);
  let call; await purgeNoMobile({ rpc: async (...a) => (call = a, { data: [] }) }, Date.parse('2027-01-01T08:00:00Z')); assert.deepEqual(call, ['growth_purge', { p_before: '2027-01-01T07:30:00.000Z' }]);
});

test('Doanh nghiệp mới: chỉ TP giao việc; nhân sự chỉ thấy và cập nhật KH được giao', async () => {
  const { growthUser } = await import('../api/_growth.js');
  const { canUseAssignedBusiness } = await import('../js/digitalWorkerAccess.js');
  const people = [{ id: 'tp', role: 'manager', full_name: 'TP' }, { id: 'tb', role: 'lead', acc: 'DNG.HoaNTB6' }, { id: 'a', role: 'staff', acc: 'DNG.A' }, { id: 'b', role: 'staff', acc: 'DNG.B' }, { id: 'c', role: 'ctv', acc: null, full_name: 'CTV C' }];
  const biz = (id, owner_id, status = 'assigned') => ({ id, kind: 'business', ext_id: String(id), title: 'DN ' + id, province: 'Ha-Noi', published_at: '2026-01-02T00:00:00Z', owner_id, status, info: {}, care_log: [] });
  const db = memDb({ profiles: people, zm_devices: [], zm_commands: [], growth_settings: [], growth_items: [biz(1, 'a'), biz(2, 'b'), biz(3, null, 'new'), biz(4, 'tb'), biz(5, 'c')] });
  const from = db.from; db.from = name => { const q = from(name); q.range = () => q; return q; };
  const call = async (id, method, extra) => { let out; const res = { status: code => ({ json: body => (out = { code, body }) }) }; await growthUser({ method, query: {}, ...extra }, res, db, people.find(p => p.id === id)); return out; };
  const list = id => call(id, 'GET', { query: { view: 'business', province: 'Da-Nang', from: '2026-12-01' } }), post = (id, body) => call(id, 'POST', { body });
  for (const [id, want] of [['a', [1]], ['b', [2]], ['tb', [4]], ['c', [5]]]) { const r = await list(id); assert.deepEqual(r.body.items.map(i => i.id), want); assert.equal(r.body.canAssign, false); assert.deepEqual(r.body.people.map(p => p.id), [id]); }
  // không ai ngoài TP được giao, tự nhận hay trả khách
  for (const id of ['a', 'tb', 'c']) {
    for (const body of [{ op: 'item', id: 3, owner: id }, { op: 'item', id: 1, owner: null }, { op: 'item', id: 1, note: 'x' }, { op: 'assign-many', ids: [3], owner: id }]) assert.equal((await post(id, body)).code, 403, JSON.stringify(body));
  }
  assert.equal((await post('tp', { op: 'item', id: 3, owner: 'tp' })).body.item.status, 'assigned');
  assert.equal((await post('tp', { op: 'item', id: 3, owner: null })).body.item.status, 'new');
  assert.equal((await post('tp', { op: 'care', id: 3, status: 'won' })).code, 400);           // chưa giao thì chưa có tình trạng
  // CTV nhận khách và cập nhật như nhân viên (01/01/2027), không đụng được khách người khác
  assert.equal((await post('tp', { op: 'item', id: 3, owner: 'c' })).body.item.owner_id, 'c'); assert.equal((await post('tp', { op: 'item', id: 3, owner: null })).code, 200);
  assert.equal((await post('c', { op: 'care', id: 1, status: 'won' })).code, 404); assert.equal((await post('c', { op: 'care', id: 5, status: 'won' })).body.item.status, 'won');
  // cập nhật tình trạng
  assert.equal((await post('b', { op: 'care', id: 1, status: 'won' })).code, 404);
  assert.equal((await post('tb', { op: 'care', id: 1, status: 'won' })).code, 404);
  assert.equal((await post('a', { op: 'care', id: 1, status: 'new' })).code, 400);
  assert.equal((await post('a', { op: 'care', id: 1, status: 'callback' })).code, 400);
  const first = (await post('a', { op: 'care', id: 1, status: 'callback', note: 'Gọi lại chiều', next: '2026-12-24T14:00:00+07:00' })).body.item;
  assert.equal(first.care_next, '2026-12-24T07:00:00.000Z'); assert.equal(first.note, 'Gọi lại chiều');
  const second = (await post('a', { op: 'care', id: 1, status: 'won', note: '' })).body.item;
  assert.equal(second.care_next, null); assert.deepEqual(second.care_log.map(x => [x.status, x.by]), [['callback', 'a'], ['won', 'a']]);
  assert.ok(canUseAssignedBusiness({ role: 'staff' })); assert.ok(canUseAssignedBusiness({ role: 'ctv' })); assert.ok(!canUseAssignedBusiness({ role: 'khac' }));
});
