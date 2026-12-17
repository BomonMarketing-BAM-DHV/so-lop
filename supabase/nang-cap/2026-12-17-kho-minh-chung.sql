-- 0027: Kho minh chứng gắn với công việc (17/12/2026).
--
-- Thầy muốn quản lý công việc là chính, mỗi việc lưu được file, ảnh làm minh chứng để sau này dùng lại
-- (kê khai cuối năm, báo cáo, hồ sơ). Một minh chứng gắn với:
--   • một việc của tôi (my_items, việc riêng: chỉ chủ việc thấy), hoặc
--   • một công việc bộ môn (dept_tasks), hoặc
--   • không gắn việc nào (để riêng trong kho).
-- Quyền xem (theo yêu cầu của thầy: mỗi người chỉ thấy minh chứng mình tải lên, trưởng bộ môn xem được tổng hợp):
--   • người tải lên luôn thấy, sửa, xoá minh chứng của mình;
--   • minh chứng của công việc bộ môn: trưởng / phó bộ môn (role head) và quản trị xem được, không sửa, không xoá;
--   • minh chứng của việc riêng hoặc để riêng trong kho: chỉ người tải lên. Thành viên khác không thấy.
--   (Gắn thẻ người cùng làm và xác nhận sẽ thêm ở bước sau.)
-- Xoá việc KHÔNG xoá minh chứng: minh chứng còn trong kho, chỉ bỏ liên kết với việc.
-- File: Cloudflare R2 (hoặc bucket riêng tư "evidence" trên Supabase khi chưa có R2), đường dẫn
--   mc/<id người tải lên>/<ngẫu nhiên>_<tên file>, tối đa 50 MB / file.
-- Không có cột nào cho số CCCD, số tài khoản hay dữ liệu nhạy cảm; không có dữ liệu sinh viên.
--
-- Chỉ thêm bảng / hàm / chính sách; r2_check() được viết lại, giữ nguyên luật cũ và thêm nhánh minh chứng.
-- app_schema_version() = 27. Cần chạy sau file 2026-12-15-dau-muc-nhieu-cap.sql (0026). Chạy lại file này lần nữa vẫn an toàn.

-- 1. Bảng minh chứng
create table if not exists evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  item_id uuid references my_items(id) on delete set null,
  task_id uuid references dept_tasks(id) on delete set null,
  kind text not null check (kind in ('file', 'link')),
  category text not null default 'khac'
    check (category in ('quyet_dinh', 'giay_moi', 'anh', 'xuat_ban', 'toan_van', 'chung_nhan', 'bien_ban', 'khac')),
  title text not null check (length(trim(title)) between 1 and 300),
  note text check (note is null or length(note) <= 2000),
  happened_on date,
  storage text check (storage is null or storage in ('supabase', 'r2')),
  storage_path text unique,
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 52428800),
  mime text check (mime is null or length(mime) <= 200),
  url text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  created_at timestamptz not null default now(),
  check (item_id is null or task_id is null),
  check ((kind = 'file' and storage_path is not null and storage is not null and url is null)
      or (kind = 'link' and url is not null and storage_path is null)),
  check (storage_path is null or storage_path like 'mc/' || owner_id::text || '/%')
);
create index if not exists evidence_owner_id_fk_idx on evidence (owner_id, created_at desc);
create index if not exists evidence_item_id_fk_idx on evidence (item_id);
create index if not exists evidence_task_id_fk_idx on evidence (task_id);

-- Ai đọc được một minh chứng (dùng cho RLS của bảng và của file).
create or replace function evidence_visible(p_owner uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (p_owner = auth.uid() or (p_task is not null and can_manage_dept(dept_of_task(p_task))))
$$;

alter table evidence enable row level security;
drop policy if exists evidence_read on evidence;
drop policy if exists evidence_insert on evidence;
drop policy if exists evidence_update on evidence;
drop policy if exists evidence_delete on evidence;
create policy evidence_read on evidence for select
  using (owner_id = (select auth.uid()) and (select is_teacher())
         or task_id is not null and evidence_visible(owner_id, task_id));
-- Chỉ gắn vào việc riêng của chính mình, hoặc công việc của bộ môn mình là thành viên.
create policy evidence_insert on evidence for insert
  with check (owner_id = (select auth.uid()) and (select is_teacher())
    and (item_id is null or exists (select 1 from my_items i where i.id = item_id and i.user_id = (select auth.uid())))
    and (task_id is null or is_dept_member(dept_of_task(task_id))));
create policy evidence_update on evidence for update
  using (owner_id = (select auth.uid()) and (select is_teacher()))
  with check (owner_id = (select auth.uid()) and (select is_teacher())
    and (item_id is null or exists (select 1 from my_items i where i.id = item_id and i.user_id = (select auth.uid())))
    and (task_id is null or is_dept_member(dept_of_task(task_id))));
create policy evidence_delete on evidence for delete
  using (owner_id = (select auth.uid()) and (select is_teacher()));
grant select, insert, delete on evidence to authenticated;
-- Không cho đổi người tải lên, loại, đường dẫn file: chỉ sửa thông tin mô tả và việc gắn kèm.
revoke update on evidence from authenticated;
grant update (item_id, task_id, category, title, note, happened_on, url) on evidence to authenticated;

-- 2. File: người tải lên (phần thứ 2 của đường dẫn mc/<id>/<tên>)
create or replace function storage_evidence_owner(p_name text) returns uuid
language sql immutable set search_path = public, extensions, pg_temp as $$
  select case when split_part(p_name, '/', 1) = 'mc'
               and split_part(p_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create or replace function evidence_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (
    storage_evidence_owner(p_name) = auth.uid()
    or exists (select 1 from evidence e where e.storage_path = p_name and e.task_id is not null
               and evidence_visible(e.owner_id, e.task_id)))
$$;

create or replace function evidence_can_write(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and storage_evidence_owner(p_name) = auth.uid()
$$;

-- Bucket riêng tư khi chưa cấu hình R2.
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidence', 'evidence', false, 52428800)
on conflict (id) do nothing;
drop policy if exists evidence_files_read on storage.objects;
drop policy if exists evidence_files_insert on storage.objects;
drop policy if exists evidence_files_delete on storage.objects;
create policy evidence_files_read on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and evidence_can_read(name));
create policy evidence_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and evidence_can_write(name));
create policy evidence_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'evidence' and evidence_can_write(name));

-- 3. r2_check: giữ nguyên luật của 0013, thêm đường dẫn minh chứng mc/<id>/<tên file> (3 phần).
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

  if n = 4 then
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

revoke execute on function evidence_visible(uuid, uuid), storage_evidence_owner(text), evidence_can_read(text),
  evidence_can_write(text), r2_check(text, text, bigint) from public, anon;
grant execute on function evidence_visible(uuid, uuid), storage_evidence_owner(text), evidence_can_read(text),
  evidence_can_write(text), r2_check(text, text, bigint) to authenticated;

-- 4. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 27 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
