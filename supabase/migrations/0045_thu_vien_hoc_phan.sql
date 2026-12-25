-- 0045: Thư viện học phần (25/12/2026, thầy Kiên yêu cầu): mỗi môn (courses: giảng viên × mã môn) có một bộ
-- slide / tài liệu theo buổi và bài tập mẫu dùng chung. Mọi lớp của môn đó (học kỳ này và các học kỳ sau, vì
-- create_class dùng lại môn cùng mã) thấy cùng thư viện; bài tập mẫu "giao" sang lớp thành bài tập thật của lớp.
--
-- course_materials: kind 'slide' | 'tai_lieu' (sinh viên xem ở Cổng khi visible) | 'bai_tap' (mẫu, sinh viên không thấy).
--   session_no (buổi, null = cả môn), title, description, files [{path, name, size, type, store}] (≤ 20), url (link ngoài),
--   template jsonb của bài mẫu: {kind: individual|group_mid|group_final, mode: file|form|offline, is_graded, due_session}.
--   Chỉ giảng viên chủ môn đọc / ghi (owns_course).
-- assignments.material_id: bài giao từ mẫu nào (xoá mẫu → set null, bài của lớp vẫn còn).
-- course_material_assign(mẫu, lớp, hạn, công bố): tạo bài tập ở cuối danh sách của lớp, file đề dùng chung file của
--   thư viện (không chép file). Lớp đã có bài từ mẫu này thì báo lỗi.
-- my_course_materials(lớp): Cổng sinh viên đọc slide / tài liệu đang hiện của môn.
-- File: hp/<course_id>/<ngẫu nhiên>_<tên file>, 100 MB/file, trên R2 (nhánh mới của r2_check) hoặc bucket riêng tư
--   `course-library`. Giảng viên chủ môn đọc / ghi / xoá. Sinh viên của một lớp thuộc môn chỉ đọc file của slide /
--   tài liệu đang hiện, hoặc file của bài tập đã công bố trong lớp mình.
-- Không đổi bảng cũ (chỉ thêm cột), không đổi công thức điểm. app_schema_version() = 45. Chạy lại vẫn an toàn.

create or replace function owns_course(p_course uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from courses c where c.id = p_course and c.teacher_id = auth.uid())
$$;
revoke execute on function owns_course(uuid) from public, anon;
grant execute on function owns_course(uuid) to authenticated;

create table if not exists course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  kind text not null default 'slide' check (kind in ('slide', 'tai_lieu', 'bai_tap')),
  session_no smallint check (session_no between 1 and 60),
  title text not null check (char_length(btrim(title)) between 1 and 300),
  description text check (description is null or char_length(description) <= 20000),
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 20),
  url text check (url is null or (url ~* '^https?://' and char_length(url) <= 2000)),
  visible boolean not null default true,
  template jsonb not null default '{}'::jsonb check (jsonb_typeof(template) = 'object'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_materials_course_idx on course_materials (course_id, session_no, position);

alter table course_materials enable row level security;
drop policy if exists course_materials_teacher on course_materials;
create policy course_materials_teacher on course_materials for all
  using (owns_course(course_id)) with check (owns_course(course_id));
revoke all on course_materials from anon;
grant select, insert, update, delete on course_materials to authenticated;

create or replace function course_materials_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.course_id <> old.course_id then raise exception 'Không chuyển học liệu sang môn khác'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists course_materials_touch on course_materials;
create trigger course_materials_touch before update on course_materials for each row execute function course_materials_touch();

alter table assignments add column if not exists material_id uuid references course_materials(id) on delete set null;
create index if not exists assignments_material_id_fk_idx on assignments (material_id);

-- 1. Quyền file theo đường dẫn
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
declare c uuid := storage_course_of(p_name);
begin
  return c is not null and owns_course(c);
end $$;

create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  c uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if c is null then return false; end if;
  if owns_course(c) then return true; end if;
  return exists (
      select 1 from course_materials m
      where m.course_id = c and m.kind <> 'bai_tap' and m.visible and m.files @> ref
        and exists (select 1 from classes k where k.course_id = c and in_my_class(k.id)))
    or exists (
      select 1 from assignments a join classes k on k.id = a.class_id
      where k.course_id = c and a.published and a.attachments @> ref and in_my_class(k.id));
end $$;

revoke execute on function storage_course_of(text), course_file_can_write(text), course_file_can_read(text) from public, anon;
grant execute on function storage_course_of(text), course_file_can_write(text), course_file_can_read(text) to authenticated;

-- 2. Bucket riêng tư khi chưa có R2 (hoặc khi trình duyệt không gửi được tới R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-library', 'course-library', false, 104857600)
on conflict (id) do nothing;
drop policy if exists course_library_read on storage.objects;
drop policy if exists course_library_insert on storage.objects;
drop policy if exists course_library_update on storage.objects;
drop policy if exists course_library_delete on storage.objects;
create policy course_library_read on storage.objects for select to authenticated
  using (bucket_id = 'course-library' and course_file_can_read(name));
create policy course_library_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'course-library' and course_file_can_write(name));
create policy course_library_update on storage.objects for update to authenticated
  using (bucket_id = 'course-library' and course_file_can_write(name))
  with check (bucket_id = 'course-library' and course_file_can_write(name));
create policy course_library_delete on storage.objects for delete to authenticated
  using (bucket_id = 'course-library' and course_file_can_write(name));

-- 3. r2_check: giữ nguyên luật của 0038, thêm nhánh hp/… (trước nhánh minh chứng)
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 and parts[1] = 'de' then
    -- ----- file đề / tài liệu của bài tập (0038): de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if assignment_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if assignment_file_can_write(p_key) then return 0; end if;
    else
      if assignment_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'hp' then
    -- ----- thư viện học phần (0045): hp/<course_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if course_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if course_file_can_write(p_key) then return 0; end if;
    else
      if course_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 104857600 then raise exception 'File vượt giới hạn 100 MB'; end if;
        return 104857600;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'mc' then
    -- ----- minh chứng (0027) -----
    if p_action = 'read' then
      if evidence_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if evidence_can_write(p_key) then return 0; end if;
    else
      if evidence_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

-- 4. Giao bài tập mẫu cho lớp
create or replace function course_material_assign(p_material uuid, p_class uuid, p_due_at timestamptz default null, p_published boolean default false)
returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m course_materials;
  v_course uuid;
  v_kind text;
  v_mode text;
  v_id uuid;
begin
  select * into m from course_materials where id = p_material;
  if m.id is null or not owns_course(m.course_id) then raise exception 'Không tìm thấy bài mẫu hoặc không có quyền'; end if;
  select course_id into v_course from classes where id = p_class;
  if v_course is null or not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if v_course <> m.course_id then raise exception 'Lớp này không thuộc môn của thư viện'; end if;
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

-- 5. Cổng sinh viên: slide / tài liệu đang hiện của môn
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.course_id = k.course_id
  where k.id = p_class and (in_my_class(p_class) or owns_class(p_class)) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;
revoke execute on function my_course_materials(uuid) from public, anon;
grant execute on function my_course_materials(uuid) to authenticated;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 45 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
