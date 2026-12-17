-- AI Zalo Maps: khu vực đã quét (bản đồ nhiệt). Chỉ máy chủ đọc/ghi (service role), giống các bảng zm_ khác.
create table if not exists public.zm_scans (
  id bigserial primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  job_id text not null,
  keywords text not null default '',
  area text not null default '',
  street text not null default '',
  provinces text[] not null default '{}',
  wards text[] not null default '{}',
  places integer not null default 0,
  phones integer not null default 0,
  points jsonb not null default '[]'::jsonb,   -- [[lat,lng], ...] làm tròn 4 chữ số
  started_at timestamptz,
  finished_at timestamptz not null default now(),
  unique (profile_id, job_id)
);
create index if not exists zm_scans_finished on public.zm_scans (finished_at desc);
alter table public.zm_scans enable row level security;
drop policy if exists zm_scans_server_only on public.zm_scans;
create policy zm_scans_server_only on public.zm_scans for all to authenticated using (false) with check (false);
revoke all on public.zm_scans from anon;
