-- 0017: AI đầu kỳ: nhập phân công giảng dạy từ file, đề cương → nội dung từng buổi.
--
-- 1. sessions.topic: nội dung / chủ đề của buổi học (điền tay hoặc từ đề cương bằng AI).
-- 2. dept_sections.schedule / start_date / end_date: lịch học của lớp trong phân công bộ môn
--    (dạng giống class_schedules: [{weekday 0=CN..6=T7, period_from, period_to, start_time, end_time, room}]),
--    để "Tạo lớp trong Sổ lớp của tôi" điền sẵn cả lịch.
-- 3. dept_import_sections(term, rows): nhập hàng loạt môn + lớp + GV + lịch vào học kỳ bộ môn
--    (trùng mã môn / mã lớp thì cập nhật, không xoá gì). Chỉ trưởng / phó bộ môn hoặc quản trị.
--
-- Không có dữ liệu sinh viên. Chạy lại file này lần nữa vẫn an toàn.

alter table sessions add column if not exists topic text;

alter table dept_sections add column if not exists schedule jsonb;
alter table dept_sections add column if not exists start_date date;
alter table dept_sections add column if not exists end_date date;

-- Lịch hợp lệ: mảng tối đa 7 ca, mỗi ca có weekday 0..6.
create or replace function clean_section_schedule(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) <> 'array' then null else (
    select nullif(coalesce(jsonb_agg(jsonb_build_object(
      'weekday', (x->>'weekday')::int,
      'period_from', case when (x->>'period_from') ~ '^\d{1,2}$' and (x->>'period_from')::int between 1 and 16 then (x->>'period_from')::int end,
      'period_to', case when (x->>'period_to') ~ '^\d{1,2}$' and (x->>'period_to')::int between 1 and 16 then (x->>'period_to')::int end,
      'start_time', case when (x->>'start_time') ~ '^\d{2}:\d{2}$' then x->>'start_time' end,
      'end_time', case when (x->>'end_time') ~ '^\d{2}:\d{2}$' then x->>'end_time' end,
      'room', nullif(left(trim(coalesce(x->>'room', '')), 40), '')
    )), '[]'::jsonb), '[]'::jsonb)
    from (select x from jsonb_array_elements(p) x
          where jsonb_typeof(x) = 'object' and (x->>'weekday') ~ '^[0-6]$' limit 7) t
  ) end
$$;

-- p_rows: [{course_code, course_name, credits, section_code, lecturer_id, lecturer_name, students,
--           schedule, start_date, end_date, exam_date, exam_form, note}]
create or replace function dept_import_sections(p_term uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  t dept_terms;
  r jsonb;
  v_code text;
  v_name text;
  v_sec text;
  v_off uuid;
  v_lect uuid;
  v_form text;
  n int := 0;
begin
  select * into t from dept_terms where id = p_term;
  if t.id is null or not can_manage_dept(t.department_id) then
    raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị nhập được phân công';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu phân công không hợp lệ'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Tối đa 500 lớp mỗi lần nhập'; end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := nullif(upper(regexp_replace(coalesce(r->>'course_code', ''), '\s', '', 'g')), '');
    v_name := nullif(trim(coalesce(r->>'course_name', '')), '');
    v_sec := nullif(upper(regexp_replace(coalesce(r->>'section_code', ''), '\s', '', 'g')), '');
    continue when v_sec is null or (v_name is null and v_code is null);

    -- Môn: khớp theo mã môn, không có mã thì theo tên
    select id into v_off from dept_offerings
     where term_id = p_term
       and ((v_code is not null and upper(course_code) = v_code)
         or (v_code is null and lower(course_name) = lower(v_name)))
     order by created_at limit 1;
    if v_off is null and v_code is not null and v_name is not null then
      -- môn đã nhập tay chưa có mã: gắn mã vào
      select id into v_off from dept_offerings
       where term_id = p_term and course_code is null and lower(course_name) = lower(v_name) limit 1;
      if v_off is not null then update dept_offerings set course_code = v_code where id = v_off; end if;
    end if;
    if v_off is null then
      insert into dept_offerings (term_id, department_id, course_code, course_name, credits)
      values (p_term, t.department_id, v_code, coalesce(v_name, v_code),
              case when (r->>'credits') ~ '^\d+(\.\d+)?$' and (r->>'credits')::numeric between 0.5 and 20 then (r->>'credits')::numeric end)
      returning id into v_off;
    else
      update dept_offerings set credits = coalesce(credits,
        case when (r->>'credits') ~ '^\d+(\.\d+)?$' and (r->>'credits')::numeric between 0.5 and 20 then (r->>'credits')::numeric end)
      where id = v_off;
    end if;

    -- GV: chỉ nhận người đang là thành viên bộ môn; không thì ghi tên
    v_lect := null;
    if (r->>'lecturer_id') ~ '^[0-9a-f-]{36}$' then
      select user_id into v_lect from department_members
       where department_id = t.department_id and user_id = (r->>'lecturer_id')::uuid;
    end if;
    v_form := case when r->>'exam_form' in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac') then r->>'exam_form' end;

    insert into dept_sections (offering_id, department_id, section_code, lecturer_id, lecturer_name, students, note,
                               schedule, start_date, end_date, exam_date, exam_form)
    values (v_off, t.department_id, v_sec, v_lect,
            case when v_lect is null then nullif(trim(coalesce(r->>'lecturer_name', '')), '') end,
            case when (r->>'students') ~ '^\d{1,4}$' then (r->>'students')::int end,
            nullif(trim(coalesce(r->>'note', '')), ''),
            clean_section_schedule(r->'schedule'),
            case when (r->>'start_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'start_date')::date end,
            case when (r->>'end_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'end_date')::date end,
            case when (r->>'exam_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'exam_date')::date end,
            v_form)
    on conflict (offering_id, section_code) do update set
      lecturer_id = coalesce(excluded.lecturer_id, dept_sections.lecturer_id),
      lecturer_name = case when coalesce(excluded.lecturer_id, dept_sections.lecturer_id) is not null then null
                           else coalesce(excluded.lecturer_name, dept_sections.lecturer_name) end,
      students = coalesce(excluded.students, dept_sections.students),
      note = coalesce(excluded.note, dept_sections.note),
      schedule = coalesce(excluded.schedule, dept_sections.schedule),
      start_date = coalesce(excluded.start_date, dept_sections.start_date),
      end_date = coalesce(excluded.end_date, dept_sections.end_date),
      exam_date = coalesce(excluded.exam_date, dept_sections.exam_date),
      exam_form = coalesce(excluded.exam_form, dept_sections.exam_form);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function dept_import_sections(uuid, jsonb) from public, anon;
grant execute on function dept_import_sections(uuid, jsonb) to authenticated;
