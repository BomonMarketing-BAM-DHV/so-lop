-- 0034: Widget màn hình chính (18/12/2026, thầy yêu cầu: widget iPhone gom lịch dạy, việc, hạn chót, thời tiết).
--
-- widget_keys          Mỗi giảng viên một khoá widget riêng (64 ký tự hex), khác link xuất lịch (0014),
--                      để thu hồi riêng. Chỉ chủ đọc được. Bật / tạo khoá mới (khoá cũ hết hiệu lực) / tắt.
-- widget_feed(token)   Gọi được không cần đăng nhập (app widget trên điện thoại tự tải), trả jsonb gọn:
--                      agenda  = buổi dạy, lịch họp bộ môn, lịch cá nhân, ngày thi, lịch Outlook/Google đã nhập,
--                                từ hôm nay đến 7 ngày tới (bỏ buổi ghi chú "Nghỉ…", bỏ lịch Outlook trùng giờ buổi dạy);
--                      tasks   = việc chưa xong (Việc của tôi + việc bộ môn mình phụ trách), hạn nộp bài của lớp mình
--                                (−1 → +14 ngày), hạn nộp điểm từng lớp (−7 → +30 ngày, bỏ lớp đã xong bước điểm CK);
--                      counts  = số việc mở, số quá hạn, số buổi dạy hôm nay.
--                      Không có tên / MSSV sinh viên, không có ghi chú việc, không có mô tả sự kiện.
--                      Khoá sai / đã tắt / GV bị khoá: trả null.
-- Route: GET /api/widget/<token>. app_schema_version() = 34. Cần chạy sau 0033. Chạy lại vẫn an toàn.

create table if not exists widget_keys (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);
alter table widget_keys enable row level security;
drop policy if exists widget_keys_own on widget_keys;
create policy widget_keys_own on widget_keys for select using (user_id = auth.uid());
grant select on widget_keys to authenticated;

create or replace function widget_key_enable() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên'; end if;
  insert into widget_keys (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null;
  return v_token;
end $$;

create or replace function widget_key_disable() returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  delete from widget_keys where user_id = auth.uid()
$$;

create or replace function widget_feed(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_user uuid;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_agenda jsonb; v_tasks jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select k.user_id into v_user from widget_keys k join profiles p on p.id = k.user_id
  where k.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return null; end if;
  update widget_keys set last_fetched_at = now() where user_id = v_user;

  -- ===== Lịch 8 ngày (hôm nay → +7) =====
  with a as (
    -- buổi dạy
    select 'teach' kind, c.section_code code, co.name title,
           case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end starts_at,
           case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end ends_at,
           coalesce(s.start_time, cs.start_time) is null all_day, s.date on_date, coalesce(s.room, cs.room) place,
           case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end detail,
           nullif(trim(c.school), '') school
    from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
    where se.teacher_id = v_user and s.date between v_today and v_today + 7
      and coalesce(s.note, '') !~* '^\s*nghỉ'
    union all
    -- lịch họp / sự kiện bộ môn
    select 'meet', null, e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'), e.all_day,
           (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location, d.name, null
    from dept_events e join departments d on d.id = e.department_id
    join department_members m on m.department_id = e.department_id and m.user_id = v_user
    where (e.participants is null or v_user = any (e.participants))
      and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 7
    union all
    -- lịch cá nhân (Việc của tôi, loại sự kiện)
    select 'event', null, i.title, i.starts_at, coalesce(i.ends_at, i.starts_at + interval '1 hour'), i.all_day,
           (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, i.location, null, null
    from my_items i
    where i.user_id = v_user and i.kind = 'event'
      and (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 7
    union all
    -- ngày thi
    select 'exam', c.section_code, co.name, null::timestamptz, null::timestamptz, true, c.exam_date, null::text, 'Ngày thi', nullif(trim(c.school), '')
    from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
    where se.teacher_id = v_user and c.exam_date between v_today and v_today + 7
    union all
    -- lịch Outlook / Google đã nhập (bỏ chính lịch Sổ lớp nếu có nhập lại)
    select 'cal', null, ce.title, ce.starts_at, ce.ends_at, ce.all_day,
           (ce.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, ce.location, f.name, null
    from calendar_events ce join calendar_feeds f on f.id = ce.feed_id
    where ce.user_id = v_user and ce.uid !~* '@so-lop'
      and ce.ends_at >= (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh')
      and (ce.starts_at at time zone 'Asia/Ho_Chi_Minh')::date <= v_today + 7
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', a.kind, 'code', a.code, 'title', left(a.title, 120), 'start', a.starts_at, 'end', a.ends_at,
           'allDay', a.all_day, 'date', greatest(a.on_date, v_today), 'place', left(a.place, 60), 'detail', left(a.detail, 60),
           'school', left(a.school, 40))
         order by greatest(a.on_date, v_today), a.all_day desc, a.starts_at nulls first), '[]'::jsonb)
  into v_agenda
  from (select * from a x
        where case when x.all_day then x.on_date >= v_today or x.ends_at > (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh')
                   else x.ends_at >= now() - interval '10 minutes' end
          -- lịch Outlook trùng giờ một buổi dạy (lịch dạy đã chép sang Outlook): chỉ giữ buổi dạy
          and not (x.kind = 'cal' and not x.all_day and exists (
                select 1 from a y where y.kind = 'teach' and y.starts_at is not null
                  and abs(extract(epoch from (y.starts_at - x.starts_at))) <= 1800))
        order by greatest(x.on_date, v_today), x.starts_at nulls first limit 60) a;

  -- ===== Việc & hạn chót =====
  with t as (
    select 'item' kind, i.title, i.starts_at due_at, i.all_day, (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date on_date,
           i.priority, coalesce(i.status, 'todo') status, null::text detail
    from my_items i
    where i.user_id = v_user and i.kind = 'task' and i.done_at is null
    union all
    select 'dept', t.title, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, t.priority, t.status, d.name
    from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
    join departments d on d.id = t.department_id
    join department_members m on m.department_id = t.department_id and m.user_id = v_user
    where t.status <> 'done'
    union all
    -- hạn nộp bài của sinh viên ở lớp mình (số liệu nộp không kèm tên)
    select 'assign', a.title || ' · ' || c.section_code, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, 'normal', 'todo', co.name
    from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id
    where se.teacher_id = v_user and a.published and a.due_at is not null
      and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 14
    union all
    -- hạn nộp điểm từng lớp (bỏ lớp đã có việc bộ môn "Nộp điểm cuối kỳ" và lớp đã xong bước điểm CK)
    select 'grade', 'Nộp điểm ' || c.section_code, null::timestamptz, true, g.due, 'high', 'todo', co.name
    from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
    cross join lateral (select class_grade_due(c.id) due) g
    where se.teacher_id = v_user and g.due between v_today - 7 and v_today + 30
      and not (coalesce(c.closeout, '{}'::jsonb) ? 'ck')
      and not exists (select 1 from dept_tasks dt join dept_task_assignees da on da.task_id = dt.id and da.user_id = v_user
                      where c.dept_section_id is not null and dt.section_id = c.dept_section_id
                        and dt.milestone_id in (select dm.id from dept_milestones dm where dm.title ilike 'Nộp điểm cuối kỳ%'))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', t.kind, 'title', left(t.title, 120), 'due', t.due_at, 'allDay', t.all_day, 'date', t.on_date,
           'priority', t.priority, 'status', t.status, 'detail', left(t.detail, 60),
           'overdue', t.on_date is not null and (case when t.all_day or t.due_at is null then t.on_date < v_today else t.due_at < now() end))
         order by t.on_date nulls last, t.due_at nulls last, t.priority = 'urgent' desc, t.priority = 'high' desc), '[]'::jsonb)
  into v_tasks
  from (select * from t order by on_date nulls last, due_at nulls last limit 40) t;

  return jsonb_build_object(
    'v', 1, 'now', now(), 'today', v_today, 'tz', 'Asia/Ho_Chi_Minh',
    'agenda', v_agenda, 'tasks', v_tasks,
    'counts', jsonb_build_object(
      'open', (select count(*) from jsonb_array_elements(v_tasks) x where x->>'kind' in ('item', 'dept')),
      'overdue', (select count(*) from jsonb_array_elements(v_tasks) x where (x->>'overdue')::boolean),
      'teachToday', (select count(*) from jsonb_array_elements(v_agenda) x where x->>'kind' = 'teach' and (x->>'date')::date = v_today)));
end $$;

revoke execute on function widget_key_enable(), widget_key_disable(), widget_feed(text) from public;
grant execute on function widget_key_enable(), widget_key_disable() to authenticated;
grant execute on function widget_feed(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 34 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
