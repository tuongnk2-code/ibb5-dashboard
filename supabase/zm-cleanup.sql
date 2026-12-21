-- Dọn dung lượng định kỳ (anh Tường đồng ý 21/12/2026) – không đụng data chiến dịch / kết quả khách (outreach_campaigns, outreach_contacts).
-- Đã áp dụng lên Supabase qqmhcjoqubimhmggbtme bằng migration "zm_cleanup"; lịch pg_cron "zm-cleanup" chạy 30 phút/lần.
create or replace function public.zm_cleanup()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a int; b int; c int; d int;
begin
  -- 1. Lệnh đã nhận / xong / hết hạn quá 30 phút: bỏ danh sách tạm (data trang tính, bản chép kịch bản) – GM Scanner đã nhận xong
  update public.zm_commands set args = args - 'sheet' - 'kho'
   where status <> 'queued' and created_at < now() - interval '30 minutes' and (args ? 'sheet' or args ? 'kho');
  get diagnostics a = row_count;
  -- 2. Lệnh cũ quá 30 ngày: xóa hẳn
  delete from public.zm_commands where created_at < now() - interval '30 days' and status <> 'queued';
  get diagnostics b = row_count;
  -- 3. Sổ chống trùng: số đã quá 90 ngày (luật chặn chỉ 60 ngày, giữ dư 30 ngày) – hết tác dụng chặn nên xóa
  delete from public.outreach_registry where contacted_at < now() - interval '90 days';
  get diagnostics c = row_count;
  -- 4. Nhật ký lịch chạy tự động quá 7 ngày
  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics d = row_count;
  return jsonb_build_object('args_cleared', a, 'commands_deleted', b, 'registry_deleted', c, 'cron_log_deleted', d);
end $$;
revoke all on function public.zm_cleanup() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'zm-cleanup';
select cron.schedule('zm-cleanup', '*/30 * * * *', 'select public.zm_cleanup()');
