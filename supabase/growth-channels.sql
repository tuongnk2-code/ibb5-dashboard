-- KÊNH TĂNG TRƯỞNG (anh Tường duyệt 18/12/2026): Radar nhà mới · Săn doanh nghiệp vừa thành lập · Hàng xóm vừa lắp · Chiến dịch tự học.
-- Dữ liệu chỉ đọc/ghi qua API máy chủ (service role); không mở quyền cho anon/authenticated.

-- Điểm phát hiện: tin công khai (news), ô vệ tinh có nhà mới (satellite), doanh nghiệp mới thành lập (business)
create table if not exists public.growth_items (
  id bigserial primary key,
  kind text not null check (kind in ('news', 'satellite', 'business')),
  ext_id text not null,
  title text not null,
  url text,
  place text,
  ward text,
  lat double precision,
  lng double precision,
  score real,
  info jsonb not null default '{}'::jsonb,
  published_at timestamptz,
  owner_id uuid references public.profiles(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'assigned', 'contacted', 'won', 'skip')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, ext_id)
);
create index if not exists growth_items_kind_created on public.growth_items(kind, created_at desc);
create index if not exists growth_items_owner on public.growth_items(owner_id);

-- Link/mã giới thiệu: đối tác (nhà thầu, cửa hàng VLXD…), hàng xóm của HĐ vừa lắp, link riêng của nhân sự
create table if not exists public.growth_partners (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{6,16}$'),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('partner', 'neighbor', 'staff')),
  name text not null,
  phone text,
  note text,
  item_id bigint references public.growth_items(id) on delete set null,
  ref text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists growth_partners_owner on public.growth_partners(owner_id);

-- Khách tự để lại số qua link/QR → đồng thời vào outreach_contacts để áp quy tắc nhắc 5/10/15 phút
create table if not exists public.growth_leads (
  id bigserial primary key,
  partner_id uuid references public.growth_partners(id) on delete set null,
  owner_id uuid references public.profiles(id) on delete set null,
  name text,
  phone text not null check (phone ~ '^0[35789][0-9]{8}$'),
  need text,
  address text,
  contact_id bigint,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists growth_leads_partner on public.growth_leads(partner_id);
create index if not exists growth_leads_ip on public.growth_leads(ip_hash, created_at desc);

alter table public.growth_items enable row level security;
alter table public.growth_partners enable row level security;
alter table public.growth_leads enable row level security;
revoke all on public.growth_items, public.growth_partners, public.growth_leads from anon, authenticated;

-- Chiến dịch nhận khách giới thiệu: cho phép mã gt-… và nguồn 'referral' (giữ nguyên các giá trị cũ)
alter table public.outreach_campaigns drop constraint if exists outreach_campaigns_id_check;
alter table public.outreach_campaigns add constraint outreach_campaigns_id_check check (id ~ '^(cc|tz|gt)-[0-9]{1,15}$');
alter table public.outreach_campaigns drop constraint if exists outreach_campaigns_source_check;
alter table public.outreach_campaigns add constraint outreach_campaigns_source_check check (source = any (array['maps', 'import', 'referral']));
