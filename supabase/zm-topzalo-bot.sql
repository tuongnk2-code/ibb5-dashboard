-- Trợ lý Top Zalo (22/12/2026): chương trình trên máy nhân sự tự điền danh sách số + nội dung kịch bản + ảnh vào Top Zalo,
-- chỉ bấm "Chạy gửi" khi nhân sự gõ /chaytz trên Telegram. Dùng chung mã kết nối của máy "Theo dõi Top Zalo".
-- Lệnh cho trợ lý có type bắt đầu bằng tz_ (tz_fill, tz_run, tz_stop): GM Scanner (zm_poll) không nhận các lệnh này.

alter table public.zm_devices
  add column if not exists bot_seen timestamptz,
  add column if not exists bot_version text not null default '',
  add column if not exists bot_status jsonb not null default '{}'::jsonb;

-- GM Scanner: như cũ nhưng bỏ qua lệnh tz_
create or replace function public.zm_poll(p_key text, p_status jsonb default '{}'::jsonb, p_version text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d public.zm_devices; c public.zm_commands;
begin
 if p_key is null or length(p_key) < 32 or length(p_key) > 200 then return jsonb_build_object('error','key'); end if;
 select * into d from public.zm_devices where key_hash = encode(digest(p_key,'sha256'),'hex') and revoked_at is null;
 if not found then return jsonb_build_object('error','key'); end if;
 update public.zm_devices set last_seen = now(), status = case when p_status is null or length(p_status::text) > 4000 then '{}'::jsonb else p_status end, version = left(coalesce(p_version,''), 20) where id = d.id;
 update public.zm_commands set status = 'expired' where profile_id = d.profile_id and status = 'queued' and created_at < now() - interval '15 minutes';
 select * into c from public.zm_commands where profile_id = d.profile_id and status = 'queued' and type not like 'tz\_%' order by id limit 1 for update skip locked;
 if not found then return jsonb_build_object('ok', true, 'tool', d.tool); end if;
 update public.zm_commands set status = 'claimed', claimed_at = now(), device_id = d.id where id = c.id;
 return jsonb_build_object('ok', true, 'tool', d.tool, 'cmd', jsonb_build_object('id', c.id, 'type', c.type, 'args', c.args));
end $$;

-- Trợ lý Top Zalo hỏi lệnh (~10 giây/lần): chỉ máy "Theo dõi Top Zalo", chỉ nhận lệnh tz_ của đúng nhân sự
create or replace function public.zm_tz_poll(p_key text, p_status jsonb default '{}'::jsonb, p_version text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d public.zm_devices; c public.zm_commands;
begin
 if p_key is null or length(p_key) < 32 or length(p_key) > 200 then return jsonb_build_object('error','key'); end if;
 select * into d from public.zm_devices where key_hash = encode(digest(p_key,'sha256'),'hex') and revoked_at is null;
 if not found then return jsonb_build_object('error','key'); end if;
 if d.name not like 'Theo dõi Top Zalo%' then return jsonb_build_object('error','kind'); end if;
 update public.zm_devices set bot_seen = now(), bot_status = case when p_status is null or length(p_status::text) > 4000 then '{}'::jsonb else p_status end, bot_version = left(coalesce(p_version,''), 20) where id = d.id;
 update public.zm_commands set status = 'expired' where profile_id = d.profile_id and status = 'queued' and type like 'tz\_%' and created_at < now() - interval '15 minutes';
 select * into c from public.zm_commands where profile_id = d.profile_id and status = 'queued' and type like 'tz\_%' order by id limit 1 for update skip locked;
 if not found then return jsonb_build_object('ok', true); end if;
 update public.zm_commands set status = 'claimed', claimed_at = now(), device_id = d.id where id = c.id;
 return jsonb_build_object('ok', true, 'cmd', jsonb_build_object('id', c.id, 'type', c.type, 'args', c.args));
end $$;
revoke all on function public.zm_tz_poll(text, jsonb, text) from public;
grant execute on function public.zm_tz_poll(text, jsonb, text) to anon, authenticated, service_role;

-- Dọn định kỳ: bỏ thêm danh sách số / nội dung của lệnh điền Top Zalo sau 30 phút
create or replace function public.zm_cleanup()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int;
begin
  update public.zm_commands set args = args - 'sheet' - 'kho' - 'phones' - 'content' - 'images'
   where status <> 'queued' and created_at < now() - interval '30 minutes' and (args ? 'sheet' or args ? 'kho' or args ? 'phones');
  get diagnostics a = row_count;
  delete from public.zm_commands where created_at < now() - interval '30 days' and status <> 'queued';
  get diagnostics b = row_count;
  delete from public.outreach_registry where contacted_at < now() - interval '90 days';
  get diagnostics c = row_count;
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics d = row_count;
  return jsonb_build_object('args_cleared', a, 'commands_deleted', b, 'registry_deleted', c, 'cron_log_deleted', d);
end $$;
revoke all on function public.zm_cleanup() from public, anon, authenticated;
