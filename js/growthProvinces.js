// 34 tỉnh/thành sau sáp nhập (1/7/2025) – mã trang nguồn infodoanhnghiep, tên, ca quét, tên cũ (để nhận địa chỉ Google Maps còn ghi tỉnh cũ), tâm bản đồ.
// Ca quét (anh Tường quy ước 18/12/2026): 08:00 Miền Trung + Tây Nguyên · 14:00 các tỉnh còn lại.
export const SLOTS_DAILY = [{ key: '08', hour: 8, label: '08:00 · Miền Trung – Tây Nguyên', region: 'mt' }, { key: '14', hour: 14, label: '14:00 · Các tỉnh còn lại', region: 'other' }];
export const PROVINCES = [
  // Miền Trung – Tây Nguyên (ca 08:00)
  ['Thanh-Hoa', 'Thanh Hóa', 'mt', ['thanh hoa'], [19.807, 105.776]],
  ['Nghe-An', 'Nghệ An', 'mt', ['nghe an'], [18.679, 105.681]],
  ['Ha-Tinh', 'Hà Tĩnh', 'mt', ['ha tinh'], [18.343, 105.906]],
  ['Quang-Tri', 'Quảng Trị', 'mt', ['quang tri', 'quang binh'], [17.3, 106.8]],
  ['Hue', 'Huế', 'mt', ['hue', 'thua thien'], [16.463, 107.59]],
  ['Da-Nang', 'Đà Nẵng', 'mt', ['da nang', 'quang nam'], [16.047, 108.206]],
  ['Quang-Ngai', 'Quảng Ngãi', 'mt', ['quang ngai', 'kon tum'], [15.12, 108.8]],
  ['Gia-Lai', 'Gia Lai', 'mt', ['gia lai', 'binh dinh'], [13.9, 108.6]],
  ['Dak-Lak', 'Đắk Lắk', 'mt', ['dak lak', 'phu yen'], [12.67, 108.04]],
  ['Khanh-Hoa', 'Khánh Hòa', 'mt', ['khanh hoa', 'ninh thuan'], [12.24, 109.19]],
  ['Lam-Dong', 'Lâm Đồng', 'mt', ['lam dong', 'dak nong', 'binh thuan'], [11.94, 108.44]],
  // Các tỉnh còn lại (ca 14:00)
  ['Ha-Noi', 'Hà Nội', 'other', ['ha noi'], [21.028, 105.854]],
  ['TP-Ho-Chi-Minh', 'TP Hồ Chí Minh', 'other', ['ho chi minh', 'hcm', 'binh duong', 'ba ria', 'vung tau'], [10.776, 106.7]],
  ['Hai-Phong', 'Hải Phòng', 'other', ['hai phong', 'hai duong'], [20.86, 106.68]],
  ['Can-Tho', 'Cần Thơ', 'other', ['can tho', 'soc trang', 'hau giang'], [10.03, 105.78]],
  ['Quang-Ninh', 'Quảng Ninh', 'other', ['quang ninh'], [20.951, 107.08]],
  ['Bac-Ninh', 'Bắc Ninh', 'other', ['bac ninh', 'bac giang'], [21.2, 106.1]],
  ['Hung-Yen', 'Hưng Yên', 'other', ['hung yen', 'thai binh'], [20.65, 106.1]],
  ['Ninh-Binh', 'Ninh Bình', 'other', ['ninh binh', 'ha nam', 'nam dinh'], [20.25, 105.97]],
  ['Phu-Tho', 'Phú Thọ', 'other', ['phu tho', 'vinh phuc', 'hoa binh'], [21.32, 105.4]],
  ['Thai-Nguyen', 'Thái Nguyên', 'other', ['thai nguyen', 'bac kan'], [21.594, 105.848]],
  ['Tuyen-Quang', 'Tuyên Quang', 'other', ['tuyen quang', 'ha giang'], [21.823, 105.214]],
  ['Lao-Cai', 'Lào Cai', 'other', ['lao cai', 'yen bai'], [22.0, 104.4]],
  ['Lang-Son', 'Lạng Sơn', 'other', ['lang son'], [21.853, 106.761]],
  ['Cao-Bang', 'Cao Bằng', 'other', ['cao bang'], [22.666, 106.258]],
  ['Son-La', 'Sơn La', 'other', ['son la'], [21.327, 103.914]],
  ['Dien-Bien', 'Điện Biên', 'other', ['dien bien'], [21.386, 103.023]],
  ['Lai-Chau', 'Lai Châu', 'other', ['lai chau'], [22.396, 103.458]],
  ['Dong-Nai', 'Đồng Nai', 'other', ['dong nai', 'binh phuoc'], [10.95, 106.82]],
  ['Tay-Ninh', 'Tây Ninh', 'other', ['tay ninh', 'long an'], [11.0, 106.2]],
  ['Vinh-Long', 'Vĩnh Long', 'other', ['vinh long', 'ben tre', 'tra vinh'], [10.25, 105.97]],
  ['Dong-Thap', 'Đồng Tháp', 'other', ['dong thap', 'tien giang'], [10.4, 106.0]],
  ['An-Giang', 'An Giang', 'other', ['an giang', 'kien giang'], [10.4, 105.2]],
  ['Ca-Mau', 'Cà Mau', 'other', ['ca mau', 'bac lieu'], [9.18, 105.15]],
].map(([slug, name, region, keys, center]) => ({ slug, name, region, keys, center }));
export const PROVINCE_BY = Object.fromEntries(PROVINCES.map(p => [p.slug, p]));
export const provinceName = slug => PROVINCE_BY[slug]?.name || slug || '';
export const provincesOfSlot = key => { const s = SLOTS_DAILY.find(x => x.key === key); return s ? PROVINCES.filter(p => p.region === s.region) : []; };
