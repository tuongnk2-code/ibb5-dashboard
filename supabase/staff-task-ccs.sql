-- Cc công việc: người được Cc chỉ nắm thông tin (không tính tiến độ, quá hạn, hồ sơ 360°), xem được trao đổi.
-- Đã áp dụng lên Supabase ngày 23/12/2026 (migration staff_task_ccs).
begin;
create table public.staff_task_ccs (
 task_id uuid not null references public.staff_tasks(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 seen_at timestamptz,
 created_at timestamptz not null default now(),
 primary key(task_id,user_id)
);
create index staff_task_ccs_inbox_idx on public.staff_task_ccs(user_id,created_at desc);
alter table public.staff_task_ccs enable row level security;
revoke all on public.staff_task_ccs from public,anon,authenticated;
grant select,insert,update on public.staff_task_ccs to service_role;
create function public.create_staff_task(p_title text,p_body text,p_due date,p_scope text,p_team smallint,p_creator uuid,p_request uuid,p_assignees uuid[],p_ccs uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 v_id := public.create_staff_task(p_title,p_body,p_due,p_scope,p_team,p_creator,p_request,p_assignees);
 insert into public.staff_task_ccs(task_id,user_id)
 select v_id,x from unnest(p_ccs) x
 where not exists(select 1 from public.staff_task_assignees a where a.task_id=v_id and a.assignee_id=x)
 on conflict do nothing;
 return v_id;
end;
$$;
revoke all on function public.create_staff_task(text,text,date,text,smallint,uuid,uuid,uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.create_staff_task(text,text,date,text,smallint,uuid,uuid,uuid[],uuid[]) to service_role;
create or replace function public.push_unread_state() returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
  select n.recipient_id,c.subject_id,count(*)::integer as unread,0 as tasks,0 as ccs,max(n.created_at) as latest
  from public.report_notifications n join public.report_comments c on c.id=n.comment_id
  where n.read_at is null and exists(select 1 from public.push_subscriptions p where p.user_id=n.recipient_id)
  group by n.recipient_id,c.subject_id
  union all
  select a.assignee_id,a.assignee_id,0,count(*)::integer,0,max(t.created_at)
  from public.staff_task_assignees a join public.staff_tasks t on t.id=a.task_id
  where a.seen_at is null and a.done_at is null and t.cancelled_at is null
   and exists(select 1 from public.push_subscriptions p where p.user_id=a.assignee_id)
  group by a.assignee_id
  union all
  select c.user_id,c.user_id,0,0,count(*)::integer,max(c.created_at)
  from public.staff_task_ccs c join public.staff_tasks t on t.id=c.task_id
  where c.seen_at is null and t.cancelled_at is null
   and exists(select 1 from public.push_subscriptions p where p.user_id=c.user_id)
  group by c.user_id
  union all
  select r.recipient_id,r.recipient_id,count(*)::integer,0,0,max(r.created_at) from (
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
create trigger phone_push_on_task_cc after insert on public.staff_task_ccs for each statement execute function public.request_phone_push();
notify pgrst, 'reload schema';
commit;
