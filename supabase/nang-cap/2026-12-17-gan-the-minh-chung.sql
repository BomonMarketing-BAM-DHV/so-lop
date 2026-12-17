-- 0028: Gắn thẻ người cùng làm vào minh chứng và xác nhận (17/12/2026).
--
-- Việc chung (hội thảo, coi thi, bài báo nhiều tác giả…): một người tải minh chứng lên rồi gắn thẻ người cùng làm.
--   • Người được gắn thẻ là giảng viên cùng bộ môn với người tải lên. Người ngoài (sinh viên, đồng tác giả trường khác)
--     ghi bằng tên, không có tài khoản, không cần xác nhận.
--   • Người được gắn thẻ nhận thông báo trong app (không gửi email) và thấy minh chứng trong mục "Chờ xác nhận":
--     chỉ thấy tên, loại, ngày, người tải lên. Bấm "Đúng là tôi" thì minh chứng (cả file) vào kho của họ;
--     bấm "Không phải tôi" thì người tải lên được báo.
--   • Mỗi thẻ có vai trò (chủ trì, tác giả chính, đồng tác giả, hướng dẫn, thành viên, khác) và tỷ lệ % (không bắt buộc)
--     để dùng khi kê khai. Người tải lên cũng ghi được vai trò, tỷ lệ của mình (cột mới trên evidence).
-- Quyền: người tải lên thêm / xoá / sửa vai trò thẻ; người được gắn thẻ đổi trạng thái, vai trò, tỷ lệ của chính mình.
-- Người đã xác nhận xem được minh chứng và danh sách người cùng làm, không sửa, không xoá minh chứng.
-- Không có cột CCCD, số tài khoản; không có dữ liệu sinh viên ngoài tên người ngoài do giảng viên tự ghi.
--
-- Chỉ thêm bảng / cột / hàm / chính sách; viết lại evidence_read, evidence_can_read() và ràng buộc loại thông báo
-- (giữ nguyên các loại cũ, thêm 'evidence'). app_schema_version() = 28. Cần chạy sau file 2026-12-17-kho-minh-chung.sql (0027). Chạy lại vẫn an toàn.

-- 1. Vai trò, tỷ lệ của người tải lên
alter table evidence add column if not exists owner_role text;
alter table evidence add column if not exists owner_share numeric(5, 2);
alter table evidence drop constraint if exists evidence_owner_role_check;
alter table evidence add constraint evidence_owner_role_check
  check (owner_role is null or owner_role in ('chu_tri', 'tac_gia_chinh', 'dong_tac_gia', 'huong_dan', 'thanh_vien', 'khac'));
alter table evidence drop constraint if exists evidence_owner_share_check;
alter table evidence add constraint evidence_owner_share_check check (owner_share is null or owner_share between 0 and 100);
grant update (owner_role, owner_share) on evidence to authenticated;

-- 2. Bảng thẻ
create table if not exists evidence_tags (
  id uuid primary key default gen_random_uuid(),
  evidence_id uuid not null references evidence(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  name text check (name is null or length(trim(name)) between 1 and 120),
  role text not null default 'thanh_vien'
    check (role in ('chu_tri', 'tac_gia_chinh', 'dong_tac_gia', 'huong_dan', 'thanh_vien', 'khac')),
  share numeric(5, 2) check (share is null or share between 0 and 100),
  status text check (status is null or status in ('cho', 'xac_nhan', 'tu_choi')),
  tagged_by uuid not null default auth.uid() references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((user_id is not null and name is null and status is not null)
      or (user_id is null and name is not null and status is null))
);
create unique index if not exists evidence_tags_user_uniq on evidence_tags (evidence_id, user_id) where user_id is not null;
create unique index if not exists evidence_tags_name_uniq on evidence_tags (evidence_id, lower(name)) where name is not null;
create index if not exists evidence_tags_evidence_id_fk_idx on evidence_tags (evidence_id);
create index if not exists evidence_tags_user_id_fk_idx on evidence_tags (user_id, status);
create index if not exists evidence_tags_tagged_by_fk_idx on evidence_tags (tagged_by);

-- Hai giảng viên cùng ít nhất một bộ môn.
create or replace function shares_dept_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (
    select 1 from department_members a join department_members b on b.department_id = a.department_id
    join profiles p on p.id = b.user_id
    where a.user_id = auth.uid() and b.user_id = p_user and p.role in ('admin', 'lecturer'))
$$;

-- Tôi là người tải lên minh chứng này?
create or replace function evidence_is_mine(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence e where e.id = p_evidence and e.owner_id = auth.uid())
$$;

-- Tôi đã xác nhận thẻ của minh chứng này?
create or replace function evidence_tagged_me(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence_tags t
    where t.evidence_id = p_evidence and t.user_id = auth.uid() and t.status = 'xac_nhan')
$$;

-- Tôi xem được minh chứng này (người tải lên, người đã xác nhận, trưởng / phó bộ môn với minh chứng công việc bộ môn)?
create or replace function evidence_can_see(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence e where e.id = p_evidence
    and (e.owner_id = auth.uid() or (e.task_id is not null and evidence_visible(e.owner_id, e.task_id))
         or evidence_tagged_me(e.id)))
$$;

-- 3. Quyền xem minh chứng: thêm người được gắn thẻ đã xác nhận
drop policy if exists evidence_read on evidence;
create policy evidence_read on evidence for select
  using (owner_id = (select auth.uid()) and (select is_teacher())
         or task_id is not null and evidence_visible(owner_id, task_id)
         or evidence_tagged_me(id));

create or replace function evidence_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (
    storage_evidence_owner(p_name) = auth.uid()
    or exists (select 1 from evidence e where e.storage_path = p_name
               and ((e.task_id is not null and evidence_visible(e.owner_id, e.task_id)) or evidence_tagged_me(e.id))))
$$;

-- 4. Quyền trên thẻ
alter table evidence_tags enable row level security;
drop policy if exists evidence_tags_read on evidence_tags;
drop policy if exists evidence_tags_insert on evidence_tags;
drop policy if exists evidence_tags_update on evidence_tags;
drop policy if exists evidence_tags_delete on evidence_tags;
-- Đọc: thẻ của chính mình, hoặc thẻ của minh chứng mình xem được (người tải lên, người đã xác nhận, trưởng bộ môn).
create policy evidence_tags_read on evidence_tags for select
  using (user_id = (select auth.uid()) and (select is_teacher()) or evidence_can_see(evidence_id));
create policy evidence_tags_insert on evidence_tags for insert
  with check (tagged_by = (select auth.uid()) and evidence_is_mine(evidence_id)
              and (user_id is null or (user_id <> (select auth.uid()) and shares_dept_with(user_id))));
create policy evidence_tags_update on evidence_tags for update
  using (user_id = (select auth.uid()) and (select is_teacher()) or evidence_is_mine(evidence_id))
  with check (user_id = (select auth.uid()) and (select is_teacher()) or evidence_is_mine(evidence_id));
create policy evidence_tags_delete on evidence_tags for delete
  using (evidence_is_mine(evidence_id));
grant select, insert, delete on evidence_tags to authenticated;
revoke update on evidence_tags from authenticated;
grant update (role, share, status, name) on evidence_tags to authenticated;

-- Luật ghi: thẻ mới luôn "chờ"; chỉ người được gắn thẻ đổi trạng thái; người tải lên không đổi trạng thái hộ.
create or replace function evidence_tags_guard() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.tagged_by := auth.uid();
    new.created_at := now();
    new.decided_at := null;
    new.status := case when new.user_id is null then null else 'cho' end;
    return new;
  end if;
  if new.evidence_id <> old.evidence_id or new.user_id is distinct from old.user_id or new.tagged_by <> old.tagged_by then
    raise exception 'Không đổi được người được gắn thẻ';
  end if;
  if new.status is distinct from old.status then
    if old.user_id is null or old.user_id <> auth.uid() then raise exception 'Chỉ người được gắn thẻ mới xác nhận được'; end if;
    new.decided_at := now();
  end if;
  if new.name is distinct from old.name and old.user_id is not null then raise exception 'Không đổi được tên người có tài khoản'; end if;
  return new;
end $$;
drop trigger if exists evidence_tags_guard on evidence_tags;
create trigger evidence_tags_guard before insert or update on evidence_tags
  for each row execute function evidence_tags_guard();

-- 5. Thông báo trong app (không gửi email)
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa', 'evidence'));

create or replace function evidence_tags_notify() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_title text; v_owner uuid; v_who text;
begin
  select e.title, e.owner_id into v_title, v_owner from evidence e where e.id = new.evidence_id;
  if tg_op = 'INSERT' and new.user_id is not null then
    select coalesce(nullif(trim(p.full_name), ''), p.email) into v_who from profiles p where p.id = new.tagged_by;
    perform notify_user(new.user_id, 'evidence', 'Được gắn thẻ minh chứng: ' || v_title,
      coalesce(v_who, 'Đồng nghiệp') || ' gắn thẻ thầy/cô. Mở Kho minh chứng để xác nhận.',
      '/viec/minh-chung', 'ev-tag:' || new.id);
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('xac_nhan', 'tu_choi') then
    select coalesce(nullif(trim(p.full_name), ''), p.email) into v_who from profiles p where p.id = new.user_id;
    perform notify_user(v_owner, 'evidence',
      case when new.status = 'xac_nhan' then 'Đã xác nhận: ' else 'Không phải tôi: ' end || v_title,
      coalesce(v_who, 'Đồng nghiệp') || case when new.status = 'xac_nhan' then ' đã xác nhận cùng làm.' else ' báo không phải mình. Kiểm tra lại thẻ.' end,
      '/viec/minh-chung', 'ev-tag:' || new.id || ':' || new.status || ':' || extract(epoch from now())::bigint);
  end if;
  return null;
end $$;
drop trigger if exists evidence_tags_notify on evidence_tags;
create trigger evidence_tags_notify after insert or update of status on evidence_tags
  for each row execute function evidence_tags_notify();

-- 6. Đồng nghiệp để gắn thẻ: giảng viên cùng bộ môn với tôi (tên, email; không có số điện thoại hay dữ liệu khác).
create or replace function my_colleagues()
returns table (user_id uuid, full_name text, email text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select distinct p.id, p.full_name, p.email
  from department_members a join department_members b on b.department_id = a.department_id
  join profiles p on p.id = b.user_id
  where is_teacher() and a.user_id = auth.uid() and b.user_id <> auth.uid() and p.role in ('admin', 'lecturer')
  order by p.full_name nulls last, p.email
$$;

-- Minh chứng chờ tôi xác nhận: chỉ thông tin tóm tắt, chưa mở được file.
create or replace function my_pending_evidence()
returns table (tag_id uuid, evidence_id uuid, title text, category text, happened_on date, role text,
               owner_name text, task_title text, created_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select t.id, e.id, e.title, e.category, e.happened_on, t.role,
         coalesce(nullif(trim(p.full_name), ''), p.email), d.title, t.created_at
  from evidence_tags t join evidence e on e.id = t.evidence_id join profiles p on p.id = e.owner_id
  left join dept_tasks d on d.id = e.task_id
  where is_teacher() and t.user_id = auth.uid() and t.status = 'cho'
  order by t.created_at desc
  limit 200
$$;

-- Tên người được gắn thẻ (để người tải lên và người cùng làm thấy danh sách): chỉ trả cho thẻ mình được đọc.
create or replace function evidence_tag_names(p_evidence uuid)
returns table (tag_id uuid, user_id uuid, name text, role text, share numeric, status text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select t.id, t.user_id, coalesce(t.name, nullif(trim(p.full_name), ''), p.email), t.role, t.share, t.status
  from evidence_tags t left join profiles p on p.id = t.user_id
  where t.evidence_id = p_evidence and is_teacher()
    and (evidence_can_see(p_evidence) or t.user_id = auth.uid())
  order by t.created_at
$$;

revoke execute on function shares_dept_with(uuid), evidence_is_mine(uuid), evidence_tagged_me(uuid), evidence_can_see(uuid), evidence_can_read(text),
  evidence_tags_guard(), evidence_tags_notify(), my_colleagues(), my_pending_evidence(), evidence_tag_names(uuid) from public, anon;
grant execute on function shares_dept_with(uuid), evidence_is_mine(uuid), evidence_tagged_me(uuid), evidence_can_see(uuid), evidence_can_read(text),
  my_colleagues(), my_pending_evidence(), evidence_tag_names(uuid) to authenticated;

-- 7. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 28 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
