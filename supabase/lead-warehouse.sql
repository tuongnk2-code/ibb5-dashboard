-- Separate from private KHTN, contracts, worker tasks and messaging campaigns.
create table public.lead_warehouse(
 id uuid primary key, data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<50000),
 identity text not null unique, search_text text not null,
 place_id text generated always as (nullif(data->>'place_id','')) stored unique,
 revision integer not null default 1,
 created_by uuid not null references public.profiles(id),updated_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index lead_warehouse_recent on public.lead_warehouse(updated_at desc,id);
create index lead_warehouse_area on public.lead_warehouse((data->>'province'),(data->>'ward'));
create index lead_warehouse_category on public.lead_warehouse((data->>'category'));
create index lead_warehouse_phone on public.lead_warehouse((data->>'phone_status'));
create table public.lead_warehouse_history(
 id bigint generated always as identity primary key,lead_id uuid not null references public.lead_warehouse(id),
 revision integer not null,action text not null,actor_id uuid not null references public.profiles(id),
 previous_data jsonb,created_at timestamptz not null default now(),unique(lead_id,revision)
);
alter table public.lead_warehouse enable row level security;
alter table public.lead_warehouse_history enable row level security;
revoke all on public.lead_warehouse,public.lead_warehouse_history from public,anon,authenticated;
grant all on public.lead_warehouse,public.lead_warehouse_history to service_role;
grant usage,select on sequence public.lead_warehouse_history_id_seq to service_role;
create policy warehouse_server_only on public.lead_warehouse for all to authenticated using(false) with check(false);
create policy warehouse_history_server_only on public.lead_warehouse_history for all to authenticated using(false) with check(false);
create function public.save_warehouse_leads(p_actor uuid,p_action text,p_items jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare item jsonb;r public.lead_warehouse%rowtype;old_data jsonb;results jsonb:='[]';
begin
 if not exists(select 1 from public.profiles where id=p_actor and role='manager') then raise exception using errcode='42501',message='Không có quyền quản lý kho dữ liệu.';end if;
 if p_action not in('create','import','update') or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 or (p_action='update' and jsonb_array_length(p_items)<>1) then raise exception 'Yêu cầu không hợp lệ.';end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if coalesce(length(trim(item->'data'->>'name')),0)=0 or length(item->>'identity')<>64 then raise exception 'Thiếu tên hoặc mã đối chiếu.';end if;
  if p_action='update' then
   select * into r from public.lead_warehouse where id=(item->>'id')::uuid for update;
   if not found then raise exception 'Không tìm thấy hồ sơ.';end if;
   if r.revision<>(item->>'revision')::integer then raise exception using errcode='40001',message='Hồ sơ vừa thay đổi.';end if;
   old_data:=r.data;
   update public.lead_warehouse set data=item->'data',identity=item->>'identity',search_text=item->>'search_text',revision=revision+1,updated_by=p_actor,updated_at=now() where id=r.id returning * into r;
   insert into public.lead_warehouse_history(lead_id,revision,action,actor_id,previous_data) values(r.id,r.revision,'update',p_actor,old_data);
   results:=results||jsonb_build_array(jsonb_build_object('id',r.id,'result','updated'));
  else
   insert into public.lead_warehouse(id,data,identity,search_text,created_by,updated_by) values((item->>'id')::uuid,item->'data',item->>'identity',item->>'search_text',p_actor,p_actor) on conflict do nothing returning * into r;
   if found then
    insert into public.lead_warehouse_history(lead_id,revision,action,actor_id) values(r.id,1,'create',p_actor);
    results:=results||jsonb_build_array(jsonb_build_object('id',r.id,'result','created'));
   else
    select * into r from public.lead_warehouse where id=(item->>'id')::uuid or identity=item->>'identity' or (place_id is not null and place_id=item->'data'->>'place_id') order by created_at limit 1;
    results:=results||jsonb_build_array(jsonb_build_object('id',r.id,'result','duplicate'));
   end if;
  end if;
 end loop;return results;
end $$;
revoke all on function public.save_warehouse_leads(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_warehouse_leads(uuid,text,jsonb) to service_role;
