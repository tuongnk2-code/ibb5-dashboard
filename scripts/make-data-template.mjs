// Tạo file mẫu trang tính data khách hàng chung IBB5 (anh Tường chốt 21/12/2026)
// → public/downloads/IBB5-Mau-data-khach-hang.xlsx  (có ô chọn Đối tượng / Nhóm khách / Nguồn / Không gửi, cột Ngày nhập dạng ngày)
// Chạy lại khi đổi cột: node scripts/make-data-template.mjs
// Tiêu đề cột phải khớp bộ dò cột trong api/_zaloMapsSheets.js (sheetRows).
import fs from 'node:fs';
import JSZip from 'jszip';

const OUT = new URL('../public/downloads/IBB5-Mau-data-khach-hang.xlsx', import.meta.url);
const ROWS = 5000;
export const COLUMNS = [
  { h: 'SĐT', w: 14, style: 2, note: 'Bắt buộc. Số di động 10 số, vd 0905123456 (ô dạng chữ để giữ số 0 đầu).' },
  { h: 'Họ và tên / Tên cửa hàng', w: 30, note: 'Tên khách hoặc tên quán/cửa hàng.' },
  { h: 'Đối tượng', w: 12, list: ['KHTN', 'Đối tác', 'KH cũ'], strict: true, note: 'Chọn: KHTN (khách tiềm năng) · Đối tác (giới thiệu khách) · KH cũ (khách đang/đã dùng FPT). Để trống = KHTN.' },
  { h: 'Nhóm khách', w: 22, list: ['Quán cà phê', 'Nhà hàng - quán ăn', 'Chủ trọ - căn hộ', 'Khách sạn - homestay', 'Cửa hàng bán lẻ', 'Văn phòng - công ty', 'Trường học - trung tâm', 'Spa - salon - gym', 'Thợ điện - kỹ thuật', 'Môi giới BĐS', 'Hộ gia đình', 'Khác'], note: 'Chọn trong danh sách hoặc tự gõ (ngành nghề / mô hình).' },
  { h: 'Ngày nhập', w: 12, style: 3, date: true, note: 'Ngày đưa khách vào danh sách, dạng 21/12/2026.' },
  { h: 'Nguồn data', w: 18, list: ['Google Maps', 'Khách cũ FPT', 'Khách giới thiệu', 'Facebook - hội nhóm', 'Đi thị trường', 'Hội chợ - sự kiện', 'Khác'], note: 'Data lấy từ đâu.' },
  { h: 'Địa chỉ', w: 34, note: 'Số nhà, đường.' },
  { h: 'Phường/Xã', w: 16, note: '' },
  { h: 'Tỉnh/Thành', w: 14, note: '' },
  { h: 'Ghi chú', w: 30, note: 'Nhu cầu, gói đang dùng, hẹn gọi lại…' },
  { h: 'Không gửi (x)', w: 12, list: ['x'], strict: true, note: 'Đánh x nếu khách từ chối / không muốn nhận tin – hệ thống sẽ bỏ qua.' },
];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => String.fromCharCode(65 + i);
const cell = (ref, text, s) => `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${esc(text)}</t></is></c>`;

function dataSheet() {
  const cols = COLUMNS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w}" customWidth="1"${c.style ? ` style="${c.style}"` : ''}/>`).join('');
  const head = `<row r="1" ht="22" customHeight="1">${COLUMNS.map((c, i) => cell(colName(i) + 1, c.h, 1)).join('')}</row>`;
  const dv = COLUMNS.map((c, i) => {
    const sq = `${colName(i)}2:${colName(i)}${ROWS}`;
    if (c.list) return `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="${c.strict ? 1 : 0}" promptTitle="${esc(c.h)}" prompt="${esc(c.note.slice(0, 250))}" sqref="${sq}"><formula1>"${esc(c.list.join(','))}"</formula1></dataValidation>`;
    if (c.date) return `<dataValidation type="date" operator="greaterThan" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Ngày nhập" error="Gõ ngày dạng 21/12/2026" promptTitle="Ngày nhập" prompt="${esc(c.note)}" sqref="${sq}"><formula1>36526</formula1></dataValidation>`;
    return '';
  }).filter(Boolean);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><tabColor rgb="FF1F6FB2"/></sheetPr><dimension ref="A1:${colName(COLUMNS.length - 1)}1"/>
<sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${head}</sheetData>
<autoFilter ref="A1:${colName(COLUMNS.length - 1)}${ROWS}"/>
<dataValidations count="${dv.length}">${dv.join('')}</dataValidations>
</worksheet>`;
}

const GUIDE = [
  ['MẪU DATA KHÁCH HÀNG CHUNG – IBB5', 5],
  ['Cả phòng dùng chung mẫu này để hệ thống đọc và lọc được data khi chạy chiến dịch Zalo (Chốt Care / Top Zalo).', 0],
  ['', 0],
  ['1. QUY TẮC', 5],
  ['• Mỗi người MỘT trang tính, dồn toàn bộ data vào tab "Data" – không tách tab theo đối tượng hay theo ngày (lọc khi gửi).', 0],
  ['• Mỗi dòng một khách. Giữ nguyên dòng tiêu đề, không đổi tên cột, không chèn dòng trống ở trên.', 0],
  ['• Bắt buộc có SĐT. Nên ghi đủ Đối tượng, Nhóm khách, Ngày nhập để lọc được.', 0],
  ['• Khách đã nhận tin thì hệ thống tự bỏ qua ở lần gửi sau, không cần xóa dòng.', 0],
  ['', 0],
  ['2. Ý NGHĨA CÁC CỘT', 5],
  ...COLUMNS.map(c => [`• ${c.h}: ${c.note || '—'}`, 0]),
  ['', 0],
  ['3. ĐƯA LÊN GOOGLE TRANG TÍNH VÀ KẾT NỐI', 5],
  ['• Google Drive → Mới → Tải tệp lên → chọn file này → mở bằng Google Trang tính (hoặc trong trang tính đang có: Tệp → Nhập).', 0],
  ['• Chia sẻ → Quyền truy cập chung: "Bất kỳ ai có đường liên kết" → Người xem → Sao chép đường liên kết (đang mở tab Data).', 0],
  ['• Telegram: /trangtinh <link> <tên>   vd: /trangtinh https://docs.google.com/… Data Tường', 0],
  ['   (hoặc dashboard → 📚 Kho Kịch Bản → Trang tính data → dán link → Thêm → Kiểm tra)', 0],
  ['', 0],
  ['4. LỆNH GỬI (trên Telegram, rồi bấm /xacnhan)', 5],
  ['• /gui tt khtn 3 → KHTN, kịch bản 3', 0],
  ['• /gui tt khcu 5 → KH cũ, kịch bản 5', 0],
  ['• /gui tt doitac 7 nhom tho dien → Đối tác nhóm Thợ điện', 0],
  ['• /gui tt khtn 3 nhom chu tro tu 01/12 den 15/12 → KHTN nhóm Chủ trọ, nhập từ 01/12 đến 15/12', 0],
  ['• /gui tt khtn 3 thang 12 nguon google maps → KHTN nhập trong tháng 12, nguồn Google Maps', 0],
  ['• tt = trang tính 1, tt2 = trang tính 2… · toida 100 = gửi tối đa 100 số', 0],
  ['', 0],
  ['5. VÍ DỤ MỘT DÒNG', 5],
  ['0905123456 | Nguyễn Văn A | KHTN | Quán cà phê | 21/12/2026 | Google Maps | 12 Lê Duẩn | Hải Châu | Đà Nẵng | Đang dùng mạng khác |', 0],
];
function guideSheet() {
  const rows = GUIDE.map(([t, s], i) => `<row r="${i + 1}">${t ? cell('A' + (i + 1), t, s || 4) : ''}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF2E9E5B"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="130" customWidth="1"/></cols>
<sheetData>${rows}</sheetData></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FF1F6FB2"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F6FB2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const zip = new JSZip();
zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="Hướng dẫn" sheetId="2" r:id="rId2"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Data!$A$1:$${colName(COLUMNS.length - 1)}$${ROWS}</definedName></definedNames></workbook>`);
zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
zip.file('xl/styles.xml', STYLES);
zip.file('xl/worksheets/sheet1.xml', dataSheet());
zip.file('xl/worksheets/sheet2.xml', guideSheet());

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  fs.writeFileSync(OUT, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log('Đã tạo', OUT.pathname);
}
