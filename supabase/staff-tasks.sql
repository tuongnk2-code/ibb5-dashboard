-- Giao việc từ chuông thông báo: Trưởng phòng giao cho nhân sự / bầy / cả phòng; Trưởng Bầy giao trong bầy.
begin;
create table public.staff_tasks (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(btrim(title)) between 1 and 200),
 body text not null default '' check (char_length(body) <= 2000),
 due_date date,
 scope text not null check (scope in ('person','team','all')),
 target_team smallint check (target_team between 1 and 9),
 created_by uuid not null references public.profiles(id) on delete cascade,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 cancelled_at timestamptz,
 unique(created_by,request_id)
);
create index staff_tasks_creator_idx on public.staff_tasks(created_by,created_at desc);
create table public.staff_task_assignees (
 task_id uuid not null references public.staff_tasks(id) on delete cascade,
 assignee_id uuid not null references public.profiles(id) on delete cascade,
 seen_at timestamptz,
 done_at timestamptz,
 done_note text check (done_note is null or char_length(done_note) <= 1000),
 primary key(task_id,assignee_id)
);
create index staff_task_assignees_inbox_idx on public.staff_task_assignees(assignee_id,done_at nulls first);
alter table public.staff_tasks enable row level security;
alter table public.staff_task_assignees enable row level security;
revoke all on public.staff_tasks,public.staff_task_assignees from public,anon,authenticated;
grant select,insert,update on public.staff_tasks to service_role;
grant select,insert,update on public.staff_task_assignees to service_role;
-- Task and its recipients are saved in one transaction; retrying the same request returns the first task.
create function public.create_staff_task(p_title text,p_body text,p_due date,p_scope text,p_team smallint,p_creator uuid,p_request uuid,p_assignees uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 select id into v_id from public.staff_tasks where created_by=p_creator and request_id=p_request;
 if v_id is not null then return v_id; end if;
 if coalesce(array_length(p_assignees,1),0)=0 then raise exception 'no assignees'; end if;
 insert into public.staff_tasks(title,body,due_date,scope,target_team,created_by,request_id)
 values(p_title,p_body,p_due,p_scope,p_team,p_creator,p_request) returning id into v_id;
 insert into public.staff_task_assignees(task_id,assignee_id) select v_id,unnest(p_assignees) on conflict do nothing;
 return v_id;
end;
$$;
revoke all on function public.create_staff_task(text,text,date,text,smallint,uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.create_staff_task(text,text,date,text,smallint,uuid,uuid,uuid[]) to service_role;
commit;
