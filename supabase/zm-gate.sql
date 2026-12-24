-- FTQ AI (anh Tường chốt 23/12/2026): nhật ký mỗi lượt soát trước khi gửi Zalo (Chốt Care + Top Zalo).
-- Chỉ lưu SỐ LƯỢNG và kết quả, không lưu số điện thoại. Chỉ máy chủ (service role) đọc/ghi.
-- Trang tính số chặn: khóa 'zm_blocklist' trong growth_settings {sheet_id, gid} – đặt trực tiếp trên Supabase, KHÔNG ghi link vào mã nguồn.
create table if not exists public.zm_gate_checks(
 id bigint generated always as identity primary key,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 stage text not null check (stage in ('plan','send','file','run','test','manual')),
 tool text not null default 'chot_care' check (tool in ('chot_care','top_zalo')),
 source text not null default 'maps' check (source in ('maps','import')),
 result text not null check (result in ('pass','return','alert')),
 total integer not null default 0,
 blocked integer not null default 0,
 others integer not null default 0,
 over integer not null default 0,
 passed integer not null default 0,
 block_total integer not null default 0,
 reason text not null default '' check (char_length(reason) <= 300),
 created_at timestamptz not null default now()
);
create index if not exists zm_gate_checks_day on public.zm_gate_checks (created_at desc);
create index if not exists zm_gate_checks_owner on public.zm_gate_checks (profile_id, created_at desc);
alter table public.zm_gate_checks enable row level security;
revoke all on public.zm_gate_checks from anon, authenticated;

-- Chốt 1 – soát sau khi quét data (23/12/2026). stage 'scan': total = số lượt tìm (hoặc số tỉnh của ca tự động), passed = đã đủ, blocked = còn thiếu,
-- others = địa điểm ngoài địa bàn, over = lần quét lại thứ mấy; result 'redo' = bot đang cho quét lại phần thiếu.
alter table public.zm_gate_checks add column if not exists job_id text not null default '' check (char_length(job_id) <= 60);
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_stage_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_stage_check check (stage in ('scan','plan','send','file','run','test','manual'));
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_result_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_result_check check (result in ('pass','redo','return','alert'));

-- Chốt 4 – soát trong và sau khi gửi (23/12/2026). stage 'after': job_id = việc đang soát, over = lần tự xử lý thứ mấy, blocked = số lượng lệch,
-- others = hạng mục (1 đồng bộ · 2 khớp danh sách · 3 phản hồi 5/10/15 phút); 'redo' = bot đang tự xử lý, 'return' = đã thử đủ và báo Trưởng phòng, 'alert' = nhắc nhân sự.
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_stage_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_stage_check check (stage in ('scan','plan','send','file','run','test','manual','after'));

-- Số liệu soát theo từng chiến dịch 3 ngày gần nhất. Chỉ trả SỐ LƯỢNG, không trả số điện thoại.
create or replace function public.zm_gate_facts(p_block text[] default '{}')
returns table(id text, owner_id uuid, tool text, source text, name text, auto boolean, phones_count integer, sent_success integer, sent_failed integer, cc_status integer,
              started_at timestamptz, updated_at timestamptz, contacts integer, missing integer, hits integer)
language sql stable security definer set search_path = public as $$
  select k.id, k.owner_id, k.tool, k.source, k.name, coalesce(k.created_by, '') = 'Máy theo dõi Top Zalo', k.phones_count, k.sent_success, k.sent_failed, k.cc_status, k.started_at, k.updated_at,
    (select count(*)::int from outreach_contacts c where c.campaign_id = k.id),
    (select count(*)::int from outreach_registry r where r.campaign_id = k.id and r.contacted_at < now() - interval '5 minutes'
       and not exists (select 1 from outreach_contacts c where c.campaign_id = k.id and c.phone = r.phone)),
    (select count(*)::int from outreach_contacts c where c.campaign_id = k.id and c.phone = any(p_block))
  from outreach_campaigns k where not k.is_test and k.owner_id is not null and k.started_at >= now() - interval '3 days' $$;

-- Chiến dịch "Top Zalo tự đồng bộ": bổ sung khách đã giữ số trong sổ chung mà chưa ghi được vào danh sách, rồi đếm lại cho khớp.
create or replace function public.zm_gate_fix(p_campaign text) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n int; v_c int;
begin
  perform 1 from outreach_campaigns where id = p_campaign and created_by = 'Máy theo dõi Top Zalo' for update;
  if not found then return 0; end if;
  insert into outreach_contacts(campaign_id, phone, name, status)
    select r.campaign_id, r.phone, '', 'sent' from outreach_registry r where r.campaign_id = p_campaign and r.contacted_at < now() - interval '5 minutes'
    on conflict (campaign_id, phone) do nothing;
  get diagnostics v_n = row_count;
  select count(*) into v_c from outreach_contacts where campaign_id = p_campaign;
  update outreach_campaigns set phones_count = v_c, sent_success = v_c, updated_at = now() where id = p_campaign;
  return v_n;
end $$;
revoke all on function public.zm_gate_facts(text[]) from public, anon, authenticated;
revoke all on function public.zm_gate_fix(text) from public, anon, authenticated;
grant execute on function public.zm_gate_facts(text[]) to service_role;
grant execute on function public.zm_gate_fix(text) to service_role;

-- Lịch soát: 5 phút/lần, 07:00–21:59 giờ VN. (Đồng hồ nhắc 5/10/15 phút vẫn do zm-sla chạy mỗi phút, 24/24.)
select cron.schedule('zm-gate', '*/5 0-14 * * *', $$
  select net.http_post(url := 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=gatetick',
    headers := jsonb_build_object('Content-Type','application/json','x-growth-secret', c.secret), body := '{}'::jsonb, timeout_milliseconds := 60000)
  from public.growth_cron c where c.singleton $$);

-- Chốt 5 – các quy trình còn lại (24/12/2026): 'lookup' tra Google Maps cho DN mới · 'assign' phân việc · 'radar' Radar nhà mới · 'lead' khách từ link đối tác.
-- blocked = còn thiếu, others = số nằm trong danh sách chặn (riêng radar: số tin đọc được).
alter table public.zm_gate_checks drop constraint if exists zm_gate_checks_stage_check;
alter table public.zm_gate_checks add constraint zm_gate_checks_stage_check check (stage in ('scan','plan','send','file','run','test','manual','after','lookup','assign','radar','lead'));
