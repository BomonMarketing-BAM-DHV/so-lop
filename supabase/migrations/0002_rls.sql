-- =====================================================================
-- Sổ lớp mini-LMS · 0002_rls.sql
-- Row Level Security + tạo hồ sơ (profiles) tự động khi có người đăng ký.
--   GV: toàn quyền trên dữ liệu thuộc semesters.teacher_id = auth.uid()
--   SV: chỉ đọc dữ liệu của chính mình; ghi qua hàm (0003) hoặc chính sách hẹp.
-- Chạy sau 0001_schema.sql.
-- =====================================================================

-- ===== DANH SÁCH EMAIL GIẢNG VIÊN =====
-- Người đầu tiên đăng ký khi chưa có giảng viên nào sẽ thành giảng viên (khởi tạo).
-- Muốn thêm giảng viên khác: insert into teacher_emails values ('email@...');
create table teacher_emails (
  email text primary key check (email = lower(email))
);
alter table teacher_emails enable row level security;          -- không ai đọc qua API

-- ===== HÀM TRỢ GIÚP (security definer để tránh vòng lặp RLS) =====
create or replace function is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'teacher')
$$;

create or replace function owns_semester(p_semester uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from semesters s where s.id = p_semester and s.teacher_id = auth.uid())
$$;

create or replace function owns_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes c join semesters s on s.id = c.semester_id
                 where c.id = p_class and s.teacher_id = auth.uid())
$$;

create or replace function my_student_id() returns uuid
language sql stable security definer set search_path = public as $$
  select st.id from profiles p join students st on st.student_code = p.student_code
  where p.id = auth.uid() and p.role = 'student'
$$;

create or replace function is_my_enrollment(p_enrollment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e where e.id = p_enrollment and e.student_id = my_student_id())
$$;

create or replace function in_my_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e where e.class_id = p_class and e.student_id = my_student_id())
$$;

-- ===== TẠO HỒ SƠ KHI ĐĂNG KÝ =====
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(coalesce(new.email, ''));
        v_code text;
        v_role text := 'student';
begin
  if exists (select 1 from teacher_emails where email = v_email)
     or not exists (select 1 from profiles where role = 'teacher') then
    v_role := 'teacher';
  else
    select student_code into v_code from students
    where lower(school_email) = v_email or lower(email) = v_email
    order by (lower(school_email) = v_email) desc nulls last
    limit 1;
    if v_code is not null and exists (select 1 from profiles where student_code = v_code) then
      v_code := null;                                          -- MSSV đã có tài khoản khác
    end if;
  end if;
  insert into profiles (id, role, full_name, student_code)
  values (new.id, v_role, nullif(new.raw_user_meta_data->>'full_name', ''), v_code);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ===== BẬT RLS =====
alter table profiles            enable row level security;
alter table semesters           enable row level security;
alter table courses             enable row level security;
alter table classes             enable row level security;
alter table students            enable row level security;
alter table class_groups        enable row level security;
alter table enrollments         enable row level security;
alter table sessions            enable row level security;
alter table attendance          enable row level security;
alter table requests            enable row level security;
alter table assignments         enable row level security;
alter table submissions         enable row level security;
alter table peer_reviews        enable row level security;
alter table grade_confirmations enable row level security;

-- ----- profiles -----
create policy profiles_self_read   on profiles for select using (id = auth.uid());
create policy profiles_self_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from profiles p where p.id = auth.uid())
              and student_code is not distinct from (select student_code from profiles p where p.id = auth.uid()));

-- ----- semesters / courses: của chính giảng viên -----
create policy semesters_teacher on semesters for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and is_teacher());
create policy courses_teacher on courses for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and is_teacher());

-- ----- classes -----
-- Kiểm theo semester_id của chính dòng (không qua owns_class), để INSERT ... RETURNING
-- thấy được lớp vừa tạo.
create policy classes_teacher on classes for all
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));
create policy classes_student_read on classes for select using (in_my_class(id));

-- ----- students: GV thấy SV trong lớp mình; SV thấy chính mình -----
create policy students_teacher_read on students for select
  using (exists (select 1 from enrollments e where e.student_id = students.id and owns_class(e.class_id)));
create policy students_teacher_update on students for update
  using (exists (select 1 from enrollments e where e.student_id = students.id and owns_class(e.class_id)));
create policy students_self_read on students for select using (id = my_student_id());
-- thêm SV mới đi qua import_roster (security definer, bên dưới)

-- ----- bảng theo lớp: GV toàn quyền -----
create policy class_groups_teacher on class_groups for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy enrollments_teacher  on enrollments  for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy sessions_teacher     on sessions     for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy requests_teacher     on requests     for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy assignments_teacher  on assignments  for all using (owns_class(class_id)) with check (owns_class(class_id));

create policy attendance_teacher on attendance for all
  using (exists (select 1 from sessions s where s.id = session_id and owns_class(s.class_id)))
  with check (exists (select 1 from sessions s join enrollments e on e.class_id = s.class_id
                      where s.id = session_id and e.id = enrollment_id and owns_class(s.class_id)));
create policy submissions_teacher on submissions for all
  using (exists (select 1 from assignments a where a.id = assignment_id and owns_class(a.class_id)))
  with check (exists (select 1 from assignments a join enrollments e on e.class_id = a.class_id
                      where a.id = assignment_id and e.id = enrollment_id and owns_class(a.class_id)));
create policy peer_reviews_teacher on peer_reviews for all
  using (exists (select 1 from class_groups g where g.id = group_id and owns_class(g.class_id)))
  with check (exists (select 1 from class_groups g where g.id = group_id and owns_class(g.class_id)));
create policy grade_conf_teacher on grade_confirmations for all
  using (exists (select 1 from enrollments e where e.id = enrollment_id and owns_class(e.class_id)))
  with check (exists (select 1 from enrollments e where e.id = enrollment_id and owns_class(e.class_id)));

-- ----- sinh viên: chỉ đọc của mình -----
create policy enrollments_self   on enrollments  for select using (student_id = my_student_id());
create policy sessions_student   on sessions     for select using (in_my_class(class_id));
create policy class_groups_student on class_groups for select using (in_my_class(class_id));
create policy assignments_student  on assignments  for select using (in_my_class(class_id));
create policy attendance_self    on attendance   for select using (is_my_enrollment(enrollment_id));
create policy submissions_self   on submissions  for select using (is_my_enrollment(enrollment_id));
create policy requests_self_read on requests     for select using (is_my_enrollment(enrollment_id));
create policy requests_self_insert on requests   for insert
  with check (is_my_enrollment(enrollment_id) and status = 'pending'
              and exists (select 1 from enrollments e where e.id = enrollment_id and e.class_id = requests.class_id));
create policy peer_reviews_self_read on peer_reviews for select using (is_my_enrollment(reviewer_id));
create policy grade_conf_self_read   on grade_confirmations for select using (is_my_enrollment(enrollment_id));
-- Ghi % đóng góp, xác nhận điểm, quét QR: qua hàm trong 0003 (kiểm cờ Cổng của lớp).

-- ===== VIEW ĐIỂM =====
-- v_grades (0001) đổi tên thành v_grades_all và chỉ dùng nội bộ. v_grades mới chạy với
-- quyền chủ sở hữu view (để đếm "số buổi đã học" trên cả lớp, kể cả khi SV gọi) nhưng
-- tự lọc theo người gọi: GV thấy lớp của mình; SV chỉ thấy dòng của mình khi lớp bật
-- portal.show_grades. (Cố ý KHÔNG dùng security_invoker.)
alter view v_grades rename to v_grades_all;
create view v_grades as
  select g.* from v_grades_all g
  where owns_class(g.class_id)
     or (is_my_enrollment(g.enrollment_id)
         and coalesce((select (c.portal->>'show_grades')::boolean from classes c where c.id = g.class_id), false));
revoke all on v_grades_all from public, anon, authenticated;
revoke all on v_grades from public, anon;
grant select on v_grades to authenticated;

-- ===== import_roster: security definer + kiểm quyền =====
-- (SV có thể đã có hồ sơ từ lớp của giảng viên khác; bản gốc chạy theo RLS sẽ bị chặn.)
create or replace function import_roster(p_class uuid, p_rows jsonb)
returns table (added int, existed int, invalid int)
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_code text; v_sid uuid; v_added int := 0; v_existed int := 0; v_invalid int := 0;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := upper(regexp_replace(coalesce(r->>'mssv',''), '\s', '', 'g'));
    if v_code = '' or coalesce(trim(r->>'ho_ten'),'') = '' then v_invalid := v_invalid + 1; continue; end if;

    insert into students (student_code, full_name, email, phone)
    values (v_code, trim(r->>'ho_ten'), nullif(trim(r->>'email'),''), nullif(trim(r->>'sdt'),''))
    on conflict (student_code) do update
      set email = coalesce(excluded.email, students.email),
          phone = coalesce(excluded.phone, students.phone)
    returning id into v_sid;

    insert into enrollments (class_id, student_id) values (p_class, v_sid)
    on conflict (class_id, student_id) do nothing;
    if found then v_added := v_added + 1; else v_existed := v_existed + 1; end if;
  end loop;
  return query select v_added, v_existed, v_invalid;
end $$;

-- Hàm nội bộ: không cho khách (anon) gọi.
revoke execute on function import_roster(uuid, jsonb) from public, anon;
revoke execute on function clone_class(uuid, uuid, text, text, smallint) from public, anon;
grant execute on function import_roster(uuid, jsonb) to authenticated;
grant execute on function clone_class(uuid, uuid, text, text, smallint) to authenticated;
