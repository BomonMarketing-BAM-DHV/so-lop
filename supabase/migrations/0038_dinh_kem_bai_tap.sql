-- 0038: File đề đính kèm bài tập (22/12/2026, thầy Kiên yêu cầu): giảng viên đính file đề / tài liệu vào bài tập,
-- sinh viên tải về ở Cổng sinh viên. Trước đây phải chép nguyên văn đề vào ô hướng dẫn.
--
-- assignments.attachments jsonb: [{path, name, size, type, store}] (giống submissions.files).
-- Đường dẫn: de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file>, 50 MB/file, trên R2 hoặc bucket riêng tư `assignment-files`.
-- Quyền: chủ lớp đọc / ghi / xoá. Sinh viên của lớp chỉ đọc khi bài đã công bố VÀ file có trong attachments của bài
-- (file đã gỡ khỏi bài thì sinh viên không mở được nữa). Mọi file đính kèm đều là file sinh viên xem được:
-- không đính đáp án.
-- r2_check: giữ nguyên luật của 0027, thêm nhánh de/… (đặt trước nhánh bài nộp 4 phần).
-- Không đổi công thức điểm. app_schema_version() = 38. Chạy lại vẫn an toàn.

alter table assignments add column if not exists attachments jsonb not null default '[]'::jsonb;
do $$ begin
  alter table assignments add constraint assignments_attachments_array check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 20);
exception when duplicate_object then null; end $$;

-- 1. Quyền theo đường dẫn
create or replace function storage_assignment_file_parts(p_name text, out class_id uuid, out assignment_id uuid)
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'de' then return; end if;
  class_id := parts[2]::uuid;
  assignment_id := parts[3]::uuid;
exception when invalid_text_representation then class_id := null; assignment_id := null;
end $$;

create or replace function assignment_file_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare p record;
begin
  select * into p from storage_assignment_file_parts(p_name);
  if p.class_id is null then return false; end if;
  return owns_class(p.class_id) and exists (select 1 from assignments a where a.id = p.assignment_id and a.class_id = p.class_id);
end $$;

create or replace function assignment_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare p record;
begin
  select * into p from storage_assignment_file_parts(p_name);
  if p.class_id is null then return false; end if;
  if owns_class(p.class_id) then return true; end if;
  return in_my_class(p.class_id) and exists (
    select 1 from assignments a
    where a.id = p.assignment_id and a.class_id = p.class_id and a.published
      and a.attachments @> jsonb_build_array(jsonb_build_object('path', p_name)));
end $$;

revoke execute on function storage_assignment_file_parts(text), assignment_file_can_write(text), assignment_file_can_read(text) from public, anon;
grant execute on function storage_assignment_file_parts(text), assignment_file_can_write(text), assignment_file_can_read(text) to authenticated;

-- 2. Bucket riêng tư khi chưa có R2 (hoặc khi trình duyệt không gửi được tới R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('assignment-files', 'assignment-files', false, 52428800)
on conflict (id) do nothing;
drop policy if exists assignment_files_read on storage.objects;
drop policy if exists assignment_files_insert on storage.objects;
drop policy if exists assignment_files_update on storage.objects;
drop policy if exists assignment_files_delete on storage.objects;
create policy assignment_files_read on storage.objects for select to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_read(name));
create policy assignment_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assignment-files' and assignment_file_can_write(name));
create policy assignment_files_update on storage.objects for update to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_write(name))
  with check (bucket_id = 'assignment-files' and assignment_file_can_write(name));
create policy assignment_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_write(name));

-- 3. r2_check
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

-- 4. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 38 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
