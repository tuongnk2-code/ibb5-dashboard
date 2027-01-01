-- Kênh "Doanh nghiệp mới" quét toàn quốc (anh Tường duyệt 18/12/2026): thêm tỉnh/thành để lọc và so khớp Maps theo tỉnh.
alter table public.growth_items add column if not exists province text;
update public.growth_items set province = 'Da-Nang' where kind = 'business' and province is null;
create index if not exists growth_items_biz_day on public.growth_items (kind, province, published_at desc);

-- Khóa bí mật cho pg_cron gọi lịch quét (chỉ máy chủ đọc được: RLS bật, không có policy)
create table if not exists public.growth_cron (singleton boolean primary key default true check (singleton), secret text not null default encode(gen_random_bytes(24),'hex'));
alter table public.growth_cron enable row level security;
revoke all on public.growth_cron from anon, authenticated;
insert into public.growth_cron default values on conflict do nothing;

-- Đếm DN theo tỉnh (nút chọn tỉnh)
create or replace function public.growth_province_counts(p_since timestamptz)
returns table(province text, total bigint, phones bigint, unassigned bigint, todo bigint)
language sql stable security definer set search_path = public as $$
  select province, count(*), count(*) filter (where regexp_replace(regexp_replace(coalesce(info->'maps'->>'phone',''),'[^0-9+]','','g'),'^(\+84|84)0?','0') ~ '^0[35789][0-9]{8}$'),   -- chỉ di động (01/01/2027)
         count(*) filter (where owner_id is null), count(*) filter (where info->'maps' is null and coalesce((info->>'branch')::boolean,false) = false)
  from growth_items where kind = 'business' and published_at >= p_since group by province $$;
revoke all on function public.growth_province_counts(timestamptz) from public, anon, authenticated;
grant execute on function public.growth_province_counts(timestamptz) to service_role;

-- Lịch: 3 phút/lần cả ngày đêm (31/12/2026: máy TP bật trước 08:00 cũng phải chạy bù). Máy chủ tự quyết ca nào đến giờ, ca nào đã xong.
select cron.schedule('growth-daily', '*/3 * * * *', $$
  select net.http_post(url := 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=gtick',
    headers := jsonb_build_object('Content-Type','application/json','x-growth-secret', c.secret), body := '{}'::jsonb, timeout_milliseconds := 60000)
  from public.growth_cron c where c.singleton $$);

-- Cài đặt riêng của Kênh khai thác (outreach_settings chỉ cho khóa 'commission')
create table if not exists public.growth_settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.growth_settings enable row level security;
revoke all on public.growth_settings from anon, authenticated;
