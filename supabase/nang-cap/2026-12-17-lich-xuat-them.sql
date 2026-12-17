-- 0031: Lịch xuất .ics có thêm Việc của tôi, ngày thi và hạn nộp điểm (17/12/2026).
--
-- Link lịch riêng ở Cài đặt (0014) nay đưa sang Google Calendar / Lịch iPhone thêm:
--   • Việc của tôi có hạn và lịch cá nhân (my_items), không kèm ghi chú;
--   • ngày thi của từng lớp (classes.exam_date);
--   • hạn nộp điểm của từng lớp (class_grade_due, theo quy định hoặc ghi tay).
-- Vẫn không có tên / MSSV sinh viên. Chỉ thay hàm calendar_export_items, không đổi bảng hay dữ liệu.
-- app_schema_version() = 31. Cần chạy sau 2026-12-17-tong-hop-bo-mon.sql (0030). Chạy lại vẫn an toàn.

create or replace function calendar_export_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_from date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 60;
  v_to date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 240;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  update calendar_exports set last_fetched_at = now() where user_id = v_user;

  return query
  -- buổi dạy
  select 'session-' || s.id::text, 'session',
         'Dạy ' || c.section_code || ' · ' || co.name || coalesce(' (buổi ' || s.no || ')', ''),
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end,
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(s.start_time, cs.start_time) is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end,
                   'Lớp ' || c.section_code)
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = v_user and s.date between v_from and v_to
  union all
  -- hạn nộp bài tập của lớp mình
  select 'deadline-' || a.id::text, 'deadline', 'Hạn nộp: ' || a.title || ' · ' || c.section_code,
         a.due_at, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text,
         co.name || ' · lớp ' || c.section_code
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = v_user and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- hạn công việc bộ môn mình phụ trách
  select 'task-' || t.id::text, 'task', case when t.status = 'done' then '✓ ' else '' end || 'Việc: ' || t.title,
         t.due_at, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text, d.name
  from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
  join departments d on d.id = t.department_id
  join department_members m on m.department_id = t.department_id and m.user_id = v_user
  where t.due_at is not null and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- lịch họp / sự kiện bộ môn (cả bộ môn, hoặc có tên mình trong thành phần)
  select 'event-' || e.id::text, 'event', e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'),
         e.all_day, (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location,
         concat_ws(' · ', d.name, e.description)
  from dept_events e join departments d on d.id = e.department_id
  join department_members m on m.department_id = e.department_id and m.user_id = v_user
  where (e.participants is null or v_user = any (e.participants))
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- Việc của tôi có hạn / lịch cá nhân (0031). Không xuất ghi chú: có thể chép từ email.
  select 'item-' || i.id::text, i.kind, case when i.kind = 'task' then case when i.done_at is not null then '✓ ' else '' end || 'Việc: ' || i.title else i.title end,
         i.starts_at, coalesce(i.ends_at, case when i.kind = 'event' then i.starts_at + interval '1 hour' else i.starts_at end),
         i.all_day, (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, i.location, null::text
  from my_items i
  where i.user_id = v_user and i.starts_at is not null
    and (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- ngày thi của lớp mình (0031)
  select 'exam-' || c.id::text, 'event', 'Thi ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, c.exam_date, null::text, 'Lớp ' || c.section_code
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  where se.teacher_id = v_user and c.exam_date between v_from and v_to
  union all
  -- hạn nộp điểm của lớp mình: theo quy định trường × hình thức thi, hoặc ngày ghi tay (0031)
  select 'gradedue-' || c.id::text, 'deadline', 'Hạn nộp điểm: ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, d.due, null::text, 'Lớp ' || c.section_code
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = v_user and d.due between v_from and v_to;
end $$;

revoke execute on function calendar_export_items(text) from public;
grant execute on function calendar_export_items(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 31 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
