-- 0035: Sổ theo dõi buổi học tuỳ chỉnh + chuyển lớp sang giảng viên khác (21/12/2026; anh Hải nhờ qua thầy Kiên:
-- lớp 5 buổi, mỗi buổi 2 cột điểm danh 3 trạng thái, 2 cột kết quả hoạt động 3 mức màu, 1 cột ghi chú).
--
-- classes.tracker   jsonb, cấu hình các cột lặp lại ở MỖI buổi, giảng viên chủ lớp tự đặt (null = lớp chưa dùng):
--                     {"cols":[{"id":"dd1","label":"Điểm danh đầu giờ","kind":"state","options":[{"v":"cm","label":"Có mặt","color":"emerald"},…]},
--                              {"id":"gc","label":"Ghi chú","kind":"note"}]}
--                   kind: state (trạng thái chữ) | level (mức theo màu) | note (ghi chú tự do). Tối đa 12 cột, 8 lựa chọn / cột.
--                   Sửa qua quyền sửa lớp có sẵn (classes_teacher). Trình duyệt chuẩn hoá (web/lib/tracker.ts), database chỉ chặn hình dạng sai.
-- tracker_marks     (buổi, sinh viên, cột) → giá trị: mã lựa chọn, hoặc chữ ghi chú (≤ 500 ký tự). Chỉ chủ lớp đọc / ghi.
--                   KHÔNG đụng bảng attendance và KHÔNG vào công thức điểm (CLAUDE.md §5.2). Xoá buổi / sinh viên → xoá ô.
-- transfer_class(class, to_user)
--                   Chuyển hẳn 1 lớp (sinh viên, buổi, điểm danh, sổ theo dõi, bài tập, bài nộp, nhóm, đơn, điểm) sang giảng viên khác
--                   cùng bộ môn (quản trị: giảng viên bất kỳ). Lớp sang học kỳ cùng tên + môn cùng mã của người nhận (chưa có thì tạo).
--                   Người chuyển mất quyền với lớp ngay; người nhận có chuông (kind 'class'). File bài nộp giữ nguyên chỗ
--                   (quyền file theo mã lớp nên người nhận mở được). Lớp đang nối với phân công bộ môn thì đổi luôn GV của lớp học phần đó.
-- app_schema_version() = 35. Cần chạy sau 0034. Chạy lại vẫn an toàn.

-- ---------- Sổ theo dõi ----------
create or replace function tracker_valid(p jsonb) returns boolean
language sql immutable set search_path = public, extensions, pg_temp as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and jsonb_typeof(p->'cols') = 'array'
    and jsonb_array_length(p->'cols') <= 12
    and not exists (
      select 1 from jsonb_array_elements(p->'cols') c
      where jsonb_typeof(c) <> 'object'
         or coalesce(c->>'id', '') !~ '^[a-z0-9_-]{1,20}$'
         or coalesce(c->>'kind', '') not in ('state', 'level', 'note')
         or length(coalesce(c->>'label', '')) not between 1 and 40
         or (c->>'kind' <> 'note' and (jsonb_typeof(c->'options') <> 'array' or jsonb_array_length(c->'options') not between 1 and 8))
    )
  )
$$;

alter table classes add column if not exists tracker jsonb;
alter table classes drop constraint if exists classes_tracker_check;
alter table classes add constraint classes_tracker_check check (tracker_valid(tracker));

create table if not exists tracker_marks (
  session_id uuid not null references sessions(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  col text not null check (col ~ '^[a-z0-9_-]{1,20}$'),
  value text not null check (length(value) between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (session_id, enrollment_id, col)
);
create index if not exists tracker_marks_enrollment_id_fk_idx on tracker_marks (enrollment_id);

alter table tracker_marks enable row level security;
drop policy if exists tracker_marks_teacher on tracker_marks;
create policy tracker_marks_teacher on tracker_marks for all
  using (exists (select 1 from sessions s where s.id = session_id and owns_class(s.class_id)))
  with check (exists (select 1 from sessions s join enrollments e on e.class_id = s.class_id
                      where s.id = session_id and e.id = enrollment_id and owns_class(s.class_id)));
grant select, insert, update, delete on tracker_marks to authenticated;

-- ---------- Chuông thông báo: thêm loại 'class' ----------
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa', 'evidence', 'class'));

-- ---------- Chuyển lớp ----------
-- Người nhận hợp lệ: giảng viên / quản trị chưa bị khoá, khác mình, cùng ít nhất 1 bộ môn (quản trị thì không cần).
create or replace function class_transfer_targets()
returns table (user_id uuid, full_name text, email text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p.id, p.full_name, p.email from profiles p
  where is_teacher() and p.id <> auth.uid() and p.role in ('admin', 'lecturer')
    and (exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'admin')
         or exists (select 1 from department_members a join department_members b on b.department_id = a.department_id
                    where a.user_id = auth.uid() and b.user_id = p.id))
  order by p.full_name nulls last, p.email
$$;

create or replace function transfer_class(p_class uuid, p_to uuid) returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_sem semesters%rowtype; v_course courses%rowtype; v_year academic_years%rowtype;
  v_new_year uuid; v_new_sem uuid; v_new_course uuid; v_section text; v_dept_section uuid; v_who text;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_to is null or p_to = auth.uid() then raise exception 'Chọn giảng viên nhận lớp'; end if;
  if not exists (select 1 from class_transfer_targets() t where t.user_id = p_to) then
    raise exception 'Chỉ chuyển được cho giảng viên cùng bộ môn';
  end if;

  select s.* into v_sem from classes c join semesters s on s.id = c.semester_id where c.id = p_class;
  select co.* into v_course from classes c join courses co on co.id = c.course_id where c.id = p_class;
  select c.section_code, c.dept_section_id into v_section, v_dept_section from classes c where c.id = p_class;

  -- Năm học + học kỳ cùng tên của người nhận
  if v_sem.academic_year_id is not null then
    select * into v_year from academic_years where id = v_sem.academic_year_id;
    select id into v_new_year from academic_years where teacher_id = p_to and name = v_year.name;
    if v_new_year is null then
      insert into academic_years (teacher_id, name, start_date, end_date)
      values (p_to, v_year.name, v_year.start_date, v_year.end_date) returning id into v_new_year;
    end if;
  end if;
  insert into semesters (teacher_id, code, start_date, end_date, academic_year_id, term)
  values (p_to, v_sem.code, v_sem.start_date, v_sem.end_date, v_new_year, v_sem.term)
  on conflict (teacher_id, code) do update set academic_year_id = coalesce(semesters.academic_year_id, excluded.academic_year_id)
  returning id into v_new_sem;

  -- Môn cùng mã của người nhận
  if v_course.id is not null then
    insert into courses (teacher_id, code, name, credits)
    values (p_to, v_course.code, v_course.name, v_course.credits)
    on conflict (teacher_id, code) do update set name = coalesce(nullif(courses.name, ''), excluded.name)
    returning id into v_new_course;
  end if;

  -- school_id = null: trigger classes_sync_school tạo / nối trường cùng tên của người nhận theo cột chữ classes.school
  update classes set semester_id = v_new_sem, course_id = coalesce(v_new_course, course_id), school_id = null
  where id = p_class;

  if v_dept_section is not null then
    update dept_sections set lecturer_id = p_to where id = v_dept_section;
  end if;

  select coalesce(nullif(trim(full_name), ''), email) into v_who from profiles where id = auth.uid();
  perform notify_user(p_to, 'class', 'Nhận lớp ' || coalesce(v_course.name || ' · ', '') || v_section,
    coalesce(v_who, 'Đồng nghiệp') || ' đã chuyển lớp này sang thầy/cô, kèm danh sách, điểm danh và điểm.',
    '/lop/' || p_class, 'class-transfer:' || p_class || ':' || extract(epoch from now())::bigint);
  return v_new_sem;
end $$;

revoke execute on function transfer_class(uuid, uuid), class_transfer_targets() from public, anon;
grant execute on function transfer_class(uuid, uuid), class_transfer_targets() to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 35 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
