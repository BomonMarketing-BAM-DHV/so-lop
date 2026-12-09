-- =====================================================================
-- Sổ lớp mini-LMS · 0012_dept_terms.sql
-- Bước 7 (thầy yêu cầu 09/12/2026): PHÂN CÔNG GIẢNG DẠY + TIẾN ĐỘ HỌC KỲ của bộ môn.
--   dept_terms        Học kỳ của bộ môn ("2026-2027 HK1"). Khác `semesters` (riêng từng giảng viên).
--   dept_offerings    Môn học mở trong học kỳ (mã môn để trống được; sau này nối với CTĐT).
--   dept_sections     Lớp học phần của môn + giảng viên dạy (1 môn nhiều lớp / nhiều GV;
--                     1 GV nhiều lớp). GV chưa có tài khoản: ghi tên ở lecturer_name.
--   dept_milestones   Đầu việc của học kỳ, theo phạm vi:
--                       term    = 1 việc cho cả bộ môn (Phân lớp, Phân công giảng viên…)
--                       course  = 1 việc cho mỗi môn (Nộp đề thi: đề, đáp án, biên bản, phiếu thẩm định)
--                       section = 1 việc cho mỗi lớp (Nộp điểm giữa kỳ, Chấm bài, Nộp điểm cuối kỳ…)
--   dept_sync_term_tasks(term)  Sinh / cập nhật công việc (dept_tasks) từ đầu việc × phân công,
--                     giao đúng người → hiện trên Kanban, Thời khoá biểu, chuông nhắc, bảng tiến độ.
-- Đọc: thành viên bộ môn. Sửa phân công / đầu việc: trưởng/phó bộ môn (role head) hoặc quản trị.
-- Chạy sau 0011. Bọc trong giao dịch.
-- =====================================================================
begin;

-- ===== 1. BẢNG =====
create table dept_terms (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  name text not null check (length(trim(name)) > 0),
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (department_id, name),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table dept_offerings (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references dept_terms on delete cascade,
  department_id uuid not null references departments on delete cascade,
  course_code text,                                   -- mã môn (tuỳ chọn; sau này lấy từ CTĐT)
  course_name text not null check (length(trim(course_name)) > 0),
  credits numeric(3, 1) check (credits > 0),
  coordinator_id uuid references profiles(id) on delete set null,  -- GV phụ trách môn (ra đề…); null = mọi GV dạy môn
  note text,
  created_at timestamptz not null default now()
);
create unique index dept_offerings_unique on dept_offerings (term_id, lower(coalesce(course_code, '')), lower(course_name));

create table dept_sections (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references dept_offerings on delete cascade,
  department_id uuid not null references departments on delete cascade,
  section_code text not null check (length(trim(section_code)) > 0),   -- mã lớp học phần
  lecturer_id uuid references profiles(id) on delete set null,
  lecturer_name text,                                  -- GV chưa có tài khoản / thỉnh giảng
  students int check (students >= 0),
  note text,
  created_at timestamptz not null default now(),
  unique (offering_id, section_code)
);
create index dept_sections_lecturer on dept_sections (lecturer_id);

create table dept_milestones (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references dept_terms on delete cascade,
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  scope text not null default 'section' check (scope in ('term', 'course', 'section')),
  checklist text[] not null default '{}',              -- các mục con, ví dụ {Đề thi, Đáp án, Biên bản, Phiếu thẩm định}
  due_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index dept_milestones_term on dept_milestones (term_id, sort_order);

-- Công việc sinh từ kế hoạch học kỳ (xoá lớp / môn / đầu việc / học kỳ thì xoá luôn việc tương ứng)
alter table dept_tasks
  add column term_id uuid references dept_terms on delete cascade,
  add column milestone_id uuid references dept_milestones on delete cascade,
  add column offering_id uuid references dept_offerings on delete cascade,
  add column section_id uuid references dept_sections on delete cascade;
create unique index dept_tasks_plan_unique on dept_tasks
  (milestone_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'), coalesce(section_id, '00000000-0000-0000-0000-000000000000'))
  where milestone_id is not null;
create index dept_tasks_term on dept_tasks (term_id) where term_id is not null;

-- ===== 2. TRIGGER: department_id lấy theo cha, người được phân công phải là thành viên =====
create or replace function dept_terms_keep() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
  if new.is_current then
    update dept_terms set is_current = false where department_id = new.department_id and id <> new.id and is_current;
  end if;
  return new;
end $$;
create trigger dept_terms_keep before insert or update on dept_terms for each row execute function dept_terms_keep();

create or replace function dept_plan_fill() returns trigger
language plpgsql as $$
declare v_dept uuid;
begin
  if tg_table_name = 'dept_sections' then
    select department_id into v_dept from dept_offerings where id = new.offering_id;
    new.section_code := trim(new.section_code);
    new.lecturer_name := nullif(trim(new.lecturer_name), '');
    if new.lecturer_id is not null and not exists (select 1 from department_members m where m.department_id = v_dept and m.user_id = new.lecturer_id) then
      raise exception 'Giảng viên này chưa là thành viên bộ môn';
    end if;
  else
    select department_id into v_dept from dept_terms where id = new.term_id;
    if tg_op = 'UPDATE' then
      if new.term_id <> old.term_id then raise exception 'Không chuyển sang học kỳ khác được'; end if;
    end if;
  end if;
  if tg_table_name = 'dept_offerings' then
    new.course_code := nullif(upper(trim(new.course_code)), '');
    new.course_name := trim(new.course_name);
    if new.coordinator_id is not null and not exists (select 1 from department_members m where m.department_id = v_dept and m.user_id = new.coordinator_id) then
      raise exception 'Giảng viên này chưa là thành viên bộ môn';
    end if;
  end if;
  if tg_table_name = 'dept_sections' and tg_op = 'UPDATE' then
    if new.offering_id <> old.offering_id then raise exception 'Không chuyển lớp sang môn khác được'; end if;
  end if;
  if v_dept is null then raise exception 'Không tìm thấy học kỳ / môn'; end if;
  new.department_id := v_dept;
  return new;
end $$;
create trigger dept_offerings_fill before insert or update on dept_offerings for each row execute function dept_plan_fill();
create trigger dept_sections_fill before insert or update on dept_sections for each row execute function dept_plan_fill();
create trigger dept_milestones_fill before insert or update on dept_milestones for each row execute function dept_plan_fill();

-- dept_tasks: thêm kiểm tra liên kết kế hoạch (cùng bộ môn) và khoá liên kết khi sửa
create or replace function dept_tasks_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' then
    new.department_id := old.department_id; new.created_by := old.created_by;
    new.term_id := old.term_id; new.milestone_id := old.milestone_id;
    new.offering_id := old.offering_id; new.section_id := old.section_id;
  elsif new.term_id is not null or new.milestone_id is not null or new.offering_id is not null or new.section_id is not null then
    if (new.term_id is not null and not exists (select 1 from dept_terms x where x.id = new.term_id and x.department_id = new.department_id))
      or (new.milestone_id is not null and not exists (select 1 from dept_milestones x where x.id = new.milestone_id and x.department_id = new.department_id))
      or (new.offering_id is not null and not exists (select 1 from dept_offerings x where x.id = new.offering_id and x.department_id = new.department_id))
      or (new.section_id is not null and not exists (select 1 from dept_sections x where x.id = new.section_id and x.department_id = new.department_id)) then
      raise exception 'Liên kết học kỳ không thuộc bộ môn này';
    end if;
  end if;
  if new.category_id is not null and not exists (select 1 from task_categories c where c.id = new.category_id and c.department_id = new.department_id) then
    raise exception 'Danh mục không thuộc bộ môn này';
  end if;
  return new;
end $$;

-- ===== 3. RLS =====
alter table dept_terms enable row level security;
alter table dept_offerings enable row level security;
alter table dept_sections enable row level security;
alter table dept_milestones enable row level security;
create policy dept_terms_read on dept_terms for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_terms_manage on dept_terms for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_offerings_read on dept_offerings for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_offerings_manage on dept_offerings for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_sections_read on dept_sections for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_sections_manage on dept_sections for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_milestones_read on dept_milestones for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_milestones_manage on dept_milestones for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));

-- ===== 4. HÀM =====
-- Tạo học kỳ (thành học kỳ hiện tại). p_copy_from: chép đầu việc (+ môn / lớp / giảng viên nếu p_copy_plan) từ học kỳ cũ;
-- không có thì tạo 6 đầu việc mặc định.
create or replace function dept_create_term(p_dept uuid, p_name text, p_start date default null, p_end date default null,
                                            p_copy_from uuid default null, p_copy_plan boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; o record; v_new uuid;
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị tạo được học kỳ'; end if;
  insert into dept_terms (department_id, name, start_date, end_date, is_current)
  values (p_dept, trim(p_name), p_start, p_end, true) returning id into v_id;
  if p_copy_from is not null and exists (select 1 from dept_terms where id = p_copy_from and department_id = p_dept) then
    insert into dept_milestones (term_id, department_id, title, scope, checklist, sort_order)
    select v_id, p_dept, title, scope, checklist, sort_order from dept_milestones where term_id = p_copy_from;
    if p_copy_plan then
      for o in select * from dept_offerings where term_id = p_copy_from loop
        insert into dept_offerings (term_id, department_id, course_code, course_name, credits, coordinator_id, note)
        values (v_id, p_dept, o.course_code, o.course_name, o.credits, o.coordinator_id, o.note) returning id into v_new;
        insert into dept_sections (offering_id, department_id, section_code, lecturer_id, lecturer_name, students, note)
        select v_new, p_dept, s.section_code,
               case when exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = s.lecturer_id) then s.lecturer_id end,
               s.lecturer_name, s.students, s.note
        from dept_sections s where s.offering_id = o.id;
      end loop;
    end if;
  else
    insert into dept_milestones (term_id, department_id, title, scope, checklist, sort_order) values
      (v_id, p_dept, 'Phân lớp', 'term', '{}', 10),
      (v_id, p_dept, 'Phân công giảng viên', 'term', '{}', 20),
      (v_id, p_dept, 'Nộp điểm giữa kỳ', 'section', '{}', 30),
      (v_id, p_dept, 'Nộp đề thi', 'course', '{"Đề thi","Đáp án","Biên bản","Phiếu thẩm định"}', 40),
      (v_id, p_dept, 'Chấm bài thi', 'section', '{}', 50),
      (v_id, p_dept, 'Nộp điểm cuối kỳ', 'section', '{}', 60);
  end if;
  return v_id;
end $$;

-- Sinh / cập nhật công việc của học kỳ. Việc đã có: cập nhật tên + hạn (nếu chưa Hoàn thành),
-- bổ sung người phụ trách; việc theo lớp thì đổi người phụ trách theo giảng viên mới của lớp.
-- Giữ nguyên trạng thái, checklist đã tick, bình luận.
create or replace function dept_sync_term_tasks(p_term uuid)
returns table (created int, updated int)
language plpgsql security definer set search_path = public as $$
declare
  t dept_terms; v_cat uuid; v_created int := 0; v_updated int := 0; n int;
begin
  select * into t from dept_terms where id = p_term;
  if t.id is null or not can_manage_dept(t.department_id) then raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị'; end if;
  select id into v_cat from task_categories where department_id = t.department_id and name = 'Giảng dạy & Khảo thí' limit 1;

  drop table if exists _plan;
  create temp table _plan on commit drop as
  select m.id milestone_id, null::uuid offering_id, null::uuid section_id, m.title || ' · ' || t.name title, m.due_at, m.checklist, m.sort_order,
         array(select user_id from department_members where department_id = t.department_id and role = 'head') who, 'term'::text scope
  from dept_milestones m where m.term_id = p_term and m.scope = 'term'
  union all
  select m.id, o.id, null, m.title || ' · ' || coalesce(o.course_code || ' ', '') || o.course_name, m.due_at, m.checklist, m.sort_order,
         case when o.coordinator_id is not null then array[o.coordinator_id]
              else array(select distinct s.lecturer_id from dept_sections s where s.offering_id = o.id and s.lecturer_id is not null) end,
         'course'
  from dept_milestones m join dept_offerings o on o.term_id = m.term_id where m.term_id = p_term and m.scope = 'course'
  union all
  select m.id, o.id, s.id, m.title || ' · ' || s.section_code || ' (' || o.course_name || ')', m.due_at, m.checklist, m.sort_order,
         case when s.lecturer_id is not null then array[s.lecturer_id] else '{}'::uuid[] end, 'section'
  from dept_milestones m join dept_offerings o on o.term_id = m.term_id join dept_sections s on s.offering_id = o.id
  where m.term_id = p_term and m.scope = 'section';

  -- việc đã có (chưa xong): cập nhật tên, hạn
  update dept_tasks d set title = p.title, due_at = p.due_at
  from _plan p
  where d.milestone_id = p.milestone_id and d.offering_id is not distinct from p.offering_id and d.section_id is not distinct from p.section_id
    and d.status <> 'done' and (d.title is distinct from p.title or d.due_at is distinct from p.due_at);
  get diagnostics v_updated = row_count;

  insert into dept_tasks (department_id, title, category_id, due_at, checklist, term_id, milestone_id, offering_id, section_id)
  select t.department_id, p.title, v_cat, p.due_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', substr(md5(p.milestone_id::text || x.i), 1, 8), 'text', x.v, 'done', false) order by x.i)
                   from unnest(p.checklist) with ordinality x(v, i)), '[]'::jsonb),
         p_term, p.milestone_id, p.offering_id, p.section_id
  from _plan p order by p.sort_order
  on conflict (milestone_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'), coalesce(section_id, '00000000-0000-0000-0000-000000000000'))
    where milestone_id is not null do nothing;
  get diagnostics v_created = row_count;

  -- việc theo lớp: bỏ người phụ trách cũ khi lớp đổi giảng viên (chỉ việc chưa xong)
  delete from dept_task_assignees a using dept_tasks d, _plan p
  where a.task_id = d.id and d.milestone_id = p.milestone_id and d.section_id = p.section_id and p.scope = 'section'
    and d.status <> 'done' and not (a.user_id = any (p.who));
  get diagnostics n = row_count;
  v_updated := v_updated + n;

  insert into dept_task_assignees (task_id, user_id)
  select d.id, w from _plan p join dept_tasks d on d.milestone_id = p.milestone_id
    and d.offering_id is not distinct from p.offering_id and d.section_id is not distinct from p.section_id
  cross join unnest(p.who) w
  where d.status <> 'done'
  on conflict do nothing;

  return query select v_created, v_updated;
end $$;

-- ===== 5. QUYỀN =====
grant select, insert, update, delete on dept_terms, dept_offerings, dept_sections, dept_milestones to authenticated;
revoke execute on function dept_create_term(uuid, text, date, date, uuid, boolean), dept_sync_term_tasks(uuid) from public, anon;
grant execute on function dept_create_term(uuid, text, date, date, uuid, boolean), dept_sync_term_tasks(uuid) to authenticated;

commit;
