-- Kế hoạch: kết quả từng người theo kênh, ví dụ {"Acc Zalo":2,"Demo":7}. Số HĐ bán mới/Online tự đếm nên không lưu ở đây.
alter table public.staff_task_assignees add column if not exists results jsonb not null default '{}'::jsonb;
alter table public.staff_task_assignees drop constraint if exists staff_task_assignees_results_object;
alter table public.staff_task_assignees add constraint staff_task_assignees_results_object check (jsonb_typeof(results) = 'object' and pg_column_size(results) < 4000);
notify pgrst, 'reload schema';
