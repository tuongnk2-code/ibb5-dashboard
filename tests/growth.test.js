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
  assert.equal(mapsMatch(it, { name: 'Pallet Beer Club', address: 'Hải Châu, Đà Nẵng' }).level, 'medium');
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
