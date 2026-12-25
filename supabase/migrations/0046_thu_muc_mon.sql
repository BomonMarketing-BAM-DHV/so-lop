-- 0046: Thư mục môn cho thư viện học phần (25/12/2026, thầy Kiên chỉnh lại 0045): học liệu nằm trong THƯ MỤC MÔN riêng của
-- giảng viên, không tự gắn vào lớp nào. Lớp nào dạy môn đó thì giảng viên tích chọn thư mục cho lớp (classes.library_id);
-- chỉ lớp đã chọn mới thấy học liệu, giao được bài mẫu, và sinh viên của lớp đó mới xem được slide.
--
-- library_folders: thư mục môn (mã môn tuỳ chọn, tên, trường, số buổi), chỉ người tạo đọc / ghi.
-- course_materials.folder_id (bắt buộc) thay cho course_id (0045; cột cũ giữ lại, không dùng nữa, cho phép null).
--   Học liệu đã có theo môn (0045) được chuyển sang một thư mục mới cùng mã / tên môn; KHÔNG tự gắn vào lớp nào.
-- classes.library_id: thư mục học liệu lớp đang dùng (null = chưa chọn). Chỉ chọn được thư mục của chính chủ lớp.
-- File: hp/<folder_id>/<ngẫu nhiên>_<tên file> (đường dẫn như 0045, phần giữa nay là id thư mục).
-- course_material_assign: lớp phải đã chọn thư mục của bài mẫu. my_course_materials: theo thư mục lớp đã chọn.
-- Không xoá dữ liệu, không đổi công thức điểm. app_schema_version() = 46. Chạy lại vẫn an toàn.

create table if not exists library_folders (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  code text check (code is null or char_length(code) <= 40),
  name text not null check (char_length(btrim(name)) between 1 and 300),
  school text check (school is null or char_length(school) <= 200),
  session_count smallint not null default 15 check (session_count between 1 and 60),
  note text check (note is null or char_length(note) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists library_folders_teacher_id_fk_idx on library_folders (teacher_id);

alter table library_folders enable row level security;
drop policy if exists library_folders_own on library_folders;
create policy library_folders_own on library_folders for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
revoke all on library_folders from anon;
grant select, insert, update, delete on library_folders to authenticated;

create or replace function library_folders_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.teacher_id <> old.teacher_id then raise exception 'Không chuyển thư mục sang người khác'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists library_folders_touch on library_folders;
create trigger library_folders_touch before update on library_folders for each row execute function library_folders_touch();

create or replace function owns_library(p_folder uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from library_folders f where f.id = p_folder and f.teacher_id = auth.uid())
$$;
revoke execute on function owns_library(uuid) from public, anon;
grant execute on function owns_library(uuid) to authenticated;

-- 1. Học liệu thuộc thư mục
alter table course_materials add column if not exists folder_id uuid references library_folders(id) on delete cascade;
alter table course_materials alter column course_id drop not null;
create index if not exists course_materials_folder_idx on course_materials (folder_id, session_no, position);

-- chuyển học liệu theo môn (0045) sang thư mục mới cùng mã / tên môn
do $$
declare r record; v_folder uuid;
begin
  for r in
    select c.id, c.teacher_id, c.code, c.name,
           (select k.school from classes k where k.course_id = c.id and k.school is not null limit 1) school,
           greatest(coalesce((select max(k.session_total) from classes k where k.course_id = c.id), 0),
                    coalesce((select max(m.session_no) from course_materials m where m.course_id = c.id), 0), 1) n
    from courses c
    where exists (select 1 from course_materials m where m.course_id = c.id and m.folder_id is null)
  loop
    insert into library_folders (teacher_id, code, name, school, session_count)
    values (r.teacher_id, r.code, r.name, r.school, least(r.n, 60)) returning id into v_folder;
    update course_materials set folder_id = v_folder where course_id = r.id and folder_id is null;
  end loop;
end $$;
alter table course_materials alter column folder_id set not null;

drop policy if exists course_materials_teacher on course_materials;
create policy course_materials_teacher on course_materials for all
  using (owns_library(folder_id)) with check (owns_library(folder_id));

create or replace function course_materials_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.folder_id <> old.folder_id then raise exception 'Không chuyển học liệu sang thư mục khác'; end if;
  new.updated_at := now();
  return new;
end $$;

-- 2. Lớp tích chọn thư mục
alter table classes add column if not exists library_id uuid references library_folders(id) on delete set null;
create index if not exists classes_library_id_fk_idx on classes (library_id);

create or replace function classes_library_guard() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if new.library_id is not null and not exists (
       select 1 from library_folders f join semesters s on s.teacher_id = f.teacher_id
       where f.id = new.library_id and s.id = new.semester_id) then
    -- lớp chuyển sang giảng viên khác (transfer_class đổi học kỳ): bỏ chọn thư mục của người cũ
    if tg_op = 'UPDATE' and new.library_id is not distinct from old.library_id then
      new.library_id := null;
    else
      raise exception 'Chỉ chọn được thư mục học liệu của chính giảng viên dạy lớp';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists classes_library_guard on classes;
create trigger classes_library_guard before insert or update of library_id, semester_id on classes
  for each row execute function classes_library_guard();

-- 3. Quyền file: hp/<folder_id>/…
create or replace function storage_course_of(p_name text) returns uuid
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 3 or parts[1] <> 'hp' then return null; end if;
  return parts[2]::uuid;
exception when invalid_text_representation then return null;
end $$;

create or replace function course_file_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare f uuid := storage_course_of(p_name);
begin
  return f is not null and owns_library(f);
end $$;

create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  f uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if f is null then return false; end if;
  if owns_library(f) then return true; end if;
  return exists (
      select 1 from course_materials m
      where m.folder_id = f and m.kind <> 'bai_tap' and m.visible and m.files @> ref
        and exists (select 1 from classes k where k.library_id = f and in_my_class(k.id)))
    or exists (
      select 1 from assignments a
        join classes k on k.id = a.class_id
        join semesters s on s.id = k.semester_id
        join library_folders lf on lf.id = f and lf.teacher_id = s.teacher_id
      where a.published and a.attachments @> ref and in_my_class(k.id));
end $$;

-- 4. Giao bài mẫu: lớp phải đã chọn thư mục của bài
create or replace function course_material_assign(p_material uuid, p_class uuid, p_due_at timestamptz default null, p_published boolean default false)
returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m course_materials;
  v_lib uuid;
  v_kind text;
  v_mode text;
  v_id uuid;
begin
  select * into m from course_materials where id = p_material;
  if m.id is null or not owns_library(m.folder_id) then raise exception 'Không tìm thấy bài mẫu hoặc không có quyền'; end if;
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  select library_id into v_lib from classes where id = p_class;
  if v_lib is distinct from m.folder_id then raise exception 'Lớp chưa chọn thư mục học liệu này'; end if;
  if m.kind <> 'bai_tap' then raise exception 'Chỉ giao được bài tập mẫu'; end if;
  if exists (select 1 from assignments where class_id = p_class and material_id = m.id) then
    raise exception 'Lớp đã có bài “%” từ thư viện', m.title;
  end if;
  v_kind := coalesce(m.template->>'kind', 'individual');
  if v_kind not in ('individual', 'group_mid', 'group_final') then v_kind := 'individual'; end if;
  v_mode := coalesce(m.template->>'mode', 'file');
  if v_mode not in ('file', 'form', 'offline') then v_mode := 'file'; end if;
  insert into assignments (class_id, no, title, kind, mode, description, due_at, allow_late, is_graded, published, attachments, material_id,
                           form_schema)
  values (p_class, coalesce((select max(no) from assignments where class_id = p_class), 0) + 1, m.title, v_kind::asg_kind, v_mode,
          m.description, p_due_at, true, coalesce((m.template->>'is_graded')::boolean, false), coalesce(p_published, false),
          m.files, m.id, case when v_mode = 'form' then m.template->'form_schema' end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function course_material_assign(uuid, uuid, timestamptz, boolean) from public, anon;
grant execute on function course_material_assign(uuid, uuid, timestamptz, boolean) to authenticated;

-- 5. Cổng sinh viên: học liệu của thư mục lớp đã chọn
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.folder_id = k.library_id
  where k.id = p_class and (in_my_class(p_class) or owns_class(p_class)) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 46 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
