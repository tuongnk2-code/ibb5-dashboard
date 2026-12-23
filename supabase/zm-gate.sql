-- Bot Kiểm duyệt (anh Tường chốt 23/12/2026): nhật ký mỗi lượt soát trước khi gửi Zalo (Chốt Care + Top Zalo).
-- Chỉ lưu SỐ LƯỢNG và kết quả, không lưu số điện thoại. Chỉ máy chủ (service role) đọc/ghi.
-- Trang tính số chặn: khóa 'zm_blocklist' trong growth_settings {sheet_id, gid} – đặt trực tiếp trên Supabase, KHÔNG ghi link vào mã nguồn.
create table if not exists public.zm_gate_checks(
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 stage text not null check (stage in ('plan','send','file','run','test','manual')),
 tool text not null default 'chot_care' check (tool in ('chot_care','top_zalo')),
 source text not null default 'maps' check (source in ('maps','import')),
 result text not null check (result in ('pass','return','alert')),
 total integer not null default 0,
 blocked integer not null default 0,
 others integer not null default 0,
 over integer not null default 0,
 passed integer not null default 0,
 block_total integer not null default 0,
 reason text not null default '' check (char_length(reason) <= 300),
 created_at timestamptz not null default now()
);
create index if not exists zm_gate_checks_day on public.zm_gate_checks (created_at desc);
create index if not exists zm_gate_checks_owner on public.zm_gate_checks (profile_id, created_at desc);
alter table public.zm_gate_checks enable row level security;
revoke all on public.zm_gate_checks from anon, authenticated;

-- Chốt 1 – soát sau khi quét data (23/12/2026). stage 'scan': total = số lượt tìm (hoặc số tỉnh của ca tự động), passed = đã đủ, blocked = còn thiếu,
-- others = địa điểm ngoài địa bàn, over = lần quét lại thứ mấy; result 'redo' = bot đang cho quét lại phần thiếu.
alter table public.zm_gate_checks add column if not exists job_id text not null default '' check (char_length(job_id) <= 60);
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_stage_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_stage_check check (stage in ('scan','plan','send','file','run','test','manual'));
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_result_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_result_check check (result in ('pass','redo','return','alert'));
