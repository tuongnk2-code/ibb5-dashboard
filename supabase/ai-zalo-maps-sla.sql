-- AI Zalo Maps – nhắc xử lý phản hồi khách (anh Tường chốt 17/12/2026):
--   5 phút nhắc nhân viên lần 1 · 10 phút nhắc lần 2 · 15 phút báo Trưởng phòng.
-- Chạy hoàn toàn trên Supabase (pg_cron mỗi phút + pg_net gửi Telegram), không gọi AI, không tốn token.
-- Đồng hồ bắt đầu từ lúc khách trả lời; nếu hệ thống phát hiện trễ (máy tắt…) thì tính từ lúc phát hiện trừ 3 phút,
-- để không phạt nhân viên vì lỗi máy.
-- "Đã xử lý" = nhân viên gõ /xong <SĐT> trên Telegram, hoặc đổi trạng thái / ghi chú trên dashboard.
alter table public.outreach_contacts
  add column if not exists handled_at timestamptz,
  add column if not exists sla_start timestamptz,
  add column if not exists sla_level smallint not null default 3;   -- 0 chưa nhắc · 1 · 2 · 3 đã báo TP hoặc đã xong
update public.outreach_contacts set sla_level = 3;                  -- phản hồi cũ trước khi bật: không nhắc
create index if not exists outreach_contacts_sla on public.outreach_contacts(sla_start) where sla_level < 3;

create or replace function public.zm_sla_reset() returns trigger language plpgsql set search_path = public as $$
begin
  if new.last_reply_at is not null and (tg_op = 'INSERT' or new.last_reply_at is distinct from old.last_reply_at) then
    new.sla_level := 0;
    new.sla_start := greatest(new.last_reply_at, now() - interval '3 minutes');
  end if;
  if new.handled_at is not null and new.last_reply_at is not null and new.handled_at >= new.last_reply_at then new.sla_level := 3; end if;
  return new;
end $$;
drop trigger if exists outreach_contacts_sla on public.outreach_contacts;
create trigger outreach_contacts_sla before insert or update of last_reply_at, handled_at on public.outreach_contacts
  for each row execute function public.zm_sla_reset();

create or replace function public.zm_tg_send(p_chat bigint, p_text text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_token text;
begin
  select value into v_token from public.zm_secrets where key = 'telegram_bot_token';
  if v_token is null or p_chat is null then return; end if;
  perform net.http_post(url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
    body := jsonb_build_object('chat_id', p_chat, 'text', left(p_text, 3900), 'disable_web_page_preview', true));
end $$;
revoke all on function public.zm_tg_send(bigint, text) from public, anon, authenticated;

create or replace function public.zm_sla_tick() returns int
language plpgsql security definer set search_path = public, extensions as $$
declare r record; v_lvl int; v_n int := 0; v_body text; v_tp record;
begin
  for r in
    select c.id, c.phone, c.name, c.reply_text, c.last_reply_at, c.sla_start, c.sla_level, k.is_test, k.owner_id,
           coalesce(p.full_name, p.acc, 'Nhân viên') as owner_name, l.chat_id,
           floor(extract(epoch from now() - c.sla_start) / 60)::int as mins
    from public.outreach_contacts c
    join public.outreach_campaigns k on k.id = c.campaign_id
    left join public.profiles p on p.id = k.owner_id
    left join public.zm_telegram_links l on l.profile_id = k.owner_id
    where c.sla_level < 3 and c.sla_start <= now() - interval '5 minutes'
    for update of c skip locked
  loop
    v_lvl := case when r.mins >= 15 then 3 when r.mins >= 10 then 2 else 1 end;
    if v_lvl <= r.sla_level then continue; end if;
    update public.outreach_contacts set sla_level = v_lvl where id = r.id;
    v_n := v_n + 1;
    v_body := coalesce(nullif(r.name, ''), r.phone) || ' · ' || r.phone || case when r.is_test then ' (gửi thử)' else '' end
      || E'\n💬 "' || left(coalesce(r.reply_text, ''), 300) || '"'
      || E'\nKhách trả lời lúc ' || to_char(r.last_reply_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI');
    if v_lvl = 1 then
      perform public.zm_tg_send(r.chat_id, E'⏰ NHẮC LẦN 1 – khách chờ ' || r.mins || E' phút\n' || v_body || E'\n\nTrả lời khách xong gõ: /xong ' || r.phone);
    elsif v_lvl = 2 then
      perform public.zm_tg_send(r.chat_id, E'⏰⏰ NHẮC LẦN 2 – khách chờ ' || r.mins || E' phút\n' || v_body || E'\n\nQuá 15 phút hệ thống sẽ báo Trưởng phòng. Xử lý xong gõ: /xong ' || r.phone);
    else
      perform public.zm_tg_send(r.chat_id, E'🚨 Quá 15 phút chưa xử lý – đã báo Trưởng phòng\n' || v_body || E'\n\nXử lý xong gõ: /xong ' || r.phone);
      for v_tp in select l2.chat_id from public.profiles p2 join public.zm_telegram_links l2 on l2.profile_id = p2.id
                  where p2.role = 'manager' and p2.id is distinct from r.owner_id loop
        perform public.zm_tg_send(v_tp.chat_id, E'🚨 PHẢN HỒI QUÁ 15 PHÚT CHƯA XỬ LÝ\nNhân viên: ' || r.owner_name || E'\nKhách: ' || v_body);
      end loop;
      insert into public.zm_events(profile_id, kind, text) values (r.owner_id, 'sla', 'Quá 15 phút chưa xử lý phản hồi của ' || coalesce(nullif(r.name, ''), r.phone));
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.zm_sla_tick() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'zm-sla';
select cron.schedule('zm-sla', '* * * * *', 'select public.zm_sla_tick()');
