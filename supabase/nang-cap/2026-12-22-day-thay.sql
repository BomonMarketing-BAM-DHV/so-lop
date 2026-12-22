-- 0037: Dạy thay (22/12/2026, thầy Kiên yêu cầu): giảng viên chọn một hoặc vài buổi của lớp mình, chọn giảng viên khác
-- cùng bộ môn dạy thay. Lớp vẫn là của người nhờ; người dạy thay chỉ được làm việc của buổi đó.
--
-- session_substitutes (buổi → người dạy thay). Đọc: chủ lớp hoặc chính người dạy thay. Ghi: chỉ qua hàm bên dưới.
-- Không mở RLS của classes / enrollments / students / attendance cho người dạy thay: mọi việc đi qua hàm security definer,
-- mỗi hàm tự kiểm đúng buổi đó.
--   session_substitute_set(buổi[], người, ghi chú)  chủ lớp nhờ (người nhận: như chuyển lớp, cùng bộ môn) → chuông cho người dạy thay
--   session_substitute_clear(buổi[])                 chủ lớp huỷ, hoặc người dạy thay từ chối → chuông cho bên kia
--   my_substitutions(từ, đến)                        buổi tôi dạy thay ('in') + buổi tôi nhờ người khác ('out'), có tiết để kê khai
--   sub_session_roster(buổi)                         danh sách lớp + điểm danh của buổi đó (MSSV, họ tên; không email / điểm)
--   sub_mark_attendance(buổi, [{e, p}])              điểm danh buổi đó (p = true / false / null = xoá)
--   sub_set_session_topic(buổi, nội dung)            ghi nội dung buổi
-- Không đổi bảng cũ, không đổi công thức điểm. app_schema_version() = 37. Chạy lại vẫn an toàn.

create table if not exists session_substitutes (
  session_id uuid primary key references sessions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  substitute_id uuid not null references profiles(id) on delete cascade,
  assigned_by uuid references profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists session_substitutes_substitute_idx on session_substitutes (substitute_id);
create index if not exists session_substitutes_class_idx on session_substitutes (class_id);
create index if not exists session_substitutes_assigned_by_fk_idx on session_substitutes (assigned_by);

alter table session_substitutes enable row level security;
drop policy if exists session_substitutes_read on session_substitutes;
create policy session_substitutes_read on session_substitutes for select
  using (substitute_id = (select auth.uid()) or owns_class(class_id));
revoke all on session_substitutes from anon;
grant select on session_substitutes to authenticated;

-- Tôi có đang được nhờ dạy thay buổi này không (giảng viên chưa bị khoá).
create or replace function is_my_substitute_session(p_session uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from session_substitutes where session_id = p_session and substitute_id = auth.uid())
$$;

-- Tên hiển thị: họ tên, chưa có thì email.
create or replace function sub_person_name(p_user uuid) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(nullif(trim(full_name), ''), email, 'Đồng nghiệp') from profiles where id = p_user
$$;

-- "Tiếp thị nội dung · 2621701901 · buổi 1 (22/12)"
create or replace function sub_session_label(p_session uuid) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(co.name || ' · ', '') || c.section_code || ' · buổi ' || s.no
         || coalesce(' (' || to_char(s.date, 'DD/MM') || ')', '')
  from sessions s join classes c on c.id = s.class_id left join courses co on co.id = c.course_id
  where s.id = p_session
$$;

create or replace function session_substitute_set(p_sessions uuid[], p_to uuid, p_note text default null) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_s record; v_old uuid; v_n int := 0; v_list text := ''; v_me text; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  if p_sessions is null or cardinality(p_sessions) = 0 then raise exception 'Chọn ít nhất 1 buổi'; end if;
  if p_to is null or p_to = auth.uid() then raise exception 'Chọn giảng viên dạy thay'; end if;
  if not exists (select 1 from class_transfer_targets() t where t.user_id = p_to) then
    raise exception 'Chỉ nhờ được giảng viên cùng bộ môn đã có tài khoản Sổ lớp';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'Ghi chú tối đa 300 ký tự'; end if;
  v_me := sub_person_name(auth.uid());

  for v_s in select s.id, s.class_id from sessions s where s.id = any(p_sessions) order by s.date nulls last, s.no loop
    if not owns_class(v_s.class_id) then raise exception 'Không có quyền với lớp này'; end if;
    select substitute_id into v_old from session_substitutes where session_id = v_s.id;
    if v_old is not null and v_old <> p_to then
      perform notify_user(v_old, 'class', 'Huỷ dạy thay: ' || sub_session_label(v_s.id),
        v_me || ' đã nhờ người khác dạy buổi này.', '/day-thay', 'sub-off:' || v_s.id || ':' || extract(epoch from clock_timestamp())::bigint);
    end if;
    insert into session_substitutes (session_id, class_id, substitute_id, assigned_by, note)
    values (v_s.id, v_s.class_id, p_to, auth.uid(), v_note)
    on conflict (session_id) do update
      set substitute_id = excluded.substitute_id, assigned_by = excluded.assigned_by, note = excluded.note,
          created_at = case when session_substitutes.substitute_id = excluded.substitute_id then session_substitutes.created_at else now() end;
    v_n := v_n + 1;
    if v_n <= 5 then v_list := v_list || case when v_n > 1 then '; ' else '' end || sub_session_label(v_s.id); end if;
  end loop;
  if v_n < (select count(distinct x) from unnest(p_sessions) x) then raise exception 'Có buổi không tồn tại'; end if;

  perform notify_user(p_to, 'class',
    case when v_n = 1 then 'Nhờ dạy thay: ' || v_list else 'Nhờ dạy thay ' || v_n || ' buổi' end,
    v_me || ' nhờ thầy/cô dạy thay' || case when v_n > 1 then ': ' || v_list || case when v_n > 5 then '…' else '' end else '' end
      || coalesce('. Ghi chú: ' || v_note, '') || '. Mở Dạy thay để xem danh sách lớp và điểm danh.',
    '/day-thay', 'sub-on:' || p_to || ':' || extract(epoch from clock_timestamp())::bigint);
  return v_n;
end $$;

create or replace function session_substitute_clear(p_sessions uuid[]) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_r record; v_n int := 0; v_me text;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  v_me := sub_person_name(auth.uid());
  for v_r in select ss.*, owns_class(ss.class_id) as mine from session_substitutes ss where ss.session_id = any(coalesce(p_sessions, '{}')) loop
    if v_r.mine then
      perform notify_user(v_r.substitute_id, 'class', 'Huỷ dạy thay: ' || sub_session_label(v_r.session_id),
        v_me || ' đã huỷ nhờ dạy thay buổi này.', '/day-thay', 'sub-off:' || v_r.session_id || ':' || extract(epoch from clock_timestamp())::bigint);
    elsif v_r.substitute_id = auth.uid() then
      perform notify_user((select se.teacher_id from classes c join semesters se on se.id = c.semester_id where c.id = v_r.class_id), 'class',
        'Không nhận dạy thay: ' || sub_session_label(v_r.session_id),
        v_me || ' báo không dạy thay được buổi này.', '/lop/' || v_r.class_id || '?tab=buoi',
        'sub-no:' || v_r.session_id || ':' || extract(epoch from clock_timestamp())::bigint);
    else
      raise exception 'Không có quyền với buổi này';
    end if;
    delete from session_substitutes where session_id = v_r.session_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function my_substitutions(p_from date default null, p_to date default null)
returns table (role text, session_id uuid, class_id uuid, section_code text, course_name text, session_no smallint, at_date date,
               start_time time, end_time time, period_from smallint, period_to smallint, room text,
               other_id uuid, other_name text, note text, topic text, session_note text, marked int, total int, created_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select case when ss.substitute_id = auth.uid() then 'in' else 'out' end,
         s.id, c.id, c.section_code, co.name, s.no, s.date,
         coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         case when ss.substitute_id = auth.uid() then se.teacher_id else ss.substitute_id end,
         sub_person_name(case when ss.substitute_id = auth.uid() then se.teacher_id else ss.substitute_id end),
         ss.note, s.topic, s.note,
         (select count(*)::int from attendance a where a.session_id = s.id),
         (select count(*)::int from enrollments e where e.class_id = c.id),
         ss.created_at
  from session_substitutes ss
  join sessions s on s.id = ss.session_id
  join classes c on c.id = ss.class_id
  join semesters se on se.id = c.semester_id
  left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and (ss.substitute_id = auth.uid() or se.teacher_id = auth.uid())
    and ss.substitute_id <> se.teacher_id
    and (p_from is null or s.date >= p_from) and (p_to is null or s.date <= p_to)
  order by s.date nulls last, coalesce(s.start_time, cs.start_time) nulls last, c.section_code, s.no
$$;

create or replace function sub_session_roster(p_session uuid)
returns table (enrollment_id uuid, student_code text, full_name text, present boolean)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not (is_my_substitute_session(p_session) or exists (select 1 from sessions s where s.id = p_session and owns_class(s.class_id))) then
    raise exception 'Không có quyền với buổi này';
  end if;
  return query
    select e.id, st.student_code, st.full_name, a.present
    from sessions s join enrollments e on e.class_id = s.class_id join students st on st.id = e.student_id
    left join attendance a on a.session_id = s.id and a.enrollment_id = e.id
    where s.id = p_session
    order by st.student_code;
end $$;

create or replace function sub_mark_attendance(p_session uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_class uuid; v_r jsonb; v_e uuid; v_n int := 0;
begin
  select class_id into v_class from sessions where id = p_session;
  if v_class is null or not (is_my_substitute_session(p_session) or owns_class(v_class)) then
    raise exception 'Không có quyền với buổi này';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'Dữ liệu điểm danh không hợp lệ'; end if;
  for v_r in select * from jsonb_array_elements(p_rows) loop
    v_e := (v_r ->> 'e')::uuid;
    if not exists (select 1 from enrollments where id = v_e and class_id = v_class) then
      raise exception 'Sinh viên không thuộc lớp này';
    end if;
    if v_r -> 'p' is null or jsonb_typeof(v_r -> 'p') = 'null' then
      delete from attendance where session_id = p_session and enrollment_id = v_e;
    elsif jsonb_typeof(v_r -> 'p') = 'boolean' then
      insert into attendance (session_id, enrollment_id, present, source, marked_at)
      values (p_session, v_e, (v_r ->> 'p')::boolean, 'teacher', now())
      on conflict (session_id, enrollment_id) do update set present = excluded.present, source = 'teacher', marked_at = now();
    else
      raise exception 'Dữ liệu điểm danh không hợp lệ';
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function sub_set_session_topic(p_session uuid, p_topic text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_my_substitute_session(p_session) then raise exception 'Không có quyền với buổi này'; end if;
  update sessions set topic = left(nullif(trim(coalesce(p_topic, '')), ''), 2000) where id = p_session;
end $$;

revoke execute on function is_my_substitute_session(uuid), sub_person_name(uuid), sub_session_label(uuid),
  session_substitute_set(uuid[], uuid, text), session_substitute_clear(uuid[]), my_substitutions(date, date),
  sub_session_roster(uuid), sub_mark_attendance(uuid, jsonb), sub_set_session_topic(uuid, text) from public, anon;
grant execute on function is_my_substitute_session(uuid),
  session_substitute_set(uuid[], uuid, text), session_substitute_clear(uuid[]), my_substitutions(date, date),
  sub_session_roster(uuid), sub_mark_attendance(uuid, jsonb), sub_set_session_topic(uuid, text) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 37 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
