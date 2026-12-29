-- 0056: Nộp bài thuyết trình nhóm (29/12/2026, thầy Kiên: "tạo chỗ cho sinh viên nộp bài thuyết trình của nhóm lên luôn,
-- bài thuyết trình này có thể cho các nhóm khác xem để theo dõi, yêu cầu nộp trước 3 ngày trước khi tới ngày thuyết trình").
--
-- Mỗi nhóm thuyết trình (class_groups kind 'TT') có 1 bài nộp ở bảng group_decks: file (pptx, ppt, pdf, key, odp; ≤ 5 file,
-- 50 MB/file) và / hoặc 1 link (Canva, Google Slides…). Bạn nào trong nhóm nộp / sửa cũng được (ghi bạn sửa sau cùng).
-- Hạn nộp tự tính: 23:59 (giờ VN) của ngày thuyết trình − 3 ngày; ngày thuyết trình = ngày buổi present_session của nhóm.
-- Chưa xếp buổi / buổi chưa có ngày → chưa có hạn. Nộp sau hạn vẫn nhận, ghi "Nộp trễ" theo lần nộp ĐẦU TIÊN (first_at);
-- sửa sau hạn thì giảng viên thấy "sửa lần cuối …".
-- Ai xem được: giảng viên chủ lớp; sinh viên cùng lớp (mọi nhóm) qua class_decks(lớp), mở file bằng link ký sẵn.
-- Sinh viên nộp khi Cổng sinh viên của lớp đang mở. Giảng viên nộp / sửa / xoá hộ được.
-- File: tt/<class_id>/<group_id>/<ngẫu nhiên>_<tên file> trên R2 (nhánh mới của r2_check) hoặc bucket riêng tư 'presentations'.
-- Không đổi công thức điểm. app_schema_version() = 56. Chạy lại vẫn an toàn.

-- 1. Bảng bài nộp
create table if not exists group_decks (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  group_id uuid not null unique references class_groups(id) on delete cascade,
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 5),
  url text check (url is null or (url ~* '^https?://[^\s]+$' and char_length(url) <= 1000)),
  first_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  submitted_by uuid references enrollments(id) on delete set null,
  check (jsonb_array_length(files) > 0 or url is not null)
);
create index if not exists group_decks_class_idx on group_decks (class_id);
create index if not exists group_decks_submitted_by_fk_idx on group_decks (submitted_by);

alter table group_decks enable row level security;
drop policy if exists group_decks_teacher_read on group_decks;
create policy group_decks_teacher_read on group_decks for select using (owns_class(class_id));
drop policy if exists group_decks_teacher_delete on group_decks;
create policy group_decks_teacher_delete on group_decks for delete using (owns_class(class_id));
grant select, delete on group_decks to authenticated;

-- 2. Đuôi file nhận + hạn nộp của một nhóm
create or replace function deck_exts() returns text[]
language sql immutable set search_path = public, extensions, pg_temp as $$ select array['pptx', 'ppt', 'pdf', 'key', 'odp'] $$;

create or replace function deck_due_at(p_group uuid) returns timestamptz
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh'
  from class_groups g join sessions s on s.class_id = g.class_id and s.no = g.present_session
  where g.id = p_group and s.date is not null
$$;
revoke execute on function deck_due_at(uuid) from public, anon;
grant execute on function deck_due_at(uuid) to authenticated;

-- 3. Quyền ghi: giảng viên chủ lớp, hoặc thành viên nhóm TT đó khi Cổng của lớp đang mở (nội bộ)
create or replace function deck_can_write_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (
    select 1 from class_groups g join classes c on c.id = g.class_id
    where g.id = p_group and g.kind = 'TT'
      and (owns_class(c.id)
        or (coalesce((c.portal->>'open')::boolean, false)
            and exists (select 1 from enrollments e where e.class_id = c.id and e.student_id = my_student_id() and e.tt_group_id = g.id)))
  )
$$;
revoke execute on function deck_can_write_group(uuid) from public, anon;
grant execute on function deck_can_write_group(uuid) to authenticated;

create or replace function deck_file_can_write(p_key text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_key, '/'); v_group uuid;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'tt' then return false; end if;
  begin v_group := parts[3]::uuid; exception when invalid_text_representation then return false; end;
  return exists (select 1 from class_groups g where g.id = v_group and g.class_id::text = parts[2]) and deck_can_write_group(v_group);
end $$;
revoke execute on function deck_file_can_write(text) from public, anon;
grant execute on function deck_file_can_write(text) to authenticated;

-- Quyền đọc: giảng viên chủ lớp, hoặc sinh viên cùng lớp với file đang có trong bài nộp của lớp
create or replace function deck_file_can_read(p_key text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_key, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'tt' then return false; end if;
  return exists (
    select 1 from group_decks d
    where d.class_id::text = parts[2] and d.group_id::text = parts[3]
      and exists (select 1 from jsonb_array_elements(d.files) f where f->>'path' = p_key)
      and (owns_class(d.class_id)
        or exists (select 1 from enrollments e where e.class_id = d.class_id and e.student_id = my_student_id()))
  ) or deck_file_can_write(p_key);
end $$;
revoke execute on function deck_file_can_read(text) from public, anon;
grant execute on function deck_file_can_read(text) to authenticated;

-- 4. Bucket Supabase Storage (khi chưa có R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('presentations', 'presentations', false, 52428800)
on conflict (id) do nothing;
drop policy if exists presentations_files_insert on storage.objects;
create policy presentations_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'presentations' and deck_file_can_write(name));
drop policy if exists presentations_files_read on storage.objects;
create policy presentations_files_read on storage.objects for select to authenticated
  using (bucket_id = 'presentations' and deck_file_can_read(name));
drop policy if exists presentations_files_delete on storage.objects;
create policy presentations_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'presentations' and deck_file_can_write(name));

-- 5. Danh sách bài thuyết trình của lớp (giảng viên chủ lớp, sinh viên trong lớp): mọi nhóm TT, kể cả nhóm chưa nộp
create or replace function class_decks(p_class uuid)
returns table (group_id uuid, group_name text, topic text, present_session smallint, present_date date, due_at timestamptz,
               files jsonb, url text, first_at timestamptz, submitted_at timestamptz, submitted_by_name text,
               late boolean, mine boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with me as (
    select e.tt_group_id from enrollments e where e.class_id = p_class and e.student_id = my_student_id() limit 1
  ), ok as (
    select owns_class(p_class) or exists (select 1 from enrollments e where e.class_id = p_class and e.student_id = my_student_id()) v
  )
  select g.id, g.name, g.topic, g.present_session, s.date,
         case when s.date is not null then ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(d.files, '[]'::jsonb), d.url, d.first_at, d.submitted_at, st.full_name,
         d.first_at is not null and s.date is not null and d.first_at > ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh',
         g.id = (select tt_group_id from me)
  from class_groups g
  cross join ok
  left join sessions s on s.class_id = g.class_id and s.no = g.present_session
  left join group_decks d on d.group_id = g.id
  left join enrollments eb on eb.id = d.submitted_by
  left join students st on st.id = eb.student_id
  where ok.v and g.class_id = p_class and g.kind = 'TT'
  order by g.present_session nulls last, g.name
$$;
revoke execute on function class_decks(uuid) from public, anon;
grant execute on function class_decks(uuid) to authenticated;

-- 6. Nộp / sửa bài (file đã tải lên trước theo đường dẫn tt/<lớp>/<nhóm>/…). Không còn file và link → xoá bài nộp.
create or replace function save_group_deck(p_group uuid, p_files jsonb, p_url text)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_class uuid; v_me uuid; f jsonb; n int := 0;
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
begin
  select class_id into v_class from class_groups where id = p_group and kind = 'TT';
  if v_class is null then raise exception 'Không tìm thấy nhóm thuyết trình'; end if;
  if not deck_can_write_group(p_group) then
    if exists (select 1 from enrollments e where e.class_id = v_class and e.student_id = my_student_id()) then
      if not coalesce((select (portal->>'open')::boolean from classes where id = v_class), false) then
        raise exception 'Cổng sinh viên của lớp đang đóng nên chưa nộp được';
      end if;
      raise exception 'Bạn chỉ nộp được bài của nhóm mình';
    end if;
    raise exception 'Không có quyền với nhóm này';
  end if;
  if jsonb_typeof(v_files) <> 'array' then raise exception 'Danh sách file không hợp lệ'; end if;
  if jsonb_array_length(v_files) > 5 then raise exception 'Tối đa 5 file'; end if;
  for f in select * from jsonb_array_elements(v_files) loop
    n := n + 1;
    if coalesce(f->>'path', '') not like 'tt/' || v_class || '/' || p_group || '/%' or not deck_file_can_write(f->>'path') then
      raise exception 'File thứ % không đúng chỗ của nhóm', n;
    end if;
    if coalesce(f->>'store', 'supabase') not in ('r2', 'supabase') then raise exception 'File thứ % không hợp lệ', n; end if;
  end loop;
  if v_url is not null and (v_url !~* '^https?://[^\s]+$' or char_length(v_url) > 1000) then
    raise exception 'Link phải bắt đầu bằng http:// hoặc https://';
  end if;
  if jsonb_array_length(v_files) = 0 and v_url is null then
    delete from group_decks where group_id = p_group;
    return;
  end if;
  select e.id into v_me from enrollments e where e.class_id = v_class and e.student_id = my_student_id() limit 1;
  insert into group_decks (class_id, group_id, files, url, submitted_by)
  values (v_class, p_group, v_files, v_url, v_me)
  on conflict (group_id) do update
    set files = excluded.files, url = excluded.url, submitted_at = now(), submitted_by = excluded.submitted_by;
end $$;
revoke execute on function save_group_deck(uuid, jsonb, text) from public, anon;
grant execute on function save_group_deck(uuid, jsonb, text) to authenticated;

-- 7. Cho phép Cloudflare R2 (thêm nhánh tt/… vào r2_check, phần còn lại giữ nguyên như 0045)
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
  elsif n = 4 and parts[1] = 'tt' then
    -- ----- bài thuyết trình nhóm (0056): tt/<class_id>/<group_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if deck_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if deck_file_can_write(p_key) then return 0; end if;
    else
      if deck_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if v_ext is null or not v_ext = any (deck_exts()) then
          raise exception 'Bài thuyết trình chỉ nhận file %', array_to_string(deck_exts(), ', ');
        end if;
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

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 56 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
