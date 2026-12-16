-- Cảm xúc kiểu Facebook trên từng tin trao đổi của việc (mỗi người 1 cảm xúc / tin).
-- Chỉ API máy chủ (service_role) đọc/ghi; client không truy cập trực tiếp.
begin;
create table if not exists public.staff_task_reactions (
 message_id uuid not null references public.staff_task_messages(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('like','love','haha','wow','sad','angry')),
 created_at timestamptz not null default now(),
 primary key(message_id,user_id)
);
alter table public.staff_task_reactions enable row level security;
revoke all on public.staff_task_reactions from public,anon,authenticated;
grant select,insert,update,delete on public.staff_task_reactions to service_role;
commit;
