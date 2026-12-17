# AI Zalo Maps – Cài đặt cho máy nhân viên

Áp dụng cho mọi nhân viên kinh doanh IBB5. Làm **một lần cho mỗi nhân viên**, mất khoảng 15 phút.
Nhân viên đầu tiên: **Nguyễn Đình Bách – DNG.BachND7**.

## A. Trưởng phòng chuẩn bị (trên máy TP)

1. **Cấp tài khoản GM Scanner** cho nhân viên: mở GM Scanner → mục **Cấp tài khoản** → tạo tài khoản (vd `bachnd7`) và mật khẩu. Mỗi tài khoản chỉ dùng trên 1 máy.
2. **Gửi bộ cài**: file `QuetGoogleMaps-v3.3.1.zip` (bản mới nhất trong thư mục Downloads của máy TP).
3. Kiểm tra nhân viên đã có:
   - Tài khoản dashboard IBB5 (vd `DNG.BachND7`).
   - **Tài khoản Chốt Care riêng** (nếu chạy Chốt Care) hoặc phần mềm Top Zalo.
   - Telegram trên điện thoại.

## B. Trên máy nhân viên

1. **Giải nén** file zip vào một thư mục cố định, vd `C:\GMScanner`. Không xóa thư mục này về sau.
2. **Cài GM Scanner vào Chrome**: mở `chrome://extensions` → bật **Chế độ dành cho nhà phát triển** (góc phải) → bấm **Tải tiện ích đã giải nén** → chọn thư mục `C:\GMScanner`.
3. **Đăng nhập GM Scanner** bằng tài khoản TP cấp ở bước A1.
4. **Đăng nhập Chốt Care** (care.chotnhanh.vn) bằng tài khoản Chốt Care của chính nhân viên. Để tab Chốt Care mở.
5. **Đăng nhập dashboard** bằng tài khoản của nhân viên → **CSKH & Tự động → Nhân sự số** → khung **AI Zalo Maps**:
   1. Bấm **Liên kết Telegram** → hiện mã 6 số → trên Telegram của nhân viên, nhắn cho bot **@Ibb5_tongdai_bot**: `/lienket <mã 6 số>` (mã hết hạn sau 10 phút).
   2. Bấm **＋ Kết nối GM Scanner** → bấm **Sao chép** mã `zm_…` (mã chỉ hiện 1 lần).
   3. Ở dòng máy vừa tạo, chọn công cụ gửi: **Chốt Care** hoặc **Top Zalo**.
6. **Dán mã vào GM Scanner**: trong GM Scanner bấm nút **📱 Telegram** → dán mã → tick **Bật điều khiển từ xa** → **Lưu**. Dòng trạng thái phải báo: *Đã kết nối AI Zalo Maps – <tên nhân viên>*.
7. **Kiểm tra**: trên Telegram gõ `/trangthai` → bot báo máy đang kết nối. Gõ `/trogiup` để xem các lệnh.

## C. Chạy thử (Chốt Care – nhân viên tự nạp data)

1. Trên Chốt Care, tạo kịch bản như mọi khi, **nạp 1 số điện thoại** (số của TP để TP trả lời thử), bấm **Chạy**.
2. Trong vòng **5 phút**, Telegram của nhân viên nhận: *📥 Đã nhận chiến dịch Chốt Care bạn tự chạy…*
3. Người nhận trả lời trên Zalo → trong khoảng **2 phút**, Telegram của nhân viên báo phản hồi.
4. Thử nhắc xử lý: **không** gõ `/xong` → 5 phút nhắc lần 1, 10 phút nhắc lần 2, **15 phút TP nhận tin 🚨**.
5. Nhân viên gõ `/xong <SĐT>` → dừng nhắc.
6. TP mở dashboard → **Nhân sự số → AI Zalo Maps**: bàn của nhân viên hiện dây chuyền **📥 Nạp data → 📨 Gửi tin → 💬 Phản hồi**; khung **Tiếp cận Zalo** có chiến dịch gắn nhãn *Nạp data*.

## C2. Chạy thử (Top Zalo)

Top Zalo là phần mềm trên máy tính, hệ thống **không điều khiển trực tiếp** được. Nhân viên đi qua bot để lọc số và báo kết quả:

1. Dashboard → AI Zalo Maps: dòng máy của nhân viên chọn công cụ **Top Zalo**.
2. **Gửi data**: kéo file Excel/CSV danh sách số vào chat với bot (chú thích tùy ý, vd tên chiến dịch).
   Bot trả lại file `…_da-loc.xlsx` đã bỏ số trùng trong phòng 60 ngày, số bàn. **Nạp file đó** vào Top Zalo rồi chạy.
   *(Hoặc lấy data từ Maps: `/quet …` → `/xacnhan` → `/gui 1 khtn` → bot gửi file để nạp Top Zalo.)*
3. **Báo khách trả lời**:
   - Ít khách: `/phanhoi 0905xxxxxx Khách hỏi giá gói 300M`.
   - Nhiều khách: trong Top Zalo xuất danh sách khách đã trả lời ra Excel (có cột SĐT, nên có cột Nội dung) → gửi vào bot với chú thích **phanhoi** → bot ghi nhận cả danh sách.
4. Trả lời khách xong: `/xong 0905xxxxxx`. Kết quả (đồng ý tư vấn, ký HĐ…) cập nhật trên dashboard.
5. Kiểm tra: dashboard → Văn phòng ảo, bàn nhân viên hiện **📥 Nạp data → 📨 Gửi tin → 💬 Phản hồi**.

> Lưu ý Top Zalo: bot không tự biết khách trả lời, nên nhắc 5/10/15 phút chỉ chạy với phản hồi **đã báo bằng /phanhoi**. File "phanhoi" được tính là đã xử lý (không nhắc).

## D. Cách làm việc hằng ngày

| Việc | Chốt Care | Top Zalo |
|---|---|---|
| Có data sẵn | Nạp và chạy kịch bản trên Chốt Care như thường – hệ thống tự nhận | **Trước khi nạp Top Zalo**, gửi file Excel/CSV vào bot → nạp file bot trả về (đã lọc trùng) |
| Lấy data từ Google Maps | `/quet …` → `/xacnhan` → `/gui …` → `/xacnhan` | `/quet …` → `/xacnhan` → `/gui 1 khtn` → nạp file bot gửi |
| Khách trả lời | Bot tự báo | `/phanhoi <SĐT> <nội dung>`, nhiều khách gửi file Excel chú thích **phanhoi** |
| Đã trả lời khách | `/xong <SĐT>` hoặc đổi trạng thái trên dashboard | `/xong <SĐT>` hoặc đổi trạng thái trên dashboard |

## E. Cập nhật GM Scanner lên bản mới (từ bản 3.3.1)

Khi có bản mới: biểu tượng GM Scanner hiện chữ **MỚI**, Telegram báo "⬆ GM Scanner có bản mới…", trang GM Scanner có nút cam **Cập nhật** (bấm để xem hướng dẫn).

**Windows**
1. Mở thư mục đang cài GM Scanner → **bấm đúp** file **CAP-NHAT-GM-SCANNER** (file .bat).
2. Cửa sổ đen hiện "XONG: đã cập nhật … lên bản …" → nhấn Enter để đóng.
3. Vào `chrome://extensions` → bấm **⟳** ở GM Scanner.

**Mac**
1. Mở **Terminal**, gõ `bash ` (có dấu cách), kéo file **CAP-NHAT-GM-SCANNER.command** trong thư mục cài vào cửa sổ Terminal → Enter.
2. Thấy "XONG…" → vào `chrome://extensions` → bấm **⟳**.

Chỉ tải phần thay đổi, kiểm tra mã từng file; lỗi giữa chừng thì máy vẫn giữ bản cũ – chạy lại sau ít phút. Đăng nhập, mã kết nối, dữ liệu quét giữ nguyên.

**Đưa bản mới lên** (người phát triển): `node scripts/publish-gm-update.mjs <thư mục GM Scanner> "ghi chú"` → commit, push.

**Máy đang dùng bản cũ hơn 3.3.1** phải cài tay 1 lần cuối: giải nén `QuetGoogleMaps-v3.3.1.zip`, chép **đè** vào đúng thư mục đang cài → `chrome://extensions` bấm **⟳**.
Lỡ cài sang thư mục mới (báo *"Tài khoản đã được dùng trên máy khác"*): TP **Cấp tài khoản → Reset máy**; nhân viên đăng nhập lại; dashboard **Gỡ** máy cũ → **＋ Kết nối GM Scanner** → dán mã mới vào nút **📱 Telegram**.

## F. Lưu ý

- **Mỗi nhân viên một tài khoản Chốt Care riêng** (TP chốt 17/12/2026). Hai máy cùng đăng nhập một tài khoản Chốt Care thì chiến dịch chỉ ghi cho máy nhận trước; TP có thể chuyển chủ, máy kia tự ngừng theo dõi.
- **Giữ Chrome mở** trong giờ làm việc. Máy tắt thì phản hồi được báo khi mở lại, và hệ thống tính giờ chờ từ lúc phát hiện (không phạt nhân viên vì máy tắt).
- Số đã có người khác trong phòng nhắn trong **60 ngày**: kịch bản quét Maps và file Top Zalo tự bỏ; chiến dịch Chốt Care tự nạp thì bot báo để biết.
- **Mất mã kết nối / đổi máy**: trên dashboard bấm **Gỡ** máy cũ → **＋ Kết nối GM Scanner** lấy mã mới. Mỗi người tối đa 3 máy.
- **Nhân viên nghỉ việc**: TP khóa tài khoản GM Scanner; trong khung AI Zalo Maps của nhân viên đó bấm **Gỡ** máy và **Hủy liên kết** Telegram.
- Quyền xem: nhân viên chỉ thấy dữ liệu của mình; TP thấy toàn phòng.
