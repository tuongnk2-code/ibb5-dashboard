-- Doanh nghiệp mới: sale cập nhật tình trạng KH được giao (anh Tường yêu cầu 23/12/2026). Chỉ thêm cột và mở rộng danh sách trạng thái, không đổi dữ liệu cũ.
alter table public.growth_items add column if not exists care_at timestamptz;      -- lần cập nhật tình trạng gần nhất
alter table public.growth_items add column if not exists care_next timestamptz;    -- hẹn gọi lại
alter table public.growth_items add column if not exists care_log jsonb not null default '[]'::jsonb;   -- lịch sử: [{at,by,status,note,next}]
alter table public.growth_items drop constraint if exists growth_items_status_check;
alter table public.growth_items add constraint growth_items_status_check check (status in ('new', 'assigned', 'noanswer', 'callback', 'contacted', 'won', 'skip', 'wrong'));
