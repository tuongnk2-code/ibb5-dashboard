-- Thông báo điện thoại "Bản tin sáng": ghi ngày đã gửi theo từng thiết bị để mỗi ngày chỉ gửi một lần.
-- Chạy TRƯỚC khi triển khai lại Edge Function ibb5-phone-push.
alter table public.push_subscriptions add column if not exists last_brief_day date;
