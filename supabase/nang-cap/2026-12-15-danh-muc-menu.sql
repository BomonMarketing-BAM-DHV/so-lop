-- 0025: Danh mục việc tự đặt + menu riêng của từng giảng viên (15/12/2026).
--
-- 1. my_item_types.parent_id: mục con trong danh mục việc (2 cấp: danh mục → mục con), vd Nghiên cứu → Bài báo.
--    Tên chỉ cần khác nhau trong cùng một danh mục (hai danh mục khác nhau có thể cùng có mục "Khác").
--    Xoá danh mục thì xoá luôn các mục con của nó; việc đã gắn vẫn giữ, chỉ thành chưa phân loại (như trước).
-- 2. my_item_types_reorder(ids): đổi thứ tự danh mục / mục con trong một lần gọi (chỉ sửa được của mình).
-- 3. user_prefs: tuỳ chọn riêng của từng người (hiện có: thứ tự và các mục ẩn trên menu). Chỉ chính người đó đọc / sửa.
-- 4. my_report(): tên loại kèm danh mục cha.
-- 5. app_schema_version() = 25.
--
-- Chỉ thêm cột / bảng / hàm, không xoá dữ liệu. Ràng buộc tên cũ (user_id, name) được thay bằng chỉ mục
-- duy nhất theo (user_id, danh mục cha, name), lỏng hơn nên dữ liệu cũ luôn hợp lệ.
-- Cần chạy sau file 2026-12-15-rls-nhanh-hon.sql (0024). Chạy lại file này lần nữa vẫn an toàn.

-- 1. Mục con
alter table my_item_types add column if not exists parent_id uuid references my_item_types(id) on delete cascade;
create index if not exists my_item_types_parent_id_fk_idx on my_item_types (parent_id);
alter table my_item_types drop constraint if exists my_item_types_user_id_name_key;
create unique index if not exists my_item_types_name_uq
  on my_item_types (user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name);

-- Chỉ 2 cấp; mục cha phải là danh mục chính của chính người đó.
create or replace function my_item_types_check() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  new.name := trim(new.name);
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'Danh mục không thể là mục con của chính nó'; end if;
    if not exists (select 1 from my_item_types p where p.id = new.parent_id and p.user_id = new.user_id and p.parent_id is null) then
      raise exception 'Mục con chỉ đặt được dưới một danh mục chính của thầy/cô';
    end if;
    if tg_op = 'UPDATE' and exists (select 1 from my_item_types c where c.parent_id = new.id) then
      raise exception 'Danh mục này đang có mục con nên không chuyển thành mục con được';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists my_item_types_check on my_item_types;
create trigger my_item_types_check before insert or update on my_item_types for each row execute function my_item_types_check();
revoke execute on function my_item_types_check() from public, anon, authenticated;

-- 2. Đổi thứ tự (chạy với quyền người gọi: RLS chỉ cho sửa dòng của mình)
create or replace function my_item_types_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update my_item_types t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function my_item_types_reorder(uuid[]) from public, anon;
grant execute on function my_item_types_reorder(uuid[]) to authenticated;

-- 3. Tuỳ chọn riêng
create table if not exists user_prefs (
  user_id uuid primary key default auth.uid() references profiles(id) on delete cascade,
  nav jsonb not null default '{}'::jsonb check (jsonb_typeof(nav) = 'object' and length(nav::text) <= 2000),
  updated_at timestamptz not null default now()
);
alter table user_prefs enable row level security;
drop policy if exists user_prefs_own on user_prefs;
create policy user_prefs_own on user_prefs for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on user_prefs to authenticated;

-- 4. Báo cáo tháng: tên loại có cả danh mục cha ("Nghiên cứu › Bài báo"), xếp theo thứ tự thầy/cô đặt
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
               'type', case when tp.id is null then ty.name else tp.name || ' › ' || ty.name end)
             order by coalesce(tp.sort_order, ty.sort_order) nulls last, coalesce(tp.name, ty.name) nulls last, tp.id is not null,
               ty.sort_order, ty.name, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join my_item_types ty on ty.id = i.type_id
      left join my_item_types tp on tp.id = ty.parent_id
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 5. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 25 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
