-- Đính kèm ảnh / tệp / link cho việc được giao và trao đổi trên việc.
-- Kho tệp riêng tư: trình duyệt chỉ nhận link tải lên/xem có hạn từ API đã đăng nhập (không cần policy cho anon/authenticated).
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-task-files', 'staff-task-files', false, 20971520,
  array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
alter table public.staff_tasks add column attachments jsonb not null default '[]'::jsonb;
alter table public.staff_task_messages add column attachments jsonb not null default '[]'::jsonb;
-- Trả lời có thể chỉ gồm đính kèm (API bắt buộc có nội dung hoặc đính kèm).
alter table public.staff_task_messages drop constraint staff_task_messages_body_check;
alter table public.staff_task_messages add constraint staff_task_messages_body_check check (char_length(body) <= 2000);
commit;
