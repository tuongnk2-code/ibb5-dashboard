-- Báo việc mới được giao ra điện thoại qua bộ gửi ibb5-phone-push hiện có.
-- Việc mới = được giao, chưa mở xem, chưa xong, chưa hủy. Dòng việc dùng subject_id = người nhận
-- để bộ gửi (canSeeReport chính mình) chấp nhận; cột tasks tách riêng với số phản hồi.
begin;
create or replace function public.push_unread_state() returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
  select n.recipient_id,c.subject_id,count(*)::integer as unread,0 as tasks,max(n.created_at) as latest
  from public.report_notifications n join public.report_comments c on c.id=n.comment_id
  where n.read_at is null and exists(select 1 from public.push_subscriptions p where p.user_id=n.recipient_id)
  group by n.recipient_id,c.subject_id
  union all
  select a.assignee_id,a.assignee_id,0,count(*)::integer,max(t.created_at)
  from public.staff_task_assignees a join public.staff_tasks t on t.id=a.task_id
  where a.seen_at is null and a.done_at is null and t.cancelled_at is null
   and exists(select 1 from public.push_subscriptions p where p.user_id=a.assignee_id)
  group by a.assignee_id
 ) t;
$$;
-- Gửi ngay khi giao việc (một lần cho mỗi lượt giao, không phải mỗi người nhận); job 2 phút vẫn thử lại.
create trigger phone_push_on_task after insert on public.staff_task_assignees for each statement execute function public.request_phone_push();
commit;
