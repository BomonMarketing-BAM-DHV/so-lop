-- Nâng cấp ngày 08/12/2026: chạy MỘT LẦN trên Supabase thật (đã có 0001–0005).
-- = 0006_lock_lecturer.sql + 0007_hierarchy_groups.sql. Không xoá dữ liệu.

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

-- =====================================================================
-- 0007 — Phân cấp Trường → Năm học → Học kỳ → Môn → Lớp, và chia nhóm tự động
--  * Bảng academic_years (năm học "2026-2027") + semesters.academic_year_id, term ("HK1").
--    semesters.code giữ nguyên dạng "2026-2027 HK1" cho tương thích.
--  * Bảng schools (danh sách trường của từng giảng viên) + classes.school_id.
--    Cột chữ classes.school vẫn giữ (phiếu điểm, hàm cũ dùng): trigger tự đồng bộ
--    hai chiều, nên create_class / clone_class cũ không phải sửa.
--  * auto_group(): tạo Nhóm 1..N và chia sinh viên (đều theo MSSV hoặc ngẫu nhiên).
--  Chỉ thêm bảng / cột / hàm, không xoá dữ liệu. Chạy trọn trong một giao dịch.
-- =====================================================================
begin;

create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  unique (teacher_id, name)
);
alter table schools enable row level security;
create policy schools_teacher on schools for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
grant select, insert, update, delete on schools to authenticated;

alter table classes add column if not exists school_id uuid references schools(id) on delete set null;
create index if not exists classes_school on classes (school_id);

-- Đồng bộ classes.school (chữ) ↔ classes.school_id
create or replace function classes_sync_school() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_teacher uuid; v_name text := nullif(btrim(coalesce(new.school, '')), '');
begin
  select teacher_id into v_teacher from semesters where id = new.semester_id;
  if new.school_id is not null and (tg_op = 'INSERT' or new.school_id is distinct from old.school_id) then
    select name into new.school from schools where id = new.school_id and teacher_id = v_teacher;
    if not found then raise exception 'Trường không thuộc giảng viên này'; end if;
  elsif v_name is null then
    new.school := null;
    new.school_id := null;
  elsif tg_op = 'INSERT' or new.school is distinct from old.school or new.school_id is null then
    insert into schools (teacher_id, name) values (v_teacher, v_name) on conflict (teacher_id, name) do nothing;
    select id into new.school_id from schools where teacher_id = v_teacher and name = v_name;
    new.school := v_name;
  end if;
  return new;
end $$;
drop trigger if exists classes_sync_school on classes;
create trigger classes_sync_school before insert or update of school, school_id, semester_id on classes
  for each row execute function classes_sync_school();

-- Đổi tên trường → đổi chữ ở mọi lớp của trường đó
create or replace function schools_rename() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update classes set school = new.name where school_id = new.id;
  return new;
end $$;
drop trigger if exists schools_rename on schools;
create trigger schools_rename after update of name on schools
  for each row when (old.name is distinct from new.name) execute function schools_rename();

-- Gắn trường cho các lớp đã có
update classes set school = school where school is not null and school_id is null;

-- ===== NĂM HỌC → HỌC KỲ =====
create table if not exists academic_years (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (name ~ '^\d{4}-\d{4}$'),              -- '2026-2027'
  start_date date, end_date date,
  unique (teacher_id, name)
);
alter table academic_years enable row level security;
create policy academic_years_teacher on academic_years for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
grant select, insert, update, delete on academic_years to authenticated;

alter table semesters add column if not exists academic_year_id uuid references academic_years(id) on delete restrict;
alter table semesters add column if not exists term text;                -- 'HK1', 'HK2', 'HK hè'
create index if not exists semesters_year on semesters (academic_year_id);

-- Học kỳ đã có: tách "2026-2027 HK1" / "HK1 (2026 - 2027)" thành năm học + học kỳ
insert into academic_years (teacher_id, name)
select distinct s.teacher_id, m[1] || '-' || m[2]
from semesters s, regexp_match(s.code, '(\d{4})\s*-\s*(\d{4})') m
where m is not null
on conflict (teacher_id, name) do nothing;
update semesters s set
  academic_year_id = y.id,
  term = coalesce(nullif(btrim(regexp_replace(regexp_replace(s.code, '\(?\s*\d{4}\s*-\s*\d{4}\s*\)?', ''), '\s+', ' ', 'g')), ''), s.code)
from academic_years y
where s.academic_year_id is null and y.teacher_id = s.teacher_id
  and y.name = (select m[1] || '-' || m[2] from regexp_match(s.code, '(\d{4})\s*-\s*(\d{4})') m);

-- Tạo (hoặc lấy) năm học. p_name nhận "2026-2027", "2026 - 2027".
create or replace function ensure_academic_year(p_name text, p_start date default null, p_end date default null)
returns uuid language plpgsql as $$
declare m text[]; v_name text; v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo năm học'; end if;
  m := regexp_match(coalesce(p_name, ''), '^\s*(\d{4})\s*-\s*(\d{4})\s*$');
  if m is null or m[2]::int <> m[1]::int + 1 then
    raise exception 'Năm học phải có dạng 2026-2027 (năm sau hơn năm trước 1)';
  end if;
  v_name := m[1] || '-' || m[2];
  insert into academic_years (teacher_id, name, start_date, end_date) values (auth.uid(), v_name, p_start, p_end)
  on conflict (teacher_id, name) do update
    set start_date = coalesce(excluded.start_date, academic_years.start_date),
        end_date = coalesce(excluded.end_date, academic_years.end_date)
  returning id into v_id;
  return v_id;
end $$;

-- Tạo (hoặc lấy) học kỳ trong một năm học. p_term: "HK1", "hk 2", "HK hè"…
create or replace function ensure_term(p_year uuid, p_term text) returns uuid
language plpgsql as $$
declare v_year text; v_term text; v_id uuid;
begin
  select name into v_year from academic_years where id = p_year and teacher_id = auth.uid();
  if v_year is null or not is_teacher() then raise exception 'Không tìm thấy năm học'; end if;
  v_term := regexp_replace(btrim(coalesce(p_term, '')), '\s+', ' ', 'g');
  v_term := regexp_replace(v_term, '^(?:hk|học kỳ|hoc ky)\s*(\d)$', 'HK\1', 'i');
  if v_term = '' then raise exception 'Chưa nhập học kỳ'; end if;
  insert into semesters (teacher_id, code, academic_year_id, term)
  values (auth.uid(), v_year || ' ' || v_term, p_year, v_term)
  on conflict (teacher_id, code) do update set academic_year_id = excluded.academic_year_id, term = excluded.term
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function ensure_academic_year(text, date, date), ensure_term(uuid, text) from public, anon;
grant execute on function ensure_academic_year(text, date, date), ensure_term(uuid, text) to authenticated;

-- Tạo Nhóm 1..p_count (nếu chưa có) rồi chia sinh viên.
--  p_only_empty = false: chia lại TẤT CẢ, liền khối theo MSSV (hoặc ngẫu nhiên), số người chênh nhau tối đa 1.
--  p_only_empty = true : chỉ xếp bạn chưa có nhóm, mỗi bạn vào nhóm đang ít người nhất.
-- Trả về số sinh viên đã xếp.
create or replace function auto_group(p_class uuid, p_kind group_kind, p_count int,
                                      p_random boolean default false, p_only_empty boolean default false)
returns int language plpgsql as $$
declare v_groups uuid[]; v_total int; v_i int := 0; v_g uuid; r record;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_count is null or p_count < 1 or p_count > 100 then raise exception 'Số nhóm phải từ 1 đến 100'; end if;

  insert into class_groups (class_id, kind, name)
  select p_class, p_kind, 'Nhóm ' || g from generate_series(1, p_count) g
  on conflict (class_id, kind, name) do nothing;
  select array_agg(cg.id order by g) into v_groups
  from generate_series(1, p_count) g
  join class_groups cg on cg.class_id = p_class and cg.kind = p_kind and cg.name = 'Nhóm ' || g;

  if not p_only_empty then
    select count(*) into v_total from enrollments where class_id = p_class;
    for r in select e.id from enrollments e join students s on s.id = e.student_id
             where e.class_id = p_class
             order by case when p_random then random() end, s.student_code loop
      v_g := v_groups[(v_i * p_count / v_total) + 1];
      if p_kind = 'TT' then update enrollments set tt_group_id = v_g where id = r.id;
      else update enrollments set ck_group_id = v_g where id = r.id; end if;
      v_i := v_i + 1;
    end loop;
  else
    for r in select e.id from enrollments e join students s on s.id = e.student_id
             where e.class_id = p_class
               and (case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end) is null
             order by case when p_random then random() end, s.student_code loop
      select g.id into v_g
      from unnest(v_groups) with ordinality g(id, ord)
      order by (select count(*) from enrollments e2 where e2.class_id = p_class
                  and (case when p_kind = 'TT' then e2.tt_group_id else e2.ck_group_id end) = g.id), g.ord
      limit 1;
      if p_kind = 'TT' then update enrollments set tt_group_id = v_g where id = r.id;
      else update enrollments set ck_group_id = v_g where id = r.id; end if;
      v_i := v_i + 1;
    end loop;
  end if;
  return v_i;
end $$;

revoke execute on function auto_group(uuid, group_kind, int, boolean, boolean) from public, anon;
grant execute on function auto_group(uuid, group_kind, int, boolean, boolean) to authenticated;
revoke execute on function classes_sync_school(), schools_rename() from public, anon, authenticated;

commit;
