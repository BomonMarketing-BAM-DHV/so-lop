-- 0016: Hạn nộp điểm tự tính, lịch dạy chung bộ môn, khung "Hôm nay", tạo lớp từ phân công.
--
-- 1. grade_rules: quy định "trường × hình thức thi → nộp điểm sau N ngày (làm việc / lịch)".
--    Lớp (classes) và lớp của phân công bộ môn (dept_sections) có ngày thi + hình thức thi;
--    hạn nộp điểm = quy định áp vào ngày thi, hoặc ngày ghi tay (grade_due_override).
--    my_grade_deadlines(from, to) cho Thời khoá biểu / Dashboard; calendar_export_grade_items(token)
--    cho link lịch xuất; refresh_grade_reminders() nhắc trước 3 ngày và 1 ngày.
--    Việc "Nộp điểm cuối kỳ" sinh từ phân công tự lấy hạn này.
-- 2. department_members.share_schedule: mỗi người tự bật chia sẻ lịch dạy với bộ môn;
--    dept_teaching_schedule(dept, from, to) chỉ trả giờ, phòng, mã lớp, môn (không có sinh viên).
-- 3. my_today(): việc cần làm hôm nay (buổi chưa điểm danh, đơn chờ duyệt, bài chưa chấm, khiếu nại).
-- 4. classes.dept_section_id: lớp tạo từ phân công bộ môn.
-- 5. Chuông thông báo nhận đẩy (Supabase Realtime) thay vì hỏi máy chủ mỗi phút.
-- 6. sessions.start_time/end_time/period_from/period_to/note: giờ riêng của buổi dạy bù / đổi giờ
--    (báo nghỉ, báo bù nhập tay hoặc do AI đọc thông báo); các hàm lịch dạy ưu tiên giờ riêng này.
-- Chạy lại file này lần nữa vẫn an toàn (if not exists / create or replace).

-- ===== 1. HẠN NỘP ĐIỂM =====
create table if not exists grade_rules (
  id uuid primary key default gen_random_uuid(),
  school text not null default '',                     -- '' = mọi trường (dùng khi trường không có quy định riêng)
  exam_form text not null check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac')),
  days smallint not null check (days between 0 and 120),
  business_days boolean not null default true,         -- true: ngày làm việc (bỏ thứ 7, chủ nhật)
  note text,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create unique index if not exists grade_rules_unique on grade_rules (lower(trim(school)), exam_form);

-- Người sửa quy định: quản trị hoặc trưởng / phó của một bộ môn
create or replace function can_edit_grade_rules() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or (is_teacher() and exists (select 1 from department_members where user_id = auth.uid() and role = 'head'))
$$;

alter table grade_rules enable row level security;
drop policy if exists grade_rules_read on grade_rules;
create policy grade_rules_read on grade_rules for select using (is_teacher());
drop policy if exists grade_rules_manage on grade_rules;
create policy grade_rules_manage on grade_rules for all using (can_edit_grade_rules()) with check (can_edit_grade_rules());
grant select, insert, update, delete on grade_rules to authenticated;

-- Cộng n ngày làm việc (bỏ thứ 7, chủ nhật; chưa tính ngày lễ)
create or replace function add_business_days(p_from date, p_n int) returns date
language plpgsql immutable as $$
declare d date := p_from; k int := 0;
begin
  while k < p_n loop
    d := d + 1;
    if extract(isodow from d) < 6 then k := k + 1; end if;
  end loop;
  return d;
end $$;

-- Hạn nộp điểm theo quy định (null nếu thiếu ngày thi / hình thức / quy định)
create or replace function grade_due_date(p_school text, p_form text, p_exam date) returns date
language sql stable security definer set search_path = public as $$
  select case when r.business_days then add_business_days(p_exam, r.days) else p_exam + r.days end
  from grade_rules r
  where p_exam is not null and r.exam_form = p_form
    and lower(trim(r.school)) in (lower(trim(coalesce(p_school, ''))), '')
  order by r.school = '' limit 1
$$;

alter table classes add column if not exists exam_date date;
alter table classes add column if not exists exam_form text check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac'));
alter table classes add column if not exists grade_due_override date;
alter table classes add column if not exists dept_section_id uuid references dept_sections(id) on delete set null;

alter table dept_terms add column if not exists school text;
alter table dept_sections add column if not exists exam_date date;
alter table dept_sections add column if not exists exam_form text check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac'));
alter table dept_sections add column if not exists grade_due_override date;

create or replace function class_grade_due(p_class uuid) returns date
language sql stable security definer set search_path = public as $$
  select coalesce(c.grade_due_override, grade_due_date(c.school, c.exam_form, c.exam_date)) from classes c where c.id = p_class
$$;
create or replace function section_grade_due(p_section uuid) returns date
language sql stable security definer set search_path = public as $$
  select coalesce(s.grade_due_override, grade_due_date(t.school, s.exam_form, s.exam_date))
  from dept_sections s join dept_offerings o on o.id = s.offering_id join dept_terms t on t.id = o.term_id
  where s.id = p_section
$$;

-- Việc "Nộp điểm cuối kỳ · <lớp>" lấy hạn theo ngày thi của lớp (17:00 giờ VN)
create or replace function dept_task_grade_due() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_due date;
begin
  if new.section_id is not null and new.milestone_id is not null and new.status <> 'done'
     and exists (select 1 from dept_milestones m where m.id = new.milestone_id and m.title ilike 'Nộp điểm cuối kỳ%') then
    v_due := section_grade_due(new.section_id);
    if v_due is not null then new.due_at := (v_due + time '17:00') at time zone 'Asia/Ho_Chi_Minh'; end if;
  end if;
  return new;
end $$;
drop trigger if exists dept_tasks_grade_due on dept_tasks;
create trigger dept_tasks_grade_due before insert or update on dept_tasks
  for each row execute function dept_task_grade_due();

-- Đổi ngày thi / hình thức / quy định → tính lại hạn của việc chưa xong
create or replace function touch_grade_tasks(p_section uuid) returns void
language sql security definer set search_path = public as $$
  update dept_tasks set due_at = due_at
  where status <> 'done' and section_id is not null and (p_section is null or section_id = p_section)
    and milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%')
$$;
create or replace function dept_sections_exam_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform touch_grade_tasks(new.id);
  return null;
end $$;
drop trigger if exists dept_sections_exam on dept_sections;
create trigger dept_sections_exam after update of exam_date, exam_form, grade_due_override on dept_sections
  for each row execute function dept_sections_exam_changed();
create or replace function grade_rules_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform touch_grade_tasks(null);
  return null;
end $$;
drop trigger if exists grade_rules_touch on grade_rules;
create trigger grade_rules_touch after insert or update or delete on grade_rules
  for each statement execute function grade_rules_changed();
create or replace function dept_terms_school_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update dept_tasks set due_at = due_at
  where term_id = new.id and status <> 'done' and section_id is not null
    and milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%');
  return null;
end $$;
drop trigger if exists dept_terms_school on dept_terms;
create trigger dept_terms_school after update of school on dept_terms
  for each row execute function dept_terms_school_changed();

-- Hạn nộp điểm của các lớp tôi dạy (bỏ lớp đã có việc "Nộp điểm cuối kỳ" giao cho tôi ở bộ môn, tránh trùng)
create or replace function my_grade_deadlines(p_from date, p_to date)
returns table (class_id uuid, section_code text, course_name text, school text, exam_date date, exam_form text, due_date date, overridden boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.section_code, co.name, c.school, c.exam_date, c.exam_form, d.due, c.grade_due_override is not null
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = auth.uid() and is_teacher() and d.due between p_from and p_to
    and not exists (select 1 from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = auth.uid()
                    where c.dept_section_id is not null and t.section_id = c.dept_section_id and t.due_at is not null
                      and t.milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%'))
  order by d.due, c.section_code
$$;

create or replace function calendar_export_grade_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  return query
  select 'grade-' || c.id::text, 'deadline', 'Hạn nộp điểm: ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, d.due, null::text,
         concat_ws(' · ', c.school, case when c.exam_date is not null then 'thi ' || to_char(c.exam_date, 'DD/MM/YYYY') end)
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = v_user and d.due between v_today - 60 and v_today + 240
    and not exists (select 1 from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = v_user
                    where c.dept_section_id is not null and t.section_id = c.dept_section_id and t.due_at is not null
                      and t.milestone_id in (select dm.id from dept_milestones dm where dm.title ilike 'Nộp điểm cuối kỳ%'));
end $$;

-- Nhắc hạn nộp điểm trước 3 ngày và 1 ngày (app gọi cùng lúc với refresh_my_reminders)
create or replace function refresh_grade_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; n int;
begin
  if me is null or not is_teacher() then return 0; end if;
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline',
         case when g.due_date = v_today then 'Hôm nay hạn nộp điểm: ' else 'Sắp đến hạn nộp điểm: ' end || g.section_code,
         g.course_name || ' · hạn ' || to_char(g.due_date, 'DD/MM/YYYY'),
         '/lop/' || g.class_id, 'gdue:' || g.class_id || ':' || g.due_date || ':' || (g.due_date - v_today)
  from my_grade_deadlines(v_today, v_today + 3) g
  where g.due_date - v_today in (0, 1, 3)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== 2. LỊCH DẠY CHUNG BỘ MÔN =====
alter table department_members add column if not exists share_schedule boolean not null default false;

create or replace function dept_set_share_schedule(p_dept uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_dept_member(p_dept) then raise exception 'Không phải thành viên bộ môn này'; end if;
  update department_members set share_schedule = coalesce(p_on, false) where department_id = p_dept and user_id = auth.uid();
end $$;

-- Chỉ giờ, phòng, mã lớp, tên môn của người đã bật chia sẻ; không có dữ liệu sinh viên
create or replace function dept_teaching_schedule(p_dept uuid, p_from date, p_to date)
returns table (user_id uuid, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, section_code text, course_name text, session_no smallint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_dept_member(p_dept) then raise exception 'Không phải thành viên bộ môn này'; end if;
  if p_to - p_from > 62 then raise exception 'Khoảng ngày quá dài'; end if;
  return query
  select m.user_id, s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         c.section_code, co.name, s.no
  from department_members m join profiles p on p.id = m.user_id and p.role in ('admin', 'lecturer')
  join semesters se on se.teacher_id = m.user_id join classes c on c.semester_id = se.id
  join courses co on co.id = c.course_id join sessions s on s.class_id = c.id
  left join class_schedules cs on cs.id = s.schedule_id
  where m.department_id = p_dept and m.share_schedule and s.date between p_from and p_to
  order by s.date, coalesce(s.start_time, cs.start_time) nulls last;
end $$;

-- dept_members trả thêm share_schedule (đổi kiểu trả về nên phải drop)
drop function if exists dept_members(uuid);
create function dept_members(p_dept uuid)
returns table (user_id uuid, full_name text, email text, role text, title text, joined_at timestamptz, active boolean, share_schedule boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_dept_member(p_dept) or is_admin()) then raise exception 'Không phải thành viên bộ môn này'; end if;
  return query
  select m.user_id, p.full_name, p.email, m.role, m.title, m.joined_at, p.role in ('admin', 'lecturer'), m.share_schedule
  from department_members m join profiles p on p.id = m.user_id
  where m.department_id = p_dept
  order by m.role = 'head' desc, p.full_name nulls last, p.email;
end $$;

-- ===== 3. HÔM NAY =====
-- kind: unmarked (buổi đã qua chưa điểm danh, 21 ngày gần nhất) / request (đơn chờ duyệt) /
--       ungraded (bài đã nộp chưa chấm) / dispute (khiếu nại điểm chưa trả lời)
create or replace function my_today()
returns table (kind text, class_id uuid, section_code text, course_name text, n int, ref_date date)
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.id, c.section_code, co.name from classes c join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id where se.teacher_id = auth.uid() and is_teacher()
  ), today as (select (now() at time zone 'Asia/Ho_Chi_Minh')::date d)
  select 'unmarked', m.id, m.section_code, m.name, count(*)::int, max(s.date)
  from mine m join sessions s on s.class_id = m.id, today
  where s.counted and s.date < today.d and s.date >= today.d - 21
    and not exists (select 1 from attendance a where a.session_id = s.id)
  group by m.id, m.section_code, m.name
  union all
  select 'request', m.id, m.section_code, m.name, count(*)::int, min(r.created_at::date)
  from mine m join requests r on r.class_id = m.id where r.status = 'pending'
  group by m.id, m.section_code, m.name
  union all
  select 'ungraded', m.id, m.section_code, m.name, count(*)::int, max(sb.submitted_at::date)
  from mine m join assignments a on a.class_id = m.id and a.is_graded and a.mode <> 'offline'
  join submissions sb on sb.assignment_id = a.id
  where sb.submitted_at is not null and sb.score is null
  group by m.id, m.section_code, m.name
  union all
  select 'dispute', m.id, m.section_code, m.name, count(*)::int, max(g.submitted_at::date)
  from mine m join enrollments e on e.class_id = m.id join grade_confirmations g on g.enrollment_id = e.id
  where g.status = 'disputed'
  group by m.id, m.section_code, m.name
$$;

-- ===== 5. REALTIME CHO CHUÔNG THÔNG BÁO (RLS vẫn áp dụng: mỗi người chỉ nhận của mình) =====
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
    execute 'alter publication supabase_realtime add table notifications';
  end if;
end $$;

-- ===== 6. GIỜ RIÊNG CHO TỪNG BUỔI (báo nghỉ / dạy bù / đổi phòng, kể cả do AI đọc thông báo) =====
-- Buổi dạy bù có thể khác giờ, khác tiết so với lịch cố định: cột trên sessions (null = theo lịch cố định).
alter table sessions add column if not exists start_time time;
alter table sessions add column if not exists end_time time;
alter table sessions add column if not exists period_from smallint check (period_from between 1 and 20);
alter table sessions add column if not exists period_to smallint check (period_to between 1 and 20);
alter table sessions add column if not exists note text;  -- vd "Dạy bù cho 12/12", "Nghỉ 12/12 (chưa có lịch bù)"

-- Xếp lại ngày theo lịch cố định (apply_class_schedule, hoặc sửa tay chỉ ngày) thì bỏ giờ riêng + ghi chú cũ;
-- cập nhật có kèm ghi chú / giờ riêng (dạy bù, đổi phòng) thì giữ.
create or replace function sessions_clear_override() returns trigger
language plpgsql as $$
begin
  if new.date is distinct from old.date and new.note is not distinct from old.note
     and new.start_time is not distinct from old.start_time and new.period_from is not distinct from old.period_from then
    new.start_time := null; new.end_time := null; new.period_from := null; new.period_to := null; new.note := null;
  end if;
  return new;
end $$;
drop trigger if exists sessions_clear_override on sessions;
create trigger sessions_clear_override before update of date on sessions
  for each row execute function sessions_clear_override();

-- Các hàm đọc giờ buổi học: ưu tiên giờ riêng của buổi (chép nguyên từ 0006 / 0011 / 0014, chỉ đổi cột giờ)
create or replace function lecturer_agenda(p_from date, p_to date)
returns table (kind text, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, class_id uuid, section_code text, course_name text, session_no smallint,
               assignment_id uuid, title text, due_at timestamptz, submitted int, total int)
language sql stable security definer set search_path = public as $$
  select 'session', s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time), coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to),
         coalesce(s.room, cs.room), c.id, c.section_code, co.name, s.no,
         null::uuid, null::text, null::timestamptz, null::int, null::int
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and se.teacher_id = auth.uid() and s.date between p_from and p_to
  union all
  select 'deadline', (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null, null, null, null, null,
         c.id, c.section_code, co.name, null, a.id, a.title, a.due_at,
         (select count(*)::int from submissions sb where sb.assignment_id = a.id and sb.submitted_at is not null),
         (select count(*)::int from enrollments e where e.class_id = c.id)
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where is_teacher() and se.teacher_id = auth.uid() and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by 2, 3 nulls last
$$;

create or replace function refresh_my_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;

  -- Hạn công việc tôi phụ trách
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'task_due', 'Sắp đến hạn: ' || t.title, d.name || ' · hạn ' || vn_when(t.due_at),
         '/bo-mon?task=' || t.id, 'due:' || t.id || ':' || extract(epoch from t.due_at)::bigint
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = me
  join departments d on d.id = t.department_id
  where t.status <> 'done' and t.due_at > now() and t.due_at <= lim and is_dept_member(t.department_id)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Họp / sự kiện bộ môn
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'event', 'Sắp diễn ra: ' || e.title,
         d.name || ' · ' || case when e.all_day then 'cả ngày ' || to_char(e.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                                 else vn_when(e.starts_at) end || coalesce(' · ' || e.location, ''),
         '/bo-mon?tab=lich', 'remind:' || e.id || ':' || extract(epoch from e.starts_at)::bigint
  from dept_events e join departments d on d.id = e.department_id
  where e.starts_at > now() and e.starts_at <= lim and is_dept_member(e.department_id)
    and (e.participants is null or me = any (e.participants))
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Lịch Outlook
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'outlook', 'Lịch Outlook: ' || c.title,
         case when c.all_day then 'Cả ngày ' || to_char(c.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(c.starts_at) end || coalesce(' · ' || c.location, ''),
         '/lich', 'cal:' || c.feed_id || ':' || md5(c.uid) || ':' || extract(epoch from c.starts_at)::bigint
  from calendar_events c
  where c.user_id = me and c.starts_at > now() and c.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Buổi dạy (giờ bắt đầu theo lịch học cố định; không có giờ thì tính 07:00)
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'teaching', 'Sắp dạy: ' || c.section_code || ' · Buổi ' || s.no,
         co.name || ' · ' || vn_when(x.at) || coalesce(' · phòng ' || coalesce(s.room, cs.room), ''),
         '/lop/' || c.id, 'teach:' || s.id || ':' || s.date
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  cross join lateral (select ((s.date + coalesce(coalesce(s.start_time, cs.start_time), time '07:00')) at time zone 'Asia/Ho_Chi_Minh') at) x
  where se.teacher_id = me and s.date between current_date - 1 and current_date + 2
    and x.at > now() and x.at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Hạn bài tập của lớp tôi dạy
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline', 'Hạn nộp bài: ' || a.title, c.section_code || ' · hạn ' || vn_when(a.due_at),
         '/lop/' || c.id, 'adue:' || a.id || ':' || extract(epoch from a.due_at)::bigint
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  where se.teacher_id = me and a.published and a.due_at > now() and a.due_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Dọn thông báo cũ hơn 60 ngày
  delete from notifications where user_id = me and created_at < now() - interval '60 days';

  select count(*)::int into n from notifications where user_id = me and read_at is null;
  return n;
end $$;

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
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to;
end $$;

revoke execute on function can_edit_grade_rules(), add_business_days(date, int), grade_due_date(text, text, date),
  class_grade_due(uuid), section_grade_due(uuid), dept_task_grade_due(), touch_grade_tasks(uuid), dept_sections_exam_changed(),
  grade_rules_changed(), dept_terms_school_changed(), my_grade_deadlines(date, date), calendar_export_grade_items(text),
  refresh_grade_reminders(), dept_set_share_schedule(uuid, boolean), dept_teaching_schedule(uuid, date, date),
  dept_members(uuid), my_today(), sessions_clear_override() from public, anon;
grant execute on function can_edit_grade_rules(), add_business_days(date, int), grade_due_date(text, text, date),
  my_grade_deadlines(date, date), refresh_grade_reminders(),
  dept_set_share_schedule(uuid, boolean), dept_teaching_schedule(uuid, date, date), dept_members(uuid), my_today() to authenticated;
grant execute on function calendar_export_grade_items(text) to anon, authenticated;
