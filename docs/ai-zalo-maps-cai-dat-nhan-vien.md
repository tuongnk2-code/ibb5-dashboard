# AI Zalo Maps – Cài đặt cho máy nhân viên

Áp dụng cho mọi nhân viên kinh doanh IBB5. Làm **một lần cho mỗi nhân viên**, mất khoảng 15 phút.
Nhân viên đầu tiên: **Nguyễn Đình Bách – DNG.BachND7**.

## A. Trưởng phòng chuẩn bị (trên máy TP)

1. **Cấp tài khoản GM Scanner** cho nhân viên: mở GM Scanner → mục **Cấp tài khoản** → tạo tài khoản (vd `bachnd7`) và mật khẩu. Mỗi tài khoản chỉ dùng trên 1 máy.
2. **Gửi bộ cài**: file `QuetGoogleMaps-v3.1.1.zip` (bản mới nhất trong thư mục Downloads của máy TP).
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

## D. Cách làm việc hằng ngày

| Việc | Chốt Care | Top Zalo |
|---|---|---|
| Có data sẵn | Nạp và chạy kịch bản trên Chốt Care như thường – hệ thống tự nhận | **Trước khi nạp Top Zalo**, gửi file Excel/CSV vào bot → nạp file bot trả về (đã lọc trùng) |
| Lấy data từ Google Maps | `/quet …` → `/xacnhan` → `/gui …` → `/xacnhan` | `/quet …` → `/xacnhan` → `/gui 1 khtn` → nạp file bot gửi |
| Khách trả lời | Bot tự báo | Gõ `/phanhoi <SĐT> <nội dung>` |
| Đã trả lời khách | `/xong <SĐT>` hoặc đổi trạng thái trên dashboard | `/xong <SĐT>` hoặc đổi trạng thái trên dashboard |

## E. Cập nhật GM Scanner lên bản mới (quan trọng)

**Luôn cập nhật vào ĐÚNG thư mục đang cài** – không bấm "Tải tiện ích đã giải nén" với thư mục mới.
Mỗi thư mục mới là một tiện ích mới đối với Chrome: mất đăng nhập, mất mã kết nối, đổi **mã máy** → GM Scanner báo *"Tài khoản đã được dùng trên máy khác"*.

1. Giải nén file zip bản mới ra chỗ tạm.
2. Chép **đè toàn bộ** file vào thư mục đang cài (vd `C:\GMScanner`), chọn *Thay thế*.
3. Mở `chrome://extensions` → bấm nút **⟳** ở thẻ GM Scanner → số phiên bản đổi sang bản mới.

**Lỡ cài sang thư mục mới** (báo "đã được dùng trên máy khác"):
1. TP: trên GM Scanner máy TP → **Cấp tài khoản** → tài khoản của nhân viên → **Reset máy**.
2. Nhân viên: xóa thẻ GM Scanner cũ (nếu còn), đăng nhập lại GM Scanner ở bản mới.
3. Dashboard → AI Zalo Maps: **Gỡ** máy cũ → **＋ Kết nối GM Scanner** → dán mã mới vào nút **📱 Telegram**.

## F. Lưu ý

- **Mỗi nhân viên một tài khoản Chốt Care riêng** (TP chốt 17/12/2026). Hai máy cùng đăng nhập một tài khoản Chốt Care thì chiến dịch chỉ ghi cho máy nhận trước; TP có thể chuyển chủ, máy kia tự ngừng theo dõi.
- **Giữ Chrome mở** trong giờ làm việc. Máy tắt thì phản hồi được báo khi mở lại, và hệ thống tính giờ chờ từ lúc phát hiện (không phạt nhân viên vì máy tắt).
- Số đã có người khác trong phòng nhắn trong **60 ngày**: kịch bản quét Maps và file Top Zalo tự bỏ; chiến dịch Chốt Care tự nạp thì bot báo để biết.
- **Mất mã kết nối / đổi máy**: trên dashboard bấm **Gỡ** máy cũ → **＋ Kết nối GM Scanner** lấy mã mới. Mỗi người tối đa 3 máy.
- **Nhân viên nghỉ việc**: TP khóa tài khoản GM Scanner; trong khung AI Zalo Maps của nhân viên đó bấm **Gỡ** máy và **Hủy liên kết** Telegram.
- Quyền xem: nhân viên chỉ thấy dữ liệu của mình; TP thấy toàn phòng.
