-- Giao việc: giờ hạn hoàn thành (giờ Việt Nam) đi kèm ngày hạn. Không có giờ = hết ngày hạn.
alter table public.staff_tasks add column if not exists due_time time;
alter table public.staff_tasks drop constraint if exists staff_tasks_due_time_needs_date;
alter table public.staff_tasks add constraint staff_tasks_due_time_needs_date check (due_time is null or due_date is not null);
