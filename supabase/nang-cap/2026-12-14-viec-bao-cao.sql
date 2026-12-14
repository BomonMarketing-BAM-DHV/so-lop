-- 0023: Việc của tôi kiểu Notion + báo cáo tháng (14/12/2026).
--
-- 1. my_item_types: mỗi giảng viên tự tạo loại việc riêng (vd "Học cá nhân", "Nghiên cứu", "Việc khoa").
--    Chỉ người tạo thấy. in_report = việc mới thuộc loại này tự được tick "đưa vào báo cáo" (app đặt sẵn, sửa được).
-- 2. my_items: thêm loại (type_id), trạng thái (todo / doing / done, khớp với done_at sẵn có) và in_report.
-- 3. dept_task_assignees.in_report: mỗi người phụ trách tự tick việc bộ môn của mình vào báo cáo
--    (qua hàm dept_task_set_report, chỉ sửa được dòng của chính mình).
-- 4. my_report(p_from, p_to): dữ liệu báo cáo tháng của người đang đăng nhập: các buổi đã dạy trong kỳ
--    (bỏ buổi ghi "Nghỉ"), việc bộ môn và việc cá nhân đã tick "đưa vào báo cáo" (xong trong kỳ hoặc còn đang làm).
-- 5. app_schema_version() = 23.
--
-- Không đổi dữ liệu cũ (chỉ đặt status = 'done' cho việc đã có done_at). Không đụng dữ liệu sinh viên.
-- Cần chạy sau file 2026-12-14-an-toan-hieu-nang.sql (0022). Chạy lại file này lần nữa vẫn an toàn.

-- 1. Loại việc riêng
create table if not exists my_item_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  color text not null default 'cyan'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  in_report boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table my_item_types enable row level security;
drop policy if exists my_item_types_own on my_item_types;
create policy my_item_types_own on my_item_types for all
  using (user_id = (select auth.uid()) and is_teacher()) with check (user_id = (select auth.uid()) and is_teacher());
grant select, insert, update, delete on my_item_types to authenticated;

-- 2. Loại, trạng thái, đưa vào báo cáo cho Việc của tôi
alter table my_items add column if not exists type_id uuid references my_item_types(id) on delete set null;
alter table my_items add column if not exists status text not null default 'todo';
alter table my_items add column if not exists in_report boolean not null default false;
do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'my_items_status_check' and conrelid = 'my_items'::regclass) then
    alter table my_items add constraint my_items_status_check check (status in ('todo', 'doing', 'done'));
  end if;
end $do$;
create index if not exists my_items_type_id_fk_idx on my_items (type_id);
update my_items set status = 'done' where done_at is not null and status <> 'done';

-- Giữ status và done_at khớp nhau: app cũ chỉ đổi done_at, app mới đổi status.
create or replace function my_items_status_sync() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.done_at is distinct from old.done_at then
    new.status := case when new.done_at is not null then 'done' when old.status = 'done' then 'todo' else old.status end;
  elsif tg_op = 'INSERT' and new.done_at is not null and new.status = 'todo' then
    new.status := 'done';
  end if;
  if new.status = 'done' then new.done_at := coalesce(new.done_at, now()); else new.done_at := null; end if;
  if new.type_id is not null and not exists (select 1 from my_item_types t where t.id = new.type_id and t.user_id = new.user_id) then
    raise exception 'Loại việc không phải của thầy/cô';
  end if;
  return new;
end $$;
drop trigger if exists my_items_status_sync on my_items;
create trigger my_items_status_sync before insert or update on my_items for each row execute function my_items_status_sync();
revoke execute on function my_items_status_sync() from public, anon, authenticated;

-- 3. Việc bộ môn: người phụ trách tự tick vào báo cáo của mình
alter table dept_task_assignees add column if not exists in_report boolean not null default false;

create or replace function dept_task_set_report(p_task uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  update dept_task_assignees set in_report = coalesce(p_on, false) where task_id = p_task and user_id = auth.uid();
  if not found then raise exception 'Chỉ người phụ trách việc này mới đưa vào báo cáo của mình được'; end if;
end $$;
revoke execute on function dept_task_set_report(uuid, boolean) from public, anon;
grant execute on function dept_task_set_report(uuid, boolean) to authenticated;

-- 4. Dữ liệu báo cáo tháng
create or replace function my_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  lo timestamptz := (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh');
  hi timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if me is null or not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Chọn khoảng thời gian tối đa 3 tháng';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', s.date, 'no', s.no, 'class_id', c.id, 'section_code', c.section_code, 'school', c.school,
               'course_name', co.name, 'period_from', coalesce(s.period_from, cs.period_from),
               'period_to', coalesce(s.period_to, cs.period_to), 'topic', s.topic, 'note', s.note)
             order by s.date, c.section_code, s.no)
      from sessions s
      join classes c on c.id = s.class_id
      join semesters se on se.id = c.semester_id
      join courses co on co.id = c.course_id
      left join class_schedules cs on cs.id = s.schedule_id
      where se.teacher_id = me and s.date between p_from and least(p_to, v_today)
        and coalesce(s.note, '') !~* '^\s*nghỉ'), '[]'::jsonb),
    'dept_tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at, 'completed_at', t.completed_at,
               'department', d.name, 'category', tc.name)
             order by t.completed_at nulls last, t.due_at nulls last, t.title)
      from dept_tasks t
      join dept_task_assignees a on a.task_id = t.id and a.user_id = me and a.in_report
      join departments d on d.id = t.department_id
      left join task_categories tc on tc.id = t.category_id
      where (t.status = 'done' and t.completed_at >= lo and t.completed_at < hi)
         or (t.status <> 'done' and t.created_at < hi)), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'title', i.title, 'notes', i.notes, 'status', i.status, 'starts_at', i.starts_at,
               'done_at', i.done_at, 'type', ty.name)
             order by ty.sort_order nulls last, ty.name nulls last, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join my_item_types ty on ty.id = i.type_id
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 5. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 23 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
