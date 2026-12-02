create table public.inventory_records (
 id uuid primary key,
 owner_id uuid not null references public.profiles(id),
 data jsonb not null,
 revision integer not null default 1 check (revision > 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index inventory_records_owner_created on public.inventory_records(owner_id,created_at desc);
alter table public.inventory_records enable row level security;
revoke all on public.inventory_records from anon, authenticated;
grant select on public.inventory_records to authenticated;
grant all on public.inventory_records to service_role;
create policy "Owner or manager reads materials" on public.inventory_records for select to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('manager','lead','staff') and (p.role='manager' or inventory_records.owner_id=p.id))
);
