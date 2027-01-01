-- Doanh nghiệp mới chỉ giữ DN có SĐT di động (anh Tường duyệt xóa 01/01/2027).
-- growth_skip: chỉ nhớ mã số thuế của DN đã bỏ để máy không quét và tra Maps lại. Chỉ máy chủ đọc/ghi.
create table if not exists public.growth_skip (
  ext_id text primary key,
  reason text not null check (reason in ('phone', 'branch')),   -- phone = đã tra Maps, không có di động; branch = chi nhánh, không tra
  first_seen timestamptz not null default now(),
  at timestamptz not null default now()
);
create index if not exists growth_skip_at on public.growth_skip (at);
alter table public.growth_skip enable row level security;
revoke all on public.growth_skip from anon, authenticated;
grant select, insert, update, delete on public.growth_skip to service_role;

-- Xóa DN không có di động. KHÔNG đụng: khách đã giao, có ghi chú, đã cập nhật tình trạng; DN chưa tra Maps; DN vừa tra (sau p_before, FTQ AI còn soát).
create or replace function public.growth_purge(p_before timestamptz)
returns table(reason text, n bigint)
language sql security definer set search_path = public as $$
  with gone as (
    delete from growth_items g
    where g.kind = 'business' and g.owner_id is null and g.status = 'new' and g.note is null and g.care_at is null
      and jsonb_array_length(coalesce(g.care_log, '[]'::jsonb)) = 0
      and case when jsonb_typeof(g.info->'maps') = 'object'
               then g.updated_at < p_before and regexp_replace(regexp_replace(coalesce(g.info->'maps'->>'phone',''),'[^0-9+]','','g'),'^(\+84|84)0?','0') !~ '^0[35789][0-9]{8}$'
               else g.info->>'branch' = 'true' end
    returning g.ext_id, g.created_at, g.info
  ), kept as (
    insert into growth_skip (ext_id, reason, first_seen, at)
    select ext_id, case when jsonb_typeof(info->'maps') = 'object' then 'phone' else 'branch' end, created_at, coalesce((info->'maps'->>'at')::timestamptz, now()) from gone
    on conflict (ext_id) do update set at = excluded.at
    returning growth_skip.reason
  ) select kept.reason, count(*) from kept group by 1 $$;
revoke all on function public.growth_purge(timestamptz) from public, anon, authenticated;
grant execute on function public.growth_purge(timestamptz) to service_role;
