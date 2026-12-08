-- =====================================================================
-- 0006 — Khoá / mở khoá giảng viên cho đúng nghĩa
--  * Tài khoản bị khoá (admin_set_role → 'student') không còn đọc/ghi được
--    dữ liệu lớp cũ của mình qua API: các hàm sở hữu kiểm thêm is_teacher().
--  * admin_lecturers() vẫn liệt kê giảng viên đã bị khoá để admin mở khoá lại.
--  Không đổi bảng, không đụng dữ liệu.
-- =====================================================================

create or replace function owns_semester(p_semester uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from semesters s where s.id = p_semester and s.teacher_id = auth.uid())
$$;

create or replace function owns_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from classes c join semesters s on s.id = c.semester_id
                                  where c.id = p_class and s.teacher_id = auth.uid())
$$;

drop policy if exists semesters_teacher on semesters;
create policy semesters_teacher on semesters for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
drop policy if exists courses_teacher on courses;
create policy courses_teacher on courses for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());

create or replace function lecturer_agenda(p_from date, p_to date)
returns table (kind text, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, class_id uuid, section_code text, course_name text, session_no smallint,
               assignment_id uuid, title text, due_at timestamptz, submitted int, total int)
language sql stable security definer set search_path = public as $$
  select 'session', s.date, cs.start_time, cs.end_time, cs.period_from, cs.period_to,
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

-- Giảng viên bị khoá có role = 'student' nhưng vẫn là chủ học kỳ / đã dùng lời mời
create or replace function admin_lecturers()
returns table (user_id uuid, email text, full_name text, role text, created_at timestamptz,
               semesters int, classes int, students int, submissions int, storage_mb numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.created_at,
    (select count(*)::int from semesters s where s.teacher_id = p.id),
    (select count(*)::int from classes c join semesters s on s.id = c.semester_id where s.teacher_id = p.id),
    (select count(*)::int from enrollments e join classes c on c.id = e.class_id join semesters s on s.id = c.semester_id where s.teacher_id = p.id),
    (select count(*)::int from submissions sb join assignments a on a.id = sb.assignment_id join classes c on c.id = a.class_id
       join semesters s on s.id = c.semester_id where s.teacher_id = p.id and sb.submitted_at is not null),
    (select round(coalesce(sum((f->>'size')::numeric), 0) / 1048576, 1)
       from submissions sb join assignments a on a.id = sb.assignment_id join classes c on c.id = a.class_id
       join semesters s on s.id = c.semester_id, jsonb_array_elements(coalesce(sb.files, '[]')) f
       where s.teacher_id = p.id)
  from profiles p
  where p.role in ('admin', 'lecturer')
     or (p.role = 'student' and p.student_code is null and (
           exists (select 1 from semesters s where s.teacher_id = p.id)
        or exists (select 1 from lecturer_invites i where i.email = lower(p.email) and i.used_at is not null)))
  order by p.created_at;
end $$;
