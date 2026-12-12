# Giao việc trong chuông thông báo

- **Ai giao:** Trưởng phòng giao cho cả phòng, một bầy hoặc từng nhân sự. Trưởng Bầy giao cho cả bầy mình hoặc từng nhân sự trong bầy. Nhân viên và CTV không giao việc; CTV không nhận việc.
- **Nhận việc:** chuông → tab **Chưa xem** → mục **Việc được giao** (việc quá hạn viền đỏ). Bấm **Báo đã xong**, ghi chú kết quả nếu cần. Việc đã xong nằm ở tab **Đã xem** (30 ngày gần nhất), có nút **Chưa xong, làm lại**.
- **Theo dõi:** tab **Việc đã giao** (chỉ Trưởng phòng/Trưởng Bầy) có mẫu **+ Giao việc mới** và danh sách việc với tiến độ `x/y xong`. Bấm tiến độ để xem từng người: Chưa xem / Đã xem, đang làm / Đã xong + ghi chú. Người giao hoặc Trưởng phòng có thể **Hủy việc**. Trưởng phòng thấy cả việc do Trưởng Bầy giao.
- **Số trên chuông:** cộng thêm số việc mới chưa mở xem. Mở chuông là ghi nhận đã xem (việc vẫn nằm trong danh sách đến khi báo xong).
- Danh sách người nhận được chốt lúc giao (đổi bầy sau đó không làm thay đổi việc cũ). Phạm vi bầy lấy theo `js/staffRoster.js`.
- **Máy chủ:** API dùng chung `api/report-comments.js` (nhánh `tasks=mine` / `action: task-*`, code ở `api/_staffTasks.js`) để không tăng số serverless function. Bảng `staff_tasks`, `staff_task_assignees` và hàm `create_staff_task` trong `supabase/staff-tasks.sql`; RLS bật, chỉ service role truy cập. Khi SQL chưa chạy, API trả 503 và giao diện ẩn phần giao việc. Đã áp dụng vào dự án hiện tại ngày 12/12/2026 (kiểm tra: RLS bật, anon/authenticated không có quyền SELECT, hàm `create_staff_task` tồn tại).
- Chưa có: thông báo đẩy ra điện thoại cho việc mới (bộ gửi push hiện chỉ tính phản hồi và cảnh báo HĐ).
- Kiểm tra: `node --test tests/staff-tasks.test.js`.
