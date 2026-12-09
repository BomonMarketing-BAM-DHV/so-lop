-- 0015: Vai trò bộ môn linh hoạt + Chương trình đào tạo (CTĐT).
--
-- 1. Bộ môn không bắt buộc có "trưởng bộ môn": quản trị (admin) luôn quản lý được nên
--    admin có thể chỉ là thành viên với chức danh "Giảng viên". Admin là thành viên bộ môn
--    vẫn giữ quyền sửa / xoá như người quản lý (is_dept_head).
-- 2. Mời trước vào bộ môn: dept_member_invites (email đã được mời làm giảng viên) — người đó
--    đăng ký xong là tự vào bộ môn với đúng vai trò + chức danh (vd Phó trưởng bộ môn).
-- 3. CTĐT: programs (chương trình) → program_courses (môn theo mã môn, tín chỉ, học kỳ…).
--    Thành viên bộ môn đọc; người quản lý bộ môn nhập / sửa (import từ Excel).

-- ===== 1. VAI TRÒ =====
create or replace function is_dept_head(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m
                                  where m.department_id = p_dept and m.user_id = auth.uid()
                                    and (m.role = 'head' or is_admin()))
$$;

create or replace function create_department(p_name text, p_school text default null, p_description text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên tạo được bộ môn'; end if;
  insert into departments (name, school, description, created_by)
  values (trim(p_name), nullif(trim(p_school), ''), nullif(trim(p_description), ''), auth.uid()) returning id into v_id;
  insert into department_members (department_id, user_id, role, title) values (v_id, auth.uid(), 'member', 'Giảng viên');
  insert into task_categories (department_id, name, color, sort_order) values
    (v_id, 'Giảng dạy & Khảo thí', 'cyan', 1), (v_id, 'Hành chính Bộ môn', 'amber', 2),
    (v_id, 'Nghiên cứu Khoa học', 'violet', 3), (v_id, 'Hướng dẫn Sinh viên', 'emerald', 4),
    (v_id, 'Sự kiện & Đối ngoại', 'fuchsia', 5);
  return v_id;
end $$;

-- Bỏ luật "luôn còn ≥ 1 trưởng bộ môn" (quản trị luôn quản lý được)
create or replace function dept_set_member(p_dept uuid, p_user uuid, p_role text default 'member', p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  if not exists (select 1 from profiles where id = p_user and role in ('admin', 'lecturer')) then
    raise exception 'Chỉ thêm được giảng viên đã có tài khoản';
  end if;
  insert into department_members (department_id, user_id, role, title)
  values (p_dept, p_user, p_role, nullif(trim(p_title), ''))
  on conflict (department_id, user_id) do update set role = excluded.role, title = excluded.title;
end $$;

create or replace function dept_remove_member(p_dept uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (can_manage_dept(p_dept) or (p_user = auth.uid() and is_dept_member(p_dept))) then
    raise exception 'Chỉ trưởng bộ môn hoặc quản trị';
  end if;
  delete from department_members where department_id = p_dept and user_id = p_user;
  delete from dept_task_assignees a using dept_tasks t
  where a.task_id = t.id and t.department_id = p_dept and a.user_id = p_user;
end $$;

-- ===== 2. MỜI TRƯỚC VÀO BỘ MÔN =====
create table dept_member_invites (
  department_id uuid not null references departments on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%@%'),
  role text not null default 'member' check (role in ('head', 'member')),
  title text,
  invited_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (department_id, email)
);
alter table dept_member_invites enable row level security;
create policy dept_member_invites_read on dept_member_invites for select using (can_manage_dept(department_id));
grant select on dept_member_invites to authenticated;

-- Email đã có tài khoản giảng viên → thêm thẳng; email đã được mời làm giảng viên → chờ đăng ký.
create or replace function dept_invite_member(p_dept uuid, p_email text, p_role text default 'member', p_title text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
        v_user uuid;
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  select id into v_user from profiles where email = v_email and role in ('admin', 'lecturer');
  if v_user is not null then
    perform dept_set_member(p_dept, v_user, p_role, p_title);
    return 'added';
  end if;
  if not exists (select 1 from lecturer_invites where email = v_email and used_at is null) then
    raise exception 'Email này chưa được mời làm giảng viên. Vào trang Quản trị mời bằng email trước.';
  end if;
  insert into dept_member_invites (department_id, email, role, title, invited_by)
  values (p_dept, v_email, p_role, nullif(trim(p_title), ''), auth.uid())
  on conflict (department_id, email) do update set role = excluded.role, title = excluded.title;
  return 'pending';
end $$;

create or replace function dept_cancel_invite(p_dept uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  delete from dept_member_invites where department_id = p_dept and email = lower(trim(p_email));
end $$;

-- Giảng viên đăng ký xong (hồ sơ có role lecturer/admin) → vào các bộ môn đã mời trước
create or replace function apply_dept_member_invites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role in ('admin', 'lecturer') and new.email is not null then
    insert into department_members (department_id, user_id, role, title)
    select i.department_id, new.id, i.role, i.title from dept_member_invites i where i.email = lower(new.email)
    on conflict (department_id, user_id) do nothing;
    delete from dept_member_invites where email = lower(new.email);
  end if;
  return new;
end $$;
create trigger profiles_dept_invites after insert or update of role on profiles
  for each row execute function apply_dept_member_invites();

-- ===== 3. CHƯƠNG TRÌNH ĐÀO TẠO =====
create table programs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  code text,                                          -- mã CTĐT / mã ngành (tuỳ chọn)
  name text not null check (length(trim(name)) > 0),  -- vd "Marketing" / "Digital Marketing"
  cohort text,                                        -- khoá áp dụng, vd "K2025" hoặc "2025–2029"
  level text,                                         -- Đại học chính quy, Liên thông…
  note text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index programs_dept on programs (department_id);

create table program_courses (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs on delete cascade,
  department_id uuid not null references departments on delete cascade,
  course_code text,
  course_name text not null check (length(trim(course_name)) > 0),
  credits numeric(4, 1) check (credits >= 0),
  semester_no smallint check (semester_no between 1 and 20),   -- học kỳ thứ mấy trong CTĐT
  kind text check (kind in ('required', 'elective')),          -- bắt buộc / tự chọn
  theory_hours smallint check (theory_hours >= 0),
  practice_hours smallint check (practice_hours >= 0),
  block text,                                                  -- khối kiến thức (đại cương, cơ sở ngành…)
  note text,
  sort_order int not null default 0
);
create index program_courses_program on program_courses (program_id, sort_order);
create unique index program_courses_code on program_courses (program_id, lower(course_code)) where course_code is not null;
create index program_courses_dept_code on program_courses (department_id, lower(course_code));

-- department_id của môn luôn theo chương trình
create or replace function program_courses_dept() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select department_id into new.department_id from programs where id = new.program_id;
  return new;
end $$;
create trigger program_courses_dept before insert or update of program_id on program_courses
  for each row execute function program_courses_dept();

alter table programs enable row level security;
alter table program_courses enable row level security;
create policy programs_read on programs for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy programs_manage on programs for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy program_courses_read on program_courses for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy program_courses_manage on program_courses for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
grant select, insert, update, delete on programs, program_courses to authenticated;

-- Nhập danh sách môn từ Excel: p_rows = [{course_code, course_name, credits, semester_no, kind,
-- theory_hours, practice_hours, block, note}]. Trùng mã môn → cập nhật; p_replace = xoá môn cũ trước.
create or replace function import_program_courses(p_program uuid, p_rows jsonb, p_replace boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare v_dept uuid;
        r jsonb;
        v_n int := 0;
        v_sort int;
        v_code text;
        v_name text;
begin
  select department_id into v_dept from programs where id = p_program;
  if v_dept is null or not can_manage_dept(v_dept) then raise exception 'Chỉ người quản lý bộ môn nhập được CTĐT'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Tối đa 500 môn mỗi lần nhập'; end if;
  if p_replace then delete from program_courses where program_id = p_program; end if;
  select coalesce(max(sort_order), 0) into v_sort from program_courses where program_id = p_program;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := nullif(upper(regexp_replace(coalesce(r->>'course_code', ''), '\s+', '', 'g')), '');
    v_name := nullif(trim(coalesce(r->>'course_name', '')), '');
    continue when v_name is null;
    v_sort := v_sort + 1;
    if v_code is not null and exists (select 1 from program_courses where program_id = p_program and lower(course_code) = lower(v_code)) then
      update program_courses set
        course_name = v_name,
        credits = nullif(r->>'credits', '')::numeric,
        semester_no = nullif(r->>'semester_no', '')::smallint,
        kind = nullif(r->>'kind', ''),
        theory_hours = nullif(r->>'theory_hours', '')::smallint,
        practice_hours = nullif(r->>'practice_hours', '')::smallint,
        block = nullif(trim(coalesce(r->>'block', '')), ''),
        note = nullif(trim(coalesce(r->>'note', '')), '')
      where program_id = p_program and lower(course_code) = lower(v_code);
    else
      insert into program_courses (program_id, department_id, course_code, course_name, credits, semester_no, kind,
                                   theory_hours, practice_hours, block, note, sort_order)
      values (p_program, v_dept, v_code, v_name, nullif(r->>'credits', '')::numeric, nullif(r->>'semester_no', '')::smallint,
              nullif(r->>'kind', ''), nullif(r->>'theory_hours', '')::smallint, nullif(r->>'practice_hours', '')::smallint,
              nullif(trim(coalesce(r->>'block', '')), ''), nullif(trim(coalesce(r->>'note', '')), ''), v_sort);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Danh mục môn cho ô "Chọn môn" (tạo lớp / thêm môn vào học kỳ): mọi CTĐT của các bộ môn mình thuộc.
create or replace function my_program_courses()
returns table (program_id uuid, program_name text, program_code text, cohort text, department_id uuid,
               course_code text, course_name text, credits numeric, semester_no smallint, kind text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.code, p.cohort, p.department_id, c.course_code, c.course_name, c.credits, c.semester_no, c.kind
  from programs p join program_courses c on c.program_id = p.id
  where is_dept_member(p.department_id) or can_manage_dept(p.department_id)
  order by p.name, p.cohort nulls last, c.semester_no nulls last, c.sort_order
$$;

revoke execute on function dept_invite_member(uuid, text, text, text), dept_cancel_invite(uuid, text),
  import_program_courses(uuid, jsonb, boolean), my_program_courses(), apply_dept_member_invites(), program_courses_dept() from public, anon;
grant execute on function dept_invite_member(uuid, text, text, text), dept_cancel_invite(uuid, text),
  import_program_courses(uuid, jsonb, boolean), my_program_courses() to authenticated;
