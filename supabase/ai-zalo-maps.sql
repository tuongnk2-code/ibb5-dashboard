-- AI Zalo Maps – giai đoạn 1 (17/12/2026): bot Telegram chung trên dashboard, mỗi nhân viên một máy GM Scanner,
-- hàng lệnh, nhật ký hoạt động (VP ảo) và sổ liên hệ chung toàn phòng (chống 2 người nhắn cùng 1 khách).
-- Mọi bảng chỉ cho service role. Riêng 2 hàm zm_poll / zm_setup mở cho anon nhưng bắt buộc mã bí mật (lưu dạng SHA-256).

create table public.zm_secrets(key text primary key check (key in ('telegram_bot_token','telegram_webhook_secret')), value text not null, updated_at timestamptz not null default now());
create table public.zm_setup_codes(code_hash text primary key, expires_at timestamptz not null, used_at timestamptz);
create table public.zm_telegram_links(
 chat_id bigint primary key, profile_id uuid not null unique references public.profiles(id) on delete cascade,
 tg_name text not null default '', linked_at timestamptz not null default now());
create table public.zm_link_codes(
 code_hash text primary key, profile_id uuid not null references public.profiles(id) on delete cascade,
 expires_at timestamptz not null, used_at timestamptz);
create table public.zm_devices(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null references public.profiles(id) on delete cascade,
 name text not null default 'GM Scanner', key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
 tool text not null default 'chot_care' check (tool in ('chot_care','top_zalo')),
 status jsonb not null default '{}'::jsonb, version text not null default '',
 created_at timestamptz not null default now(), last_seen timestamptz, revoked_at timestamptz);
create index zm_devices_profile on public.zm_devices(profile_id) where revoked_at is null;
create table public.zm_commands(
 id bigint generated always as identity primary key, profile_id uuid not null references public.profiles(id) on delete cascade,
 chat_id bigint, type text not null, args jsonb not null default '{}'::jsonb,
 status text not null default 'queued' check (status in ('queued','claimed','done','expired')),
 device_id uuid references public.zm_devices(id) on delete set null, result jsonb,
 created_at timestamptz not null default now(), claimed_at timestamptz, done_at timestamptz);
create index zm_commands_queue on public.zm_commands(profile_id, id) where status = 'queued';
create table public.zm_events(
 id bigint generated always as identity primary key, profile_id uuid references public.profiles(id) on delete cascade,
 kind text not null, text text not null default '', created_at timestamptz not null default now());
create index zm_events_recent on public.zm_events(created_at desc);
create table public.outreach_registry(
 phone text primary key check (phone ~ '^0[35789][0-9]{8}$'), owner_id uuid references public.profiles(id) on delete set null,
 campaign_id text, tool text not null default 'chot_care', contacted_at timestamptz not null default now());

alter table public.outreach_campaigns add column owner_id uuid references public.profiles(id), add column tool text not null default 'chot_care' check (tool in ('chot_care','top_zalo'));
alter table public.outreach_campaigns drop constraint outreach_campaigns_id_check;
alter table public.outreach_campaigns add constraint outreach_campaigns_id_check check (id ~ '^(cc|tz)-[0-9]{1,15}$');
alter table public.outreach_campaigns alter column cc_id drop not null;
update public.outreach_campaigns set owner_id = 'd53fc189-8fe9-4be7-b8d6-325c07fcc6de' where owner_id is null;
create index outreach_campaigns_owner on public.outreach_campaigns(owner_id, started_at desc);

do $$ declare t text; begin
 foreach t in array array['zm_secrets','zm_setup_codes','zm_telegram_links','zm_link_codes','zm_devices','zm_commands','zm_events','outreach_registry'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('revoke all on public.%I from public, anon, authenticated', t);
  execute format('grant all on public.%I to service_role', t);
  execute format('create policy %I on public.%I for all to authenticated using (false) with check (false)', t || '_server_only', t);
 end loop; end $$;
grant usage, select on all sequences in schema public to service_role;

-- Máy GM Scanner hỏi lệnh (~4–15 giây/lần): cập nhật trạng thái + nhận 1 lệnh đang chờ của đúng nhân viên.
create or replace function public.zm_poll(p_key text, p_status jsonb default '{}'::jsonb, p_version text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d public.zm_devices; c public.zm_commands;
begin
 if p_key is null or length(p_key) < 32 or length(p_key) > 200 then return jsonb_build_object('error','key'); end if;
 select * into d from public.zm_devices where key_hash = encode(digest(p_key,'sha256'),'hex') and revoked_at is null;
 if not found then return jsonb_build_object('error','key'); end if;
 update public.zm_devices set last_seen = now(), status = case when p_status is null or length(p_status::text) > 4000 then '{}'::jsonb else p_status end, version = left(coalesce(p_version,''), 20) where id = d.id;
 update public.zm_commands set status = 'expired' where profile_id = d.profile_id and status = 'queued' and created_at < now() - interval '15 minutes';
 select * into c from public.zm_commands where profile_id = d.profile_id and status = 'queued' order by id limit 1 for update skip locked;
 if not found then return jsonb_build_object('ok', true, 'tool', d.tool); end if;
 update public.zm_commands set status = 'claimed', claimed_at = now(), device_id = d.id where id = c.id;
 return jsonb_build_object('ok', true, 'tool', d.tool, 'cmd', jsonb_build_object('id', c.id, 'type', c.type, 'args', c.args));
end $$;
revoke all on function public.zm_poll(text, jsonb, text) from public;
grant execute on function public.zm_poll(text, jsonb, text) to anon, authenticated, service_role;

-- Cài đặt 1 lần từ máy TP: lưu token bot + mã webhook mà không đưa token qua chat hay Git.
create or replace function public.zm_setup(p_code text, p_token text, p_webhook_secret text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
 update public.zm_setup_codes set used_at = now() where code_hash = encode(digest(coalesce(p_code,''),'sha256'),'hex') and used_at is null and expires_at > now();
 if not found then return false; end if;
 if p_token !~ '^[0-9]{6,12}:[A-Za-z0-9_-]{30,60}$' or p_webhook_secret !~ '^[A-Za-z0-9_-]{32,255}$' then raise exception 'Sai định dạng'; end if;
 insert into public.zm_secrets(key, value) values ('telegram_bot_token', p_token), ('telegram_webhook_secret', p_webhook_secret)
 on conflict (key) do update set value = excluded.value, updated_at = now();
 return true;
end $$;
revoke all on function public.zm_setup(text, text, text) from public;
grant execute on function public.zm_setup(text, text, text) to anon, service_role;

-- Giữ chỗ số điện thoại trong sổ chung: số chưa ai nhắn, hoặc đã quá p_days ngày, hoặc chính mình → được nhận.
create or replace function public.zm_reserve(p_owner uuid, p_campaign text, p_tool text, p_phones text[], p_days int default 60, p_commit boolean default true)
returns table(phone text, allowed boolean, owner_id uuid, contacted_at timestamptz) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare ph text; r public.outreach_registry;
begin
 foreach ph in array p_phones loop
  continue when ph !~ '^0[35789][0-9]{8}$';
  select * into r from public.outreach_registry o where o.phone = ph for update;
  if not found or r.owner_id = p_owner or r.contacted_at < now() - make_interval(days => p_days) then
   if p_commit then
    insert into public.outreach_registry(phone, owner_id, campaign_id, tool, contacted_at) values (ph, p_owner, p_campaign, p_tool, now())
    on conflict (phone) do update set owner_id = excluded.owner_id, campaign_id = excluded.campaign_id, tool = excluded.tool, contacted_at = now();
   end if;
   phone := ph; allowed := true; owner_id := p_owner; contacted_at := now(); return next;
  else
   phone := ph; allowed := false; owner_id := r.owner_id; contacted_at := r.contacted_at; return next;
  end if;
 end loop;
end $$;
revoke all on function public.zm_reserve(uuid, text, text, text[], int, boolean) from public, anon, authenticated;
grant execute on function public.zm_reserve(uuid, text, text, text[], int, boolean) to service_role;

-- 17/12/2026: chiến dịch nhân viên tự nạp data (không qua quét Maps) – Chốt Care tự tạo / file Top Zalo gửi bot
alter table public.outreach_campaigns add column if not exists source text not null default 'maps';
alter table public.outreach_campaigns drop constraint if exists outreach_campaigns_source_check;
alter table public.outreach_campaigns add constraint outreach_campaigns_source_check check (source in ('maps','import'));
