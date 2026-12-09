-- =====================================================================
-- NÂNG CẤP 09/12/2026 · Bộ môn + Lịch Outlook + Thông báo
-- Gộp 2 migration: 0010_department.sql và 0011_calendar_notifications.sql.
-- Chạy MỘT LẦN trong Supabase → SQL Editor (dán toàn bộ file → Run).
-- Chạy trong 1 giao dịch: lỗi ở đâu thì không có gì thay đổi.
-- =====================================================================
begin;

-- =====================================================================
-- Sổ lớp mini-LMS · 0010_department.sql
-- Không gian BỘ MÔN dùng chung giữa các giảng viên (thầy yêu cầu 09/12/2026):
--   departments / department_members   Bộ môn và thành viên (trưởng bộ môn = 'head').
--       Quản trị (admin) tạo bộ môn và là trưởng bộ môn đầu tiên; trưởng bộ môn
--       thêm / bớt thành viên trong số giảng viên đã có tài khoản.
--   task_categories                     Danh mục công việc có màu (trưởng bộ môn / quản trị quản lý;
--       5 danh mục mặc định khi tạo bộ môn).
--   dept_tasks (+ người phụ trách, bình luận, tài liệu đính kèm)   Công việc bộ môn:
--       Chưa làm → Đang thực hiện → Chờ duyệt → Hoàn thành; ưu tiên (Bình thường / Cao /
--       Khẩn cấp), hạn chót ngày + giờ, checklist. Hạn chót của việc mình phụ trách hiện
--       trên Thời khoá biểu.
--   dept_events                         Lịch làm việc: họp, sự kiện, hạn nộp.
--   dept_folders / dept_documents       Kho tài liệu: file (Storage bucket "department",
--       đường dẫn <department_id>/<uuid>_<tên file>) hoặc đường link (Drive, web…).
--       Tài liệu có task_id là file / link đính kèm của một công việc.
-- Ranh giới dữ liệu: chỉ THÀNH VIÊN bộ môn đọc/ghi (is_dept_member). Giảng viên bị khoá
-- (is_teacher() = false) mất quyền. Dữ liệu sinh viên KHÔNG nằm ở đây.
-- Chạy sau 0009. Bọc trong giao dịch.
-- =====================================================================

-- ===== 1. BỘ MÔN & THÀNH VIÊN =====
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  school text,
  description text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table department_members (
  department_id uuid not null references departments on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('head', 'member')),
  title text,                                         -- chức danh: Phó trưởng BM, Thư ký…
  joined_at timestamptz not null default now(),
  primary key (department_id, user_id)
);
create index department_members_user on department_members (user_id);

create or replace function is_dept_member(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = auth.uid())
$$;

create or replace function is_dept_head(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m
                                  where m.department_id = p_dept and m.user_id = auth.uid() and m.role = 'head')
$$;

-- Người quản lý thành viên: trưởng bộ môn hoặc quản trị hệ thống
create or replace function can_manage_dept(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_dept_head(p_dept) or is_admin()
$$;

alter table departments enable row level security;
alter table department_members enable row level security;
create policy departments_read on departments for select using (is_dept_member(id) or is_admin());
create policy departments_head_update on departments for update using (can_manage_dept(id)) with check (can_manage_dept(id));
create policy department_members_read on department_members for select using (is_dept_member(department_id) or is_admin());

create or replace function create_department(p_name text, p_school text default null, p_description text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên tạo được bộ môn'; end if;
  insert into departments (name, school, description, created_by)
  values (trim(p_name), nullif(trim(p_school), ''), nullif(trim(p_description), ''), auth.uid()) returning id into v_id;
  insert into department_members (department_id, user_id, role, title) values (v_id, auth.uid(), 'head', 'Trưởng bộ môn');
  insert into task_categories (department_id, name, color, sort_order) values
    (v_id, 'Giảng dạy & Khảo thí', 'cyan', 1), (v_id, 'Hành chính Bộ môn', 'amber', 2),
    (v_id, 'Nghiên cứu Khoa học', 'violet', 3), (v_id, 'Hướng dẫn Sinh viên', 'emerald', 4),
    (v_id, 'Sự kiện & Đối ngoại', 'fuchsia', 5);
  return v_id;
end $$;

create or replace function my_departments()
returns table (id uuid, name text, school text, description text, my_role text, my_title text, members int)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, d.school, d.description, m.role, m.title,
         (select count(*)::int from department_members x where x.department_id = d.id)
  from departments d
  left join department_members m on m.department_id = d.id and m.user_id = auth.uid()
  where is_teacher() and (m.user_id is not null or is_admin())
  order by m.user_id is null, d.created_at
$$;

create or replace function dept_members(p_dept uuid)
returns table (user_id uuid, full_name text, email text, role text, title text, joined_at timestamptz, active boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_dept_member(p_dept) or is_admin()) then raise exception 'Không phải thành viên bộ môn này'; end if;
  return query
  select m.user_id, p.full_name, p.email, m.role, m.title, m.joined_at, p.role in ('admin', 'lecturer')
  from department_members m join profiles p on p.id = m.user_id
  where m.department_id = p_dept
  order by m.role = 'head' desc, p.full_name nulls last, p.email;
end $$;

-- Giảng viên có thể thêm vào bộ môn (chưa là thành viên)
create or replace function dept_candidates(p_dept uuid)
returns table (user_id uuid, full_name text, email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  return query
  select p.id, p.full_name, p.email from profiles p
  where p.role in ('admin', 'lecturer')
    and not exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = p.id)
  order by p.full_name nulls last, p.email;
end $$;

create or replace function dept_set_member(p_dept uuid, p_user uuid, p_role text default 'member', p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  if not exists (select 1 from profiles where id = p_user and role in ('admin', 'lecturer')) then
    raise exception 'Chỉ thêm được giảng viên đã có tài khoản';
  end if;
  if p_role = 'member' and exists (select 1 from department_members where department_id = p_dept and user_id = p_user and role = 'head')
     and (select count(*) from department_members where department_id = p_dept and role = 'head') = 1 then
    raise exception 'Bộ môn cần ít nhất một trưởng bộ môn';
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
  if exists (select 1 from department_members where department_id = p_dept and user_id = p_user and role = 'head')
     and (select count(*) from department_members where department_id = p_dept and role = 'head') = 1 then
    raise exception 'Bộ môn cần ít nhất một trưởng bộ môn. Hãy chọn trưởng bộ môn khác trước.';
  end if;
  delete from department_members where department_id = p_dept and user_id = p_user;
  delete from dept_task_assignees a using dept_tasks t
  where a.task_id = t.id and t.department_id = p_dept and a.user_id = p_user;
end $$;

-- ===== 2. CÔNG VIỆC BỘ MÔN =====
create table task_categories (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  name text not null check (length(trim(name)) > 0),
  color text not null default 'cyan'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (department_id, name)
);

alter table task_categories enable row level security;
create policy task_categories_read on task_categories for select using (is_dept_member(department_id));
create policy task_categories_manage on task_categories for all
  using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));

create table dept_tasks (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text,
  status text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  category_id uuid references task_categories on delete set null,
  due_at timestamptz,                                  -- hạn chót (ngày + giờ)
  checklist jsonb not null default '[]',              -- [{id, text, done}]
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (jsonb_typeof(checklist) = 'array')
);
create index dept_tasks_dept_status on dept_tasks (department_id, status);
create index dept_tasks_dept_due on dept_tasks (department_id, due_at);

create table dept_task_assignees (
  task_id uuid not null references dept_tasks on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (task_id, user_id)
);
create index dept_task_assignees_user on dept_task_assignees (user_id);

create table dept_task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references dept_tasks on delete cascade,
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index dept_task_comments_task on dept_task_comments (task_id, created_at);

create or replace function dept_of_task(p_task uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from dept_tasks where id = p_task
$$;

create or replace function dept_tasks_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
  if new.category_id is not null and not exists (select 1 from task_categories c where c.id = new.category_id and c.department_id = new.department_id) then
    raise exception 'Danh mục không thuộc bộ môn này';
  end if;
  return new;
end $$;
create trigger dept_tasks_touch before insert or update on dept_tasks for each row execute function dept_tasks_touch();

alter table dept_tasks enable row level security;
alter table dept_task_assignees enable row level security;
alter table dept_task_comments enable row level security;

create policy dept_tasks_read on dept_tasks for select using (is_dept_member(department_id));
create policy dept_tasks_insert on dept_tasks for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_tasks_update on dept_tasks for update using (is_dept_member(department_id)) with check (is_dept_member(department_id));
create policy dept_tasks_delete on dept_tasks for delete using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- Người phụ trách phải là thành viên của cùng bộ môn
create policy dept_task_assignees_read on dept_task_assignees for select using (is_dept_member(dept_of_task(task_id)));
create policy dept_task_assignees_write on dept_task_assignees for insert
  with check (is_dept_member(dept_of_task(task_id))
              and exists (select 1 from department_members m where m.department_id = dept_of_task(task_id) and m.user_id = dept_task_assignees.user_id));
create policy dept_task_assignees_delete on dept_task_assignees for delete using (is_dept_member(dept_of_task(task_id)));

create policy dept_task_comments_read on dept_task_comments for select using (is_dept_member(dept_of_task(task_id)));
create policy dept_task_comments_insert on dept_task_comments for insert
  with check (is_dept_member(dept_of_task(task_id)) and user_id = auth.uid());
create policy dept_task_comments_delete on dept_task_comments for delete
  using (is_dept_member(dept_of_task(task_id)) and (user_id = auth.uid() or is_dept_head(dept_of_task(task_id))));

-- Hạn chót công việc bộ môn mà tôi phụ trách (để hiện trên Thời khoá biểu)
create or replace function my_task_deadlines(p_from date, p_to date)
returns table (task_id uuid, department_id uuid, department text, title text, due_at timestamptz, status text, priority text)
language sql stable security definer set search_path = public as $$
  select t.id, t.department_id, d.name, t.title, t.due_at, t.status, t.priority
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = auth.uid()
  join departments d on d.id = t.department_id
  where is_dept_member(t.department_id) and t.due_at is not null
    and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by t.due_at
$$;

-- ===== 3. LỊCH LÀM VIỆC =====
create table dept_events (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'meeting' check (kind in ('meeting', 'event', 'deadline', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text,                                       -- phòng / link họp trực tuyến
  description text,
  participants uuid[],                                 -- null = cả bộ môn
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index dept_events_dept_start on dept_events (department_id, starts_at);

create or replace function dept_events_keep() returns trigger
language plpgsql as $$
begin
  new.department_id := old.department_id; new.created_by := old.created_by;
  return new;
end $$;
create trigger dept_events_keep before update on dept_events for each row execute function dept_events_keep();

alter table dept_events enable row level security;
create policy dept_events_read on dept_events for select using (is_dept_member(department_id));
create policy dept_events_insert on dept_events for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_events_update on dept_events for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_events_delete on dept_events for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- ===== 4. KHO TÀI LIỆU =====
create table dept_folders (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  parent_id uuid references dept_folders on delete restrict,
  name text not null check (length(trim(name)) > 0),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index dept_folders_dept on dept_folders (department_id, parent_id);

create table dept_documents (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  folder_id uuid references dept_folders on delete restrict,   -- thư mục còn tài liệu thì không xoá được
  task_id uuid references dept_tasks on delete cascade,        -- đính kèm của một công việc (app xoá file trước)
  kind text not null check (kind in ('file', 'link')),
  title text not null check (length(trim(title)) > 0),
  description text,
  url text,
  storage_path text unique,
  size_bytes bigint,
  mime text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'file' and storage_path is not null and url is null)
      or (kind = 'link' and storage_path is null and url ~* '^https?://'))
);
create index dept_documents_dept_folder on dept_documents (department_id, folder_id);
create index dept_documents_task on dept_documents (task_id) where task_id is not null;

create or replace function dept_folder_check() returns trigger
language plpgsql as $$
declare v_dept uuid;
begin
  if tg_table_name = 'dept_folders' then
    if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
    if new.parent_id is not null then
      select department_id into v_dept from dept_folders where id = new.parent_id;
      if v_dept is distinct from new.department_id or new.parent_id = new.id then raise exception 'Thư mục cha không hợp lệ'; end if;
    end if;
  else
    if tg_op = 'UPDATE' then
      new.department_id := old.department_id; new.created_by := old.created_by;
      new.kind := old.kind; new.storage_path := old.storage_path; new.updated_at := now();
    end if;
    if new.task_id is not null and not exists (select 1 from dept_tasks t where t.id = new.task_id and t.department_id = new.department_id) then
      raise exception 'Công việc không thuộc bộ môn này';
    end if;
    if new.folder_id is not null then
      select department_id into v_dept from dept_folders where id = new.folder_id;
      if v_dept is distinct from new.department_id then raise exception 'Thư mục không thuộc bộ môn này'; end if;
    end if;
    if new.kind = 'file' and split_part(new.storage_path, '/', 1) <> new.department_id::text then
      raise exception 'Đường dẫn file không thuộc bộ môn này';
    end if;
  end if;
  return new;
end $$;
create trigger dept_folders_check before insert or update on dept_folders for each row execute function dept_folder_check();
create trigger dept_documents_check before insert or update on dept_documents for each row execute function dept_folder_check();

alter table dept_folders enable row level security;
alter table dept_documents enable row level security;
create policy dept_folders_read on dept_folders for select using (is_dept_member(department_id));
create policy dept_folders_insert on dept_folders for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_folders_update on dept_folders for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_folders_delete on dept_folders for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

create policy dept_documents_read on dept_documents for select using (is_dept_member(department_id));
create policy dept_documents_insert on dept_documents for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_documents_update on dept_documents for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_documents_delete on dept_documents for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- Storage: bucket riêng tư "department", 50 MB/file (trần gói Free).
insert into storage.buckets (id, name, public, file_size_limit)
values ('department', 'department', false, 52428800)
on conflict (id) do nothing;

create or replace function storage_dept_of(p_name text) returns uuid
language plpgsql immutable as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if array_length(parts, 1) <> 2 then return null; end if;
  return parts[1]::uuid;
exception when invalid_text_representation then return null;
end $$;

-- Xoá file: người đã tải lên (theo dòng tài liệu) hoặc trưởng bộ môn; file mồ côi
-- (đã xoá dòng tài liệu, hoặc tải lên lỗi giữa chừng) thì thành viên nào cũng dọn được.
create or replace function storage_dept_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_dept_member(storage_dept_of(p_name)) and (
    is_dept_head(storage_dept_of(p_name))
    or not exists (select 1 from dept_documents d where d.storage_path = p_name and d.created_by is distinct from auth.uid()))
$$;

create policy department_files_read on storage.objects for select to authenticated
  using (bucket_id = 'department' and is_dept_member(storage_dept_of(name)));
create policy department_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'department' and is_dept_member(storage_dept_of(name)));
create policy department_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'department' and storage_dept_can_delete(name));

-- Dung lượng kho tài liệu bộ môn (MB) cho trang Quản trị
create or replace function admin_department_storage()
returns table (department_id uuid, name text, files int, storage_mb numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  return query
  select d.id, d.name, count(x.id)::int, round(coalesce(sum(x.size_bytes), 0)::numeric / 1048576, 1)
  from departments d left join dept_documents x on x.department_id = d.id and x.kind = 'file'
  group by d.id, d.name order by d.created_at;
end $$;

-- ===== 5. QUYỀN =====
grant select, update on departments to authenticated;
grant select on department_members to authenticated;
grant select, insert, update, delete on task_categories, dept_tasks, dept_task_assignees, dept_task_comments,
  dept_events, dept_folders, dept_documents to authenticated;

revoke execute on function create_department(text, text, text), my_departments(), dept_members(uuid), dept_candidates(uuid),
  dept_set_member(uuid, uuid, text, text), dept_remove_member(uuid, uuid), admin_department_storage(),
  my_task_deadlines(date, date) from public, anon;
grant execute on function create_department(text, text, text), my_departments(), dept_members(uuid), dept_candidates(uuid),
  dept_set_member(uuid, uuid, text, text), dept_remove_member(uuid, uuid), admin_department_storage(),
  my_task_deadlines(date, date) to authenticated;
grant execute on function is_dept_member(uuid), is_dept_head(uuid), can_manage_dept(uuid), dept_of_task(uuid),
  storage_dept_of(text), storage_dept_can_delete(text) to authenticated;


-- =====================================================================
-- Sổ lớp mini-LMS · 0011_calendar_notifications.sql
-- Bước 6 (thầy yêu cầu 09/12/2026):
--   calendar_feeds / calendar_events   Lịch Outlook (hoặc Google…) qua đường link .ics đã "Xuất bản".
--       Máy chủ app (/api/calendar/sync-ics) tải link, đọc bằng node-ical, mở rộng lịch lặp
--       rồi gọi sync_calendar_feed() BẰNG PHIÊN ĐĂNG NHẬP của giảng viên → chỉ ghi được
--       vào lịch của chính mình. Không cần khoá bí mật.
--   notifications                       Trung tâm thông báo (chuông). Tạo bởi:
--       · trigger: được giao việc, bình luận mới, việc chuyển "Chờ duyệt"/"Hoàn thành",
--         lịch họp bộ môn mới;
--       · refresh_my_reminders(): giảng viên mở app thì tự tạo nhắc "trong 24 giờ tới"
--         (hạn công việc, họp bộ môn, họp Outlook, buổi dạy, hạn bài tập).
--       Không gửi email. Thông báo đẩy khi tắt app (Web Push) cần khoá bí mật → chờ thầy duyệt.
-- Chỉ chủ sở hữu đọc được lịch / thông báo của mình. Giảng viên bị khoá mất quyền.
-- Chạy sau 0010. Bọc trong giao dịch.
-- =====================================================================

-- ===== 1. LỊCH NGOÀI (.ics) =====
create table calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null default 'Lịch Outlook' check (length(trim(name)) > 0),
  url text not null check (url ~* '^(https|webcal)://[^[:space:]]+$' and length(url) <= 2000),
  color text not null default 'sky' check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  last_synced_at timestamptz,
  last_error text,
  event_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);

create or replace function calendar_feeds_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from calendar_feeds f where f.user_id = new.user_id) >= 5 then
      raise exception 'Tối đa 5 lịch kết nối cho mỗi giảng viên';
    end if;
  else
    new.user_id := old.user_id;
    if new.url is distinct from old.url then
      new.last_synced_at := null; new.last_error := null;
    end if;
  end if;
  return new;
end $$;
create trigger calendar_feeds_guard before insert or update on calendar_feeds
  for each row execute function calendar_feeds_guard();

alter table calendar_feeds enable row level security;
create policy calendar_feeds_own on calendar_feeds for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());

create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  feed_id uuid not null references calendar_feeds on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  uid text not null,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  location text,
  description text,
  unique (feed_id, uid, starts_at),
  check (ends_at >= starts_at)
);
create index calendar_events_user_start on calendar_events (user_id, starts_at);

alter table calendar_events enable row level security;
create policy calendar_events_own on calendar_events for select using (user_id = auth.uid() and is_teacher());

-- Thay toàn bộ sự kiện của 1 lịch (gọi từ /api/calendar/sync-ics bằng phiên của giảng viên).
-- p_events: [{uid, title, starts_at, ends_at, all_day, location, description}]
-- p_error khác null: chỉ ghi lỗi, giữ nguyên sự kiện cũ.
create or replace function sync_calendar_feed(p_feed uuid, p_events jsonb default '[]', p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_user uuid; n int;
begin
  select user_id into v_user from calendar_feeds where id = p_feed;
  if v_user is null or v_user <> auth.uid() or not is_teacher() then
    raise exception 'Không tìm thấy lịch này';
  end if;
  if p_error is not null then
    update calendar_feeds set last_error = left(p_error, 500) where id = p_feed;
    return null;
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 3000 then
    raise exception 'Lịch quá lớn (tối đa 3000 sự kiện trong khoảng đồng bộ)';
  end if;
  delete from calendar_events where feed_id = p_feed;
  insert into calendar_events (feed_id, user_id, uid, title, starts_at, ends_at, all_day, location, description)
  select distinct on (left(e.uid, 500), e.starts_at) p_feed, v_user, left(e.uid, 500),
         left(coalesce(nullif(trim(e.title), ''), '(Không tiêu đề)'), 300), e.starts_at,
         greatest(coalesce(e.ends_at, e.starts_at), e.starts_at), coalesce(e.all_day, false),
         left(nullif(trim(e.location), ''), 300), left(nullif(trim(e.description), ''), 2000)
  from jsonb_to_recordset(p_events) as e(uid text, title text, starts_at timestamptz, ends_at timestamptz,
                                         all_day boolean, location text, description text)
  where e.uid is not null and e.starts_at is not null;
  get diagnostics n = row_count;
  update calendar_feeds set last_synced_at = now(), last_error = null, event_count = n where id = p_feed;
  return n;
end $$;

-- ===== 2. THÔNG BÁO =====
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  -- task: giao việc / bình luận / đổi trạng thái · task_due: hạn công việc
  -- event: họp bộ môn · outlook: họp Outlook · teaching: buổi dạy · deadline: hạn bài tập
  kind text not null check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline')),
  title text not null,
  body text,
  link text,
  ref_id text,                                   -- khoá chống trùng (null = không chống trùng)
  actor_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create unique index notifications_dedupe on notifications (user_id, kind, ref_id) where ref_id is not null;
create index notifications_user_time on notifications (user_id, created_at desc);

alter table notifications enable row level security;
create policy notifications_read on notifications for select using (user_id = auth.uid());
create policy notifications_mark on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on notifications for delete using (user_id = auth.uid());

-- Ghi 1 thông báo (nội bộ; không cấp quyền gọi trực tiếp).
create or replace function notify_user(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_ref text)
returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link, ref_id, actor_id)
  select p_user, p_kind, left(p_title, 300), left(p_body, 500), p_link, p_ref, auth.uid()
  where p_user is not null and p_user is distinct from auth.uid()
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing
$$;

create or replace function vn_when(p_ts timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(p_ts at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')
$$;

-- Được giao việc
create or replace function notify_task_assigned() returns trigger
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select dt.id, dt.title, dt.due_at, d.name dept into t
  from dept_tasks dt join departments d on d.id = dt.department_id where dt.id = new.task_id;
  perform notify_user(new.user_id, 'task', 'Được giao việc: ' || t.title,
    t.dept || coalesce(' · hạn ' || vn_when(t.due_at), ''), '/bo-mon?task=' || t.id, 'assign:' || t.id);
  return null;
end $$;
create trigger notify_task_assigned after insert on dept_task_assignees
  for each row execute function notify_task_assigned();

-- Bình luận mới → người phụ trách + người tạo (trừ người viết)
create or replace function notify_task_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare t record; u uuid; who text;
begin
  select dt.id, dt.title, dt.created_by into t from dept_tasks dt where dt.id = new.task_id;
  select coalesce(nullif(trim(full_name), ''), 'Đồng nghiệp') into who from profiles where id = new.user_id;
  for u in select user_id from dept_task_assignees where task_id = t.id
           union select t.created_by loop
    perform notify_user(u, 'task', who || ' bình luận: ' || t.title, left(new.body, 200),
      '/bo-mon?task=' || t.id, 'comment:' || new.id);
  end loop;
  return null;
end $$;
create trigger notify_task_comment after insert on dept_task_comments
  for each row execute function notify_task_comment();

-- Chuyển "Chờ duyệt" → báo người tạo; "Hoàn thành" → báo người tạo + người phụ trách
create or replace function notify_task_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.status = 'review' then
    perform notify_user(new.created_by, 'task', 'Chờ duyệt: ' || new.title, 'Công việc đã chuyển sang Chờ duyệt',
      '/bo-mon?task=' || new.id, null);
  elsif new.status = 'done' then
    for u in select user_id from dept_task_assignees where task_id = new.id union select new.created_by loop
      perform notify_user(u, 'task', 'Hoàn thành: ' || new.title, 'Công việc đã được đánh dấu Hoàn thành',
        '/bo-mon?task=' || new.id, null);
    end loop;
  end if;
  return null;
end $$;
create trigger notify_task_status after update of status on dept_tasks
  for each row when (old.status is distinct from new.status) execute function notify_task_status();

-- Lịch họp / sự kiện bộ môn mới → thành phần tham dự (null = cả bộ môn)
create or replace function notify_dept_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid; dept text;
begin
  select name into dept from departments where id = new.department_id;
  for u in select m.user_id from department_members m
           where m.department_id = new.department_id
             and (new.participants is null or m.user_id = any (new.participants)) loop
    perform notify_user(u, 'event', 'Lịch mới: ' || new.title,
      dept || ' · ' || case when new.all_day then 'cả ngày ' || to_char(new.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                            else vn_when(new.starts_at) end || coalesce(' · ' || new.location, ''),
      '/bo-mon?tab=lich', 'event:' || new.id);
  end loop;
  return null;
end $$;
create trigger notify_dept_event after insert on dept_events
  for each row execute function notify_dept_event();

-- Nhắc việc trong 24 giờ tới cho người đang đăng nhập (app gọi khi mở và mỗi vài phút).
-- Trả số thông báo chưa đọc.
create or replace function refresh_my_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;

  -- Hạn công việc tôi phụ trách
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'task_due', 'Sắp đến hạn: ' || t.title, d.name || ' · hạn ' || vn_when(t.due_at),
         '/bo-mon?task=' || t.id, 'due:' || t.id || ':' || extract(epoch from t.due_at)::bigint
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = me
  join departments d on d.id = t.department_id
  where t.status <> 'done' and t.due_at > now() and t.due_at <= lim and is_dept_member(t.department_id)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Họp / sự kiện bộ môn
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'event', 'Sắp diễn ra: ' || e.title,
         d.name || ' · ' || case when e.all_day then 'cả ngày ' || to_char(e.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                                 else vn_when(e.starts_at) end || coalesce(' · ' || e.location, ''),
         '/bo-mon?tab=lich', 'remind:' || e.id || ':' || extract(epoch from e.starts_at)::bigint
  from dept_events e join departments d on d.id = e.department_id
  where e.starts_at > now() and e.starts_at <= lim and is_dept_member(e.department_id)
    and (e.participants is null or me = any (e.participants))
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Lịch Outlook
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'outlook', 'Lịch Outlook: ' || c.title,
         case when c.all_day then 'Cả ngày ' || to_char(c.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(c.starts_at) end || coalesce(' · ' || c.location, ''),
         '/lich', 'cal:' || c.feed_id || ':' || md5(c.uid) || ':' || extract(epoch from c.starts_at)::bigint
  from calendar_events c
  where c.user_id = me and c.starts_at > now() and c.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Buổi dạy (giờ bắt đầu theo lịch học cố định; không có giờ thì tính 07:00)
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'teaching', 'Sắp dạy: ' || c.section_code || ' · Buổi ' || s.no,
         co.name || ' · ' || vn_when(x.at) || coalesce(' · phòng ' || coalesce(s.room, cs.room), ''),
         '/lop/' || c.id, 'teach:' || s.id || ':' || s.date
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  cross join lateral (select ((s.date + coalesce(cs.start_time, time '07:00')) at time zone 'Asia/Ho_Chi_Minh') at) x
  where se.teacher_id = me and s.date between current_date - 1 and current_date + 2
    and x.at > now() and x.at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Hạn bài tập của lớp tôi dạy
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline', 'Hạn nộp bài: ' || a.title, c.section_code || ' · hạn ' || vn_when(a.due_at),
         '/lop/' || c.id, 'adue:' || a.id || ':' || extract(epoch from a.due_at)::bigint
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  where se.teacher_id = me and a.published and a.due_at > now() and a.due_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Dọn thông báo cũ hơn 60 ngày
  delete from notifications where user_id = me and created_at < now() - interval '60 days';

  select count(*)::int into n from notifications where user_id = me and read_at is null;
  return n;
end $$;

-- ===== 3. QUYỀN =====
grant select, insert, update, delete on calendar_feeds to authenticated;
grant select on calendar_events to authenticated;
grant select, delete on notifications to authenticated;
grant update (read_at) on notifications to authenticated;

revoke execute on function sync_calendar_feed(uuid, jsonb, text), refresh_my_reminders(),
  notify_user(uuid, text, text, text, text, text) from public, anon;
grant execute on function sync_calendar_feed(uuid, jsonb, text), refresh_my_reminders() to authenticated;
grant execute on function vn_when(timestamptz) to authenticated;


commit;
