-- =====================================================================
-- Sổ lớp mini-LMS · 0014_calendar_export.sql
-- XUẤT LỊCH sang app khác (thầy yêu cầu 10/12/2026): Google Calendar, Lịch iPhone/Mac, Outlook…
--   calendar_exports     Mỗi giảng viên một link bí mật (token 64 ký tự). Bật / tạo link mới / tắt.
--   calendar_export_items(token)  Trả về buổi dạy, hạn nộp bài, hạn công việc bộ môn mình phụ trách,
--                        lịch họp bộ môn (−60 → +240 ngày) cho route /api/calendar/export/<token>.ics.
--                        Gọi được KHÔNG cần đăng nhập (app lịch khác tự tải link), nên chỉ trả dữ liệu
--                        của chủ token, không có tên / MSSV sinh viên. GV bị khoá: trả rỗng.
-- Không dùng khoá bí mật: route gọi hàm này bằng khoá publishable.
-- Chạy sau 0013. Bọc trong giao dịch.
-- =====================================================================
begin;

create table calendar_exports (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);
alter table calendar_exports enable row level security;
create policy calendar_exports_own on calendar_exports for select using (user_id = auth.uid());
grant select on calendar_exports to authenticated;

-- Bật / tạo link mới (link cũ hết hiệu lực ngay). Trả về token.
create or replace function calendar_export_enable() returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên'; end if;
  insert into calendar_exports (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null;
  return v_token;
end $$;

create or replace function calendar_export_disable() returns void
language sql security definer set search_path = public as $$
  delete from calendar_exports where user_id = auth.uid()
$$;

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
         case when cs.start_time is not null then (s.date + cs.start_time) at time zone 'Asia/Ho_Chi_Minh' end,
         case when cs.start_time is not null then (s.date + coalesce(cs.end_time, cs.start_time + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         cs.start_time is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when cs.period_from is not null then 'Tiết ' || cs.period_from || coalesce('–' || nullif(cs.period_to, cs.period_from), '') end,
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
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to;
end $$;

revoke execute on function calendar_export_enable(), calendar_export_disable(), calendar_export_items(text) from public;
grant execute on function calendar_export_enable(), calendar_export_disable() to authenticated;
grant execute on function calendar_export_items(text) to anon, authenticated;

commit;
