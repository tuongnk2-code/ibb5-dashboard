-- Trao đổi riêng trên từng việc giữa người nhận việc và người giao (Trưởng phòng xem được mọi trao đổi).
-- Mỗi luồng = (task_id, assignee_id). Số chưa đọc dựa vào mốc đọc của từng bên trên staff_task_assignees.
begin;
create table public.staff_task_messages (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null,
 assignee_id uuid not null,
 author_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check (char_length(btrim(body)) between 1 and 2000),
 request_id uuid not null,
 created_at timestamptz not null default now(),
 unique(author_id,request_id),
 foreign key(task_id,assignee_id) references public.staff_task_assignees(task_id,assignee_id) on delete cascade
);
create index staff_task_messages_thread_idx on public.staff_task_messages(task_id,assignee_id,created_at);
alter table public.staff_task_assignees add column assignee_read_at timestamptz, add column creator_read_at timestamptz;
alter table public.staff_task_messages enable row level security;
revoke all on public.staff_task_messages from public,anon,authenticated;
grant select,insert on public.staff_task_messages to service_role;
-- Phản hồi trên việc được tính vào "phản hồi chưa đọc" của bộ gửi điện thoại (subject = chính người nhận).
create or replace function public.push_unread_state() returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
  select n.recipient_id,c.subject_id,count(*)::integer as unread,0 as tasks,max(n.created_at) as latest
  from public.report_notifications n join public.report_comments c on c.id=n.comment_id
  where n.read_at is null and exists(select 1 from public.push_subscriptions p where p.user_id=n.recipient_id)
  group by n.recipient_id,c.subject_id
  union all
  select a.assignee_id,a.assignee_id,0,count(*)::integer,max(t.created_at)
  from public.staff_task_assignees a join public.staff_tasks t on t.id=a.task_id
  where a.seen_at is null and a.done_at is null and t.cancelled_at is null
   and exists(select 1 from public.push_subscriptions p where p.user_id=a.assignee_id)
  group by a.assignee_id
  union all
  select r.recipient_id,r.recipient_id,count(*)::integer,0,max(r.created_at) from (
   select case when m.author_id=a.assignee_id then t.created_by else a.assignee_id end as recipient_id,m.created_at
   from public.staff_task_messages m
   join public.staff_task_assignees a on a.task_id=m.task_id and a.assignee_id=m.assignee_id
   join public.staff_tasks t on t.id=m.task_id
   where t.cancelled_at is null and (
    (m.author_id=a.assignee_id and m.author_id<>t.created_by and m.created_at>coalesce(a.creator_read_at,'-infinity'))
    or (m.author_id<>a.assignee_id and m.created_at>coalesce(a.assignee_read_at,'-infinity')))
  ) r where exists(select 1 from public.push_subscriptions p where p.user_id=r.recipient_id)
  group by r.recipient_id
 ) t;
$$;
create trigger phone_push_on_task_message after insert on public.staff_task_messages for each statement execute function public.request_phone_push();
commit;
