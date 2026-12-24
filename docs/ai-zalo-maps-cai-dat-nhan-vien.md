# AI Zalo – Cài đặt cho máy nhân viên

Cập nhật 23/12/2026 · GM Scanner 3.9.8 · Trợ lý Top Zalo 1.2.1. Làm **một lần cho mỗi nhân viên**.

## Chọn đúng phần cần cài

| Nhân viên gửi bằng | Cần cài |
|---|---|
| Chốt Care | Phần 1 + 2 |
| Top Zalo | Phần 1 + 3 |

## 0. Chuẩn bị

- Tài khoản dashboard IBB5 của nhân viên, Telegram trên điện thoại.
- Tài khoản **GM Scanner** do Trưởng phòng cấp (GM Scanner → **Cấp tài khoản**). Mỗi tài khoản dùng trên 1 máy.
- Chốt Care: **tài khoản riêng của nhân viên**. Top Zalo: phần mềm đã cài và đăng nhập được.

## 1. Cài GM Scanner (ai cũng làm)

1. Trên máy tính, đăng nhập dashboard → **Nhân Sự Số → AI Zalo** → bấm **⬇ GM Scanner**.
2. Bấm chuột phải file zip → **Extract All** → giải nén vào ổ C, được file **1-BAM-VAO-DAY-DE-CAI-DAT** và thư mục `GMScanner`. **Không xóa, không đổi chỗ** thư mục này về sau.
3. Chrome mở `chrome://extensions` → bật **Chế độ dành cho nhà phát triển** → **Tải tiện ích đã giải nén** → chọn thư mục `GMScanner`.
4. Bấm đúp **1-BAM-VAO-DAY-DE-CAI-DAT** **một lần** để bật tự tải bản mới. Thấy "XONG" là được.
5. Mở GM Scanner, đăng nhập bằng tài khoản Trưởng phòng cấp.
6. Trên dashboard bấm **Liên kết Telegram** → nhắn mã cho bot: `/lienket <mã 6 số>` (hết hạn sau 10 phút).
7. Trên dashboard bấm **＋ Kết nối GM Scanner** → **Sao chép** mã. Trong GM Scanner bấm **📱 Telegram** → dán mã → bật **Điều khiển từ xa** → **Lưu**.
8. Khai số liên hệ của mình trên Telegram: `/sdt 0900000000 Tên xưng`. Số này điền vào chỗ `{sdt_sale}` trong kịch bản.
9. Chọn công cụ gửi: `/congcu chotcare` hoặc `/congcu topzalo`.

## 2. Chốt Care

1. Đăng nhập care.chotnhanh.vn trên **cùng Chrome** có GM Scanner.
2. Tạo một kịch bản "Nhắn tin đến số điện thoại" tên **CẤU HÌNH**: chọn tài khoản Zalo gửi, khung giờ, thời gian chờ. **Không bấm chạy.** Hệ thống lấy cài đặt gửi từ kịch bản này, còn nội dung lấy từ Kho kịch bản IBB5.

> Không có kịch bản tên CẤU HÌNH thì hệ thống lấy cài đặt của kịch bản mới nhất, dễ gửi sai tài khoản hoặc sai giờ.

## 3. Top Zalo

1. Trên dashboard bấm **⬇ AI đồng bộ** → giải nén → bấm đúp **1-BAM-VAO-DAY-DE-CAI-DAT**. Không cần mở thư mục `KHONG-BAM-file-he-thong`.
2. Trên dashboard bấm **＋ Kết nối Top Zalo** → sao chép mã → dán vào cửa sổ cài đặt.
   **Đây là mã khác với mã GM Scanner**, không dán lẫn nhau.
3. Trợ lý tự chạy mỗi khi mở máy và tự cập nhật. Khi gửi phải **mở sẵn Top Zalo và vào tài khoản gửi**.

## 4. Kiểm tra sau khi cài

Gõ `/trangthai`. Phải thấy: 🟢 GM Scanner đang kết nối, đúng công cụ gửi. Dùng Top Zalo thì thêm dòng 🟢 Trợ lý Top Zalo đang kết nối.

## 5. Bốn cách chạy chiến dịch

**Lấy data**

| Nguồn | Lệnh |
|---|---|
| Quét Google Maps | `/quet quán cà phê, Thanh Khê, Đà Nẵng` → `/xacnhan` → đợi quét xong |
| Trang tính của mình | `/trangtinh <link>` (làm 1 lần). Lấy mẫu bằng `/trangtinh mau` |

**Gửi** – `/kichban` để xem mã kịch bản, ví dụ mã 1:

| | Data từ Maps | Data từ trang tính |
|---|---|---|
| Lên danh sách | `/gui 1 khtn 1` (số 1 đầu là phiên quét mới nhất) | `/gui tt khtn 1` |

Đọc kỹ bot trả lời: **đúng công cụ, đúng số lượng, đúng kịch bản** rồi mới gõ `/xacnhan`. Sai thì `/huy`.

- **Chốt Care: `/xacnhan` là gửi thật ngay.**
- **Top Zalo: `/xacnhan` chỉ điền** danh sách, nội dung, ảnh. Xem lại trên Top Zalo rồi gõ **`/chaytz` để gửi**, `/dungtz` để dừng.
- Top Zalo chỉ điền **một nhóm mỗi lần** (khtn hoặc doitac) và dùng **Bản 1** của kịch bản.
- Bảng Top Zalo còn số chưa gửi thì trợ lý từ chối điền. Gửi hết hoặc tự xóa các số đó, rồi gõ `/dientz` trong 30 phút.
- Gửi thử qua Chốt Care: `/gui thu <mã kịch bản> <SĐT>` → `/xacnhan`.

**Lần đầu luôn thử với 1 số của người trong phòng.**

## 6. Hằng ngày

- Giữ Chrome mở trong giờ làm. Dùng Top Zalo thì mở thêm Top Zalo.
- Khách trả lời, bot tự báo cho cả hai công cụ: 5 phút nhắc lần 1, 10 phút nhắc lần 2, **15 phút báo Trưởng phòng**.
- Trả lời khách xong: Top Zalo tự nhận biết. Chốt Care gõ `/xong <SĐT>`.
- Số đã có người trong phòng nhắn trong **60 ngày**, hoặc nằm trong danh sách chặn, sẽ tự bị loại.

## 7. Cập nhật GM Scanner

**Nhân viên không phải làm gì.** Khi có bản mới:

1. Các máy tự tải bản mới về thư mục cài (kiểm tra mỗi 10 phút), nhưng **chưa dùng ngay**.
2. Trưởng phòng mở GM Scanner trên máy mình, bấm **"⟳ Nâng cấp cả phòng"**. Máy Trưởng phòng lên trước, chạy lại và kết nối được thì mới phát lệnh cho cả phòng.
3. Máy nhân viên tự lên bản mới trong khoảng 5–15 phút. Máy đang quét, đang chờ `/xacnhan` hoặc đang mở GM Scanner để dùng thì đợi. Máy đang tắt sẽ lên khi mở lại Chrome.
4. Nút trên máy Trưởng phòng đổi thành "⏳ 3/5 máy đã lên". Bấm vào để xem ai chưa lên.

Nhân viên vẫn có thể tự bấm nút "⟳ Nâng cấp" nếu muốn lên sớm. Đăng nhập, mã kết nối và dữ liệu quét được giữ nguyên.

Cần **bật một lần** trên mỗi máy:

- **Máy mới:** đã làm ở bước 4, phần 1.
- **Máy đang dùng 3.3.1 đến 3.9.6:** bấm đúp **CAP-NHAT-GM-SCANNER** (.bat) **hai lần**: lần đầu lên bản mới, lần sau bật tự tải. Rồi bấm ⟳ ở `chrome://extensions`.
- **Máy cũ hơn 3.3.1:** tải lại bộ cài, chép **đè các file bên trong** `GMScanner` vào đúng thư mục đang cài, bấm đúp **CAP-NHAT-GM-SCANNER**, rồi bấm ⟳ ở `chrome://extensions`.

Nút ghi "⬆ Có bản …" nghĩa là máy chưa tải xong: đợi tối đa 10 phút, hoặc bấm đúp CAP-NHAT-GM-SCANNER để có ngay. Chuyển thư mục GMScanner sang chỗ khác thì phải bật lại.

**Máy đang dùng 3.9.7:** bấm "⟳ Nâng cấp" thêm một lần để lên 3.9.8, từ đó mới tự lên theo Trưởng phòng.

**Mac** chưa có tự tải: mở Terminal, gõ `bash ` rồi kéo file **CAP-NHAT-GM-SCANNER.command** vào → Enter → bấm ⟳.

## 8. Khi gặp lỗi

| Bot báo | Cách xử lý |
|---|---|
| Gửi qua Chốt Care nhưng muốn Top Zalo | `/huy` → `/congcu topzalo` → `/gui` lại |
| Chốt Care chưa đăng nhập trên Chrome này | Mở care.chotnhanh.vn, đăng nhập, gõ lại `/gui` |
| Không thấy cửa sổ Top Zalo | Mở Top Zalo, vào tài khoản gửi, gõ `/dientz` |
| Tài khoản đã được dùng trên máy khác | Trưởng phòng: **Cấp tài khoản → Reset máy** |
| Tối đa 3 máy | Dashboard: bấm **Gỡ** máy cũ, rồi kết nối lại |

**Nhân viên nghỉ việc:** Trưởng phòng khóa tài khoản GM Scanner, bấm **Gỡ** máy và **Hủy liên kết** Telegram.

---
**Người phát triển:** `node scripts/publish-gm-update.mjs <thư mục GM Scanner> "ghi chú"` tạo cùng lúc gói cập nhật và bộ cài zip. Bài kiểm tra `tests/gm-scanner-flows.test.js` báo lỗi nếu hai bản lệch nhau.
