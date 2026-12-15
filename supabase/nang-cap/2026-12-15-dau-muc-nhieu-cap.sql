-- 0026: Đầu mục nhiều cấp, tự đặt theo từng giảng viên (15/12/2026).
--
-- 1. tree_guard(): kiểm tra chung cho mọi bảng đầu mục dạng cây: không vòng lặp, tối đa 5 cấp,
--    mục cha phải cùng "chủ" (cùng người / cùng bộ môn / cùng lớp).
-- 2. my_item_types: bỏ giới hạn 2 cấp (nay tối đa 5 cấp, chuyển được cả nhánh), thêm cột hidden (ẩn khỏi bộ lọc / ô chọn).
--    my_item_type_path(): tên đầy đủ "Nghiên cứu › Bài báo › Hội thảo" cho báo cáo tháng.
-- 3. task_categories (nhóm việc bộ môn): thêm parent_id, hidden, đổi thứ tự một lần; tên chỉ cần khác trong cùng mục cha.
-- 4. class_sections: mục riêng của giảng viên trong từng lớp (ghi chú, tài liệu, kế hoạch…), cây nhiều cấp.
--    Chỉ giảng viên của lớp đọc / sửa.
-- 5. user_prefs.layout: tuỳ chọn bố cục riêng (đổi tên, thứ tự, ẩn các thẻ trong trang lớp).
-- 6. my_report(): tên loại đầy đủ theo cây. app_schema_version() = 26.
--
-- Chỉ thêm cột / bảng / hàm; ràng buộc tên cũ của task_categories được thay bằng chỉ mục lỏng hơn
-- (theo mục cha), nên dữ liệu cũ luôn hợp lệ. Không xoá dữ liệu. Cần chạy sau file 2026-12-15-danh-muc-menu.sql (0025). Chạy lại file này lần nữa vẫn an toàn.

-- 1. Kiểm tra cây dùng chung. Tham số trigger: tên cột "chủ" phải trùng giữa mục và mục cha.
create or replace function tree_guard() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare
  tbl text := tg_table_name;
  owner_col text := tg_argv[0];
  max_depth constant int := 5;
  v_owner uuid;
  p_owner uuid;
  up_depth int := 1;
  down_height int := 0;
  loops boolean := false;
begin
  new.name := trim(new.name);
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'Đầu mục không thể nằm trong chính nó'; end if;
    execute format('select ($1).%I', owner_col) into v_owner using new;
    execute format('select %I from %I where id = $1', owner_col, tbl) into p_owner using new.parent_id;
    if p_owner is null or p_owner is distinct from v_owner then
      raise exception 'Mục cha không thuộc cùng chỗ với mục này';
    end if;
    -- tổ tiên của mục cha (cả mục cha): số cấp phía trên, và có gặp lại chính mục này không (vòng lặp)
    execute format($q$
      with recursive up(id, parent_id, d) as (
        select id, parent_id, 1 from %1$I where id = $1
        union all
        select t.id, t.parent_id, up.d + 1 from %1$I t join up on t.id = up.parent_id where up.d < 50)
      select max(d) + 1, coalesce(bool_or(id = $2), false) from up$q$, tbl)
      into up_depth, loops using new.parent_id, new.id;
    if loops then raise exception 'Không chuyển được đầu mục vào bên trong mục con của chính nó'; end if;
  end if;
  if tg_op = 'UPDATE' then
    execute format($q$
      with recursive down(id, h) as (
        select id, 1 from %1$I where parent_id = $1
        union all
        select t.id, down.h + 1 from %1$I t join down on t.parent_id = down.id where down.h < 50)
      select coalesce(max(h), 0) from down$q$, tbl)
      into down_height using new.id;
  end if;
  if up_depth + down_height > max_depth then
    raise exception 'Tối đa % cấp đầu mục', max_depth;
  end if;
  return new;
end $$;
revoke execute on function tree_guard() from public, anon, authenticated;

-- 2. Danh mục việc của tôi: nhiều cấp, ẩn được
alter table my_item_types add column if not exists hidden boolean not null default false;
drop trigger if exists my_item_types_check on my_item_types;
create trigger my_item_types_check before insert or update of parent_id, name on my_item_types
  for each row execute function tree_guard('user_id');

-- Tên đầy đủ + khoá sắp xếp theo cây (để báo cáo xếp đúng thứ tự thầy/cô đặt)
create or replace function my_item_type_path(p_id uuid) returns table (path text, sort_key text)
language sql stable set search_path = public, extensions, pg_temp as $$
  with recursive up(id, parent_id, name, sort_order, d) as (
    select id, parent_id, name, sort_order, 1 from my_item_types where id = p_id
    union all
    select t.id, t.parent_id, t.name, t.sort_order, up.d + 1 from my_item_types t join up on t.id = up.parent_id where up.d < 10)
  select string_agg(name, ' › ' order by d desc),
         string_agg(lpad(sort_order::text, 6, '0') || lower(name), '/' order by d desc)
  from up having count(*) > 0
$$;
revoke execute on function my_item_type_path(uuid) from public, anon;
grant execute on function my_item_type_path(uuid) to authenticated;

-- 3. Nhóm việc bộ môn: nhiều cấp
alter table task_categories add column if not exists parent_id uuid references task_categories(id) on delete cascade;
alter table task_categories add column if not exists hidden boolean not null default false;
create index if not exists task_categories_parent_id_fk_idx on task_categories (parent_id);
alter table task_categories drop constraint if exists task_categories_department_id_name_key;
create unique index if not exists task_categories_name_uq
  on task_categories (department_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
drop trigger if exists task_categories_tree on task_categories;
create trigger task_categories_tree before insert or update of parent_id, name on task_categories
  for each row execute function tree_guard('department_id');

create or replace function task_categories_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update task_categories t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function task_categories_reorder(uuid[]) from public, anon;
grant execute on function task_categories_reorder(uuid[]) to authenticated;

-- 4. Mục riêng trong lớp
create table if not exists class_sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  parent_id uuid references class_sections(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  body text not null default '' check (length(body) <= 20000),
  color text not null default 'violet'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  sort_order int not null default 0,
  hidden boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_sections_class on class_sections (class_id, parent_id, sort_order);
create index if not exists class_sections_parent_id_fk_idx on class_sections (parent_id);
create index if not exists class_sections_created_by_fk_idx on class_sections (created_by);
alter table class_sections enable row level security;
drop policy if exists class_sections_teacher on class_sections;
create policy class_sections_teacher on class_sections for all
  using (owns_class(class_id)) with check (owns_class(class_id));
grant select, insert, update, delete on class_sections to authenticated;
drop trigger if exists class_sections_tree on class_sections;
create trigger class_sections_tree before insert or update of parent_id, name on class_sections
  for each row execute function tree_guard('class_id');

create or replace function class_sections_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update class_sections t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function class_sections_reorder(uuid[]) from public, anon;
grant execute on function class_sections_reorder(uuid[]) to authenticated;

-- 5. Bố cục riêng
alter table user_prefs add column if not exists layout jsonb not null default '{}'::jsonb;
alter table user_prefs drop constraint if exists user_prefs_layout_check;
alter table user_prefs add constraint user_prefs_layout_check
  check (jsonb_typeof(layout) = 'object' and length(layout::text) <= 8000);

-- 6. Báo cáo tháng: tên loại đầy đủ theo cây
create or replace function my_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  lo timestamptz := (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh');
  hi timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if me is null or not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Chọn khoảng thời gian tối đa 3 tháng';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', s.date, 'no', s.no, 'class_id', c.id, 'section_code', c.section_code, 'school', c.school,
               'course_name', co.name, 'period_from', coalesce(s.period_from, cs.period_from),
               'period_to', coalesce(s.period_to, cs.period_to), 'topic', s.topic, 'note', s.note)
             order by s.date, c.section_code, s.no)
      from sessions s
      join classes c on c.id = s.class_id
      join semesters se on se.id = c.semester_id
      join courses co on co.id = c.course_id
      left join class_schedules cs on cs.id = s.schedule_id
      where se.teacher_id = me and s.date between p_from and least(p_to, v_today)
        and coalesce(s.note, '') !~* '^\s*nghỉ'), '[]'::jsonb),
    'dept_tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at, 'completed_at', t.completed_at,
               'department', d.name, 'category', tc.name)
             order by t.completed_at nulls last, t.due_at nulls last, t.title)
      from dept_tasks t
      join dept_task_assignees a on a.task_id = t.id and a.user_id = me and a.in_report
      join departments d on d.id = t.department_id
      left join task_categories tc on tc.id = t.category_id
      where (t.status = 'done' and t.completed_at >= lo and t.completed_at < hi)
         or (t.status <> 'done' and t.created_at < hi)), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'title', i.title, 'notes', i.notes, 'status', i.status, 'starts_at', i.starts_at,
               'done_at', i.done_at,
               'type', tp.path)
             order by tp.sort_key nulls last, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join lateral my_item_type_path(i.type_id) tp on true
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 7. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 26 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
