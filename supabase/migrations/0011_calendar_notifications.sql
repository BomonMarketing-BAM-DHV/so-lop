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
begin;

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
