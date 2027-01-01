-- AI Zalo Maps – BẮT BUỘC ĐỒNG BỘ (anh Tường chốt 17/12/2026, quy tắc khóa – chỉ Trưởng phòng thay đổi).
-- Nhân sự có chiến dịch bắt đầu trong 4 giờ gần nhất (khoảng khách hay trả lời) mà không đồng bộ về dashboard quá 10 phút → báo Trưởng phòng + chính nhân sự qua Telegram.
--   • Dùng Top Zalo: máy "Theo dõi Top Zalo" phải báo về trong 12 phút gần nhất.
--   • Dùng Chốt Care: GM Scanner phải kết nối trong 10 phút gần nhất.
-- Mỗi lần mất đồng bộ báo 1 lần (sự kiện 'sync_off'); đồng bộ lại thì báo 'sync_on'. Chỉ chạy 07:30–21:30 giờ Việt Nam.
-- Chạy hoàn toàn trên Supabase (pg_cron + pg_net), không gọi AI, không tốn phí.
create or replace function public.zm_sync_tick() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare r record; v_n int := 0; v_vn timestamp := now() at time zone 'Asia/Ho_Chi_Minh'; v_day timestamptz; v_open boolean; v_miss text; v_tp record;
begin
  if v_vn::time < time '07:30' or v_vn::time > time '21:30' then return 0; end if;
  v_day := date_trunc('day', v_vn) at time zone 'Asia/Ho_Chi_Minh';
  for r in
    select p.id, coalesce(p.full_name, p.acc, 'Nhân viên') as who, l.chat_id,
      (select d.tool from zm_devices d where d.profile_id = p.id and d.revoked_at is null and d.name not like 'Theo dõi Top Zalo%' order by d.last_seen desc nulls last limit 1) as tool,
      (select max(d.last_seen) from zm_devices d where d.profile_id = p.id and d.revoked_at is null and d.name not like 'Theo dõi Top Zalo%') as gm_seen,
      (select max(d.last_seen) from zm_devices d where d.profile_id = p.id and d.revoked_at is null and d.name like 'Theo dõi Top Zalo%') as tz_seen,
      exists(select 1 from zm_devices d where d.profile_id = p.id and d.revoked_at is null and d.name like 'Theo dõi Top Zalo%') as has_tz,
      exists(select 1 from outreach_campaigns c where c.owner_id = p.id and not c.is_test and c.tool = 'top_zalo' and c.started_at >= greatest(v_day, now() - interval '4 hours')) as camp_tz,
      exists(select 1 from outreach_campaigns c where c.owner_id = p.id and not c.is_test and c.tool = 'chot_care' and c.started_at >= greatest(v_day, now() - interval '4 hours')) as camp_cc
    from profiles p left join zm_telegram_links l on l.profile_id = p.id
    where p.role in ('manager', 'lead', 'staff', 'ctv')
  loop
    v_miss := concat_ws(' · ',
      case when (r.camp_tz or (r.tool = 'top_zalo' and r.camp_cc)) and (r.tz_seen is null or r.tz_seen < now() - interval '12 minutes')
           then case when r.has_tz then 'Máy theo dõi Top Zalo đang tắt' else 'Chưa cài máy theo dõi Top Zalo' end end,
      case when r.camp_cc and coalesce(r.tool, 'chot_care') = 'chot_care' and (r.gm_seen is null or r.gm_seen < now() - interval '10 minutes')
           then 'GM Scanner mất kết nối' end);
    v_open := null;
    select e.kind = 'sync_off' into v_open from zm_events e
      where e.profile_id = r.id and e.kind in ('sync_off', 'sync_on') and e.created_at >= v_day order by e.created_at desc limit 1;
    v_open := coalesce(v_open, false);
    if v_miss <> '' and not v_open then
      insert into zm_events(profile_id, kind, text) values (r.id, 'sync_off', 'Chưa đồng bộ về dashboard: ' || v_miss);
      perform zm_tg_send(r.chat_id, E'⚠️ BẠN ĐANG CHẠY CHIẾN DỊCH NHƯNG CHƯA ĐỒNG BỘ VỀ DASHBOARD\n' || v_miss
        || E'\n\nQuy tắc bắt buộc: bật lại GM Scanner (Chốt Care) hoặc máy "Theo dõi Top Zalo". Đã báo Trưởng phòng.');
      for v_tp in select l2.chat_id from profiles p2 join zm_telegram_links l2 on l2.profile_id = p2.id where p2.role = 'manager' and p2.id <> r.id loop
        perform zm_tg_send(v_tp.chat_id, E'⚠️ NHÂN SỰ CHƯA ĐỒNG BỘ VỀ DASHBOARD\nNhân viên: ' || r.who || E'\nLý do: ' || v_miss
          || E'\nĐang chạy chiến dịch hôm nay nên khách trả lời có thể không được nhắc 5/10/15 phút.');
      end loop;
      v_n := v_n + 1;
    elsif v_miss = '' and v_open then
      insert into zm_events(profile_id, kind, text) values (r.id, 'sync_on', 'Đã đồng bộ lại về dashboard');
      for v_tp in select l2.chat_id from profiles p2 join zm_telegram_links l2 on l2.profile_id = p2.id where p2.role = 'manager' and p2.id <> r.id loop
        perform zm_tg_send(v_tp.chat_id, E'✅ ' || r.who || ' đã đồng bộ lại về dashboard.');
      end loop;
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.zm_sync_tick() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'zm-sync';
select cron.schedule('zm-sync', '*/2 * * * *', 'select public.zm_sync_tick()');
