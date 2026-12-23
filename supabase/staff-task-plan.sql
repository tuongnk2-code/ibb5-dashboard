-- Giao việc: kế hoạch theo kỳ (tuần, 2–3 ngày…). plan = {start,end,targets:[{kind,channel,n,by}]}; null = việc thường.
-- Kỳ kết thúc cũng được lưu ở due_date để dùng chung cách tính quá hạn.
alter table public.staff_tasks add column if not exists plan jsonb;
alter table public.staff_tasks drop constraint if exists staff_tasks_plan_object;
alter table public.staff_tasks add constraint staff_tasks_plan_object check (plan is null or (jsonb_typeof(plan) = 'object' and due_date is not null and pg_column_size(plan) < 16000));
notify pgrst, 'reload schema';
