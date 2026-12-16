-- Tiếp cận Zalo (Digital Worker): chiến dịch gửi qua Chốt Care và phản hồi của KHTN / đối tác.
-- Dữ liệu do tổng đài trên máy Trưởng phòng đẩy lên bằng khóa riêng (chỉ lưu mã băm SHA-256 của khóa).
-- Chỉ máy chủ (service role) đọc/ghi; trình duyệt đi qua /api/lead-warehouse?mode=outreach có kiểm tra Trưởng phòng.
begin;
create table public.outreach_ingest_keys(
 id uuid primary key default gen_random_uuid(),
 name text not null,
 key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
 actor_id uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 last_used_at timestamptz,
 revoked_at timestamptz
);
create table public.outreach_campaigns(
 id text primary key check (id ~ '^cc-[0-9]{1,12}$'),
 cc_id bigint not null unique,
 name text not null,
 segment text not null check (segment in ('partner','customer')),
 is_test boolean not null default false,
 template_id bigint,
 template_name text not null default '',
 keywords text not null default '',
 area text not null default '',
 created_by text not null default '',
 started_at timestamptz not null,
 phones_count integer not null default 0 check (phones_count >= 0),
 sent_success integer,
 sent_failed integer,
 cc_status integer,
 updated_at timestamptz not null default now()
);
create table public.outreach_contacts(
 id bigint generated always as identity primary key,
 campaign_id text not null references public.outreach_campaigns(id) on delete cascade,
 phone text not null check (phone ~ '^0[35789][0-9]{8}$'),
 place_id text,
 name text not null default '',
 category text not null default '',
 model text not null default '',
 offer text not null default '',
 address text not null default '',
 ward text not null default '',
 province text not null default '',
 maps_url text not null default '',
 status text not null default 'sent' check (status in ('sent','replied','agreed','assigned','won','lost')),
 first_reply_at timestamptz,
 last_reply_at timestamptz,
 reply_count integer not null default 0,
 reply_text text not null default '',
 zalo_account text not null default '',
 note text not null default '',
 assigned_to uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 unique (campaign_id, phone)
);
create index outreach_contacts_status on public.outreach_contacts(status, last_reply_at desc);
create index outreach_contacts_phone on public.outreach_contacts(phone);
create index outreach_campaigns_recent on public.outreach_campaigns(started_at desc);

alter table public.outreach_ingest_keys enable row level security;
alter table public.outreach_campaigns enable row level security;
alter table public.outreach_contacts enable row level security;
revoke all on public.outreach_ingest_keys, public.outreach_campaigns, public.outreach_contacts from public, anon, authenticated;
grant all on public.outreach_ingest_keys, public.outreach_campaigns, public.outreach_contacts to service_role;
grant usage, select on sequence public.outreach_contacts_id_seq to service_role;
create policy outreach_keys_server_only on public.outreach_ingest_keys for all to authenticated using (false) with check (false);
create policy outreach_campaigns_server_only on public.outreach_campaigns for all to authenticated using (false) with check (false);
create policy outreach_contacts_server_only on public.outreach_contacts for all to authenticated using (false) with check (false);
commit;

-- 16/12/2026: AI gợi ý trả lời + chính sách hoa hồng (sửa trên dashboard)
alter table public.outreach_contacts
 add column ai_intent text not null default '', add column ai_reply text not null default '',
 add column ai_package text not null default '', add column ai_next text not null default '',
 add column ai_for text, add column ai_at timestamptz;
create table public.outreach_settings(key text primary key check (key in ('commission')), value jsonb not null,
 updated_at timestamptz not null default now(), updated_by uuid references public.profiles(id));
alter table public.outreach_settings enable row level security;
revoke all on public.outreach_settings from public, anon, authenticated;
grant all on public.outreach_settings to service_role;
create policy outreach_settings_server_only on public.outreach_settings for all to authenticated using (false) with check (false);
insert into public.outreach_settings(key, value) values ('commission', '[{"service":"Combo (ITN + FPL)","amount":400000,"unit":"Combo"},{"service":"Internet Only","amount":300000,"unit":"Dịch vụ"}]'::jsonb);
