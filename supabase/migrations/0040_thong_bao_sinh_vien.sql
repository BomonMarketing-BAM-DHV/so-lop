-- 0040: Thông báo cho sinh viên ở Cổng sinh viên (24/12/2026, thầy Kiên yêu cầu).
-- Sinh viên (đã có tài khoản Cổng, lớp đang mở Cổng) nhận thông báo trong app (chuông ở Cổng) khi:
--   post        giảng viên đăng tin mới ở Bảng tin lớp;
--   assignment  bài tập vừa công bố (tạo mới đã công bố, hoặc chuyển từ chưa công bố sang công bố);
--   due         bài tập còn dưới 24 giờ tới hạn mà sinh viên chưa nộp (bài nộp trực tiếp thì vẫn nhắc hạn).
--               Không nhắc nếu sinh viên vừa nhận "bài tập mới" của bài đó trong 12 giờ qua (tin đó đã ghi hạn).
-- Đổi hạn nộp thì nhắc lại theo hạn mới (ref_id có mốc hạn).
-- Nhắc cả khi đã tắt app (Web Push): push_subscribe nay nhận cả tài khoản sinh viên (≤ 5 thiết bị / sinh viên),
-- push_run tạo nhắc hạn cho sinh viên rồi trả thông báo chưa đẩy như cũ; lịch pg_cron so-lop-push (10 phút / lần) giữ nguyên.
-- Sinh viên tự bật / tắt trên từng thiết bị ở Cổng → chuông → "Nhận thông báo trên máy này".
-- Thông báo của sinh viên (3 loại trên) cũ hơn 90 ngày tự xoá khi push_run chạy.
-- Không đổi điểm, không gửi email, không dùng khoá service_role. app_schema_version() = 40. Chạy lại vẫn an toàn.

-- 1. Loại thông báo mới
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa', 'evidence', 'class',
                  'post', 'assignment', 'due'));

-- 2. Gửi một thông báo cho mọi sinh viên có tài khoản của lớp đang mở Cổng (nội bộ)
create or replace function sv_notify_class(p_class uuid, p_kind text, p_title text, p_body text, p_link text, p_ref text)
returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_n int;
begin
  if not exists (select 1 from classes c where c.id = p_class and c.portal->>'open' = 'true') then return 0; end if;
  insert into notifications (user_id, kind, title, body, link, ref_id, actor_id)
  select distinct p.id, p_kind, left(p_title, 300), left(p_body, 500), p_link, p_ref, auth.uid()
  from enrollments e
  join students st on st.id = e.student_id
  join profiles p on p.student_code = st.student_code and p.role = 'student'
  where e.class_id = p_class
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Tên môn ngắn gọn để ghi vào thông báo (nội bộ)
create or replace function sv_class_title(p_class uuid) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(nullif(trim(co.name), ''), co.code, c.section_code)
  from classes c join courses co on co.id = c.course_id where c.id = p_class
$$;

-- 3. Tin mới ở Bảng tin lớp
create or replace function sv_notify_post() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform sv_notify_class(new.class_id, 'post', 'Thông báo mới · ' || coalesce(sv_class_title(new.class_id), 'Lớp học'),
    left(regexp_replace(trim(new.body), '\s+', ' ', 'g'), 200),
    '/sv?lop=' || new.class_id || '&muc=tin', 'post:' || new.id);
  return null;
end $$;
drop trigger if exists sv_notify_post on class_posts;
create trigger sv_notify_post after insert on class_posts for each row execute function sv_notify_post();

-- 4. Bài tập vừa công bố
create or replace function sv_notify_assignment() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not new.published or (tg_op = 'UPDATE' and old.published) then return null; end if;
  perform sv_notify_class(new.class_id, 'assignment', 'Bài tập mới: ' || new.title,
    coalesce(sv_class_title(new.class_id), 'Lớp học')
      || case when new.due_at is null then '' else ' · hạn ' || vn_when(new.due_at) end,
    '/sv?lop=' || new.class_id || '&muc=bt', 'asg:' || new.id);
  return null;
end $$;
drop trigger if exists sv_notify_assignment on assignments;
create trigger sv_notify_assignment after insert or update of published on assignments
  for each row execute function sv_notify_assignment();

-- 5. Nhắc bài tập còn dưới 24 giờ tới hạn (nội bộ; p_user null = mọi sinh viên)
create or replace function sv_refresh_due(p_user uuid default null) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_n int;
begin
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select distinct on (p.id, a.id) p.id, 'due', left('Sắp hết hạn: ' || a.title, 300),
    left(coalesce(sv_class_title(a.class_id), 'Lớp học') || ' · hạn ' || vn_when(a.due_at)
      || case when a.mode = 'offline' then '' else ' · bạn chưa nộp' end, 500),
    '/sv?lop=' || a.class_id || '&muc=bt',
    'due:' || a.id || ':' || floor(extract(epoch from a.due_at))::bigint
  from assignments a
  join classes c on c.id = a.class_id and c.portal->>'open' = 'true'
  join enrollments e on e.class_id = a.class_id
  join students st on st.id = e.student_id
  join profiles p on p.student_code = st.student_code and p.role = 'student'
  where a.published and a.due_at > now() and a.due_at <= now() + interval '24 hours'
    and (p_user is null or p.id = p_user)
    and not exists (select 1 from submissions s where s.assignment_id = a.id and s.enrollment_id = e.id and s.submitted)
    and not exists (select 1 from notifications n where n.user_id = p.id and n.kind = 'assignment'
                    and n.ref_id = 'asg:' || a.id and n.created_at > now() - interval '12 hours')
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Sinh viên mở Cổng: tạo nhắc hạn của chính mình ngay (không phải chờ lịch 10 phút)
create or replace function refresh_my_student_reminders() returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if auth.uid() is null or not exists (select 1 from profiles where id = auth.uid() and role = 'student') then return 0; end if;
  return sv_refresh_due(auth.uid());
end $$;

-- 6. Sinh viên cũng bật được nhắc khi đã tắt app
create or replace function push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_student boolean;
begin
  select p.role = 'student' and p.student_code is not null into v_student from profiles p where p.id = auth.uid();
  if auth.uid() is null or not (is_teacher() or coalesce(v_student, false)) then
    raise exception 'Tài khoản này chưa bật được thông báo';
  end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
  -- Giảng viên tối đa 10 thiết bị, sinh viên 5: bỏ thiết bị cũ nhất
  delete from push_subscriptions where endpoint in (
    select endpoint from push_subscriptions where user_id = auth.uid() order by created_at desc
    offset case when v_student then 5 else 10 end);
end $$;

-- 7. push_run (bản 0033) + nhắc hạn cho sinh viên + dọn thông báo cũ của sinh viên
create or replace function push_run(p_secret text)
returns table (notification_id uuid, endpoint text, p256dh text, auth text, title text, body text, link text)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_user uuid; v_sub text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true); v_ids uuid[];
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  for v_user in select distinct s.user_id from push_subscriptions s join profiles p on p.id = s.user_id
                where p.role in ('admin', 'lecturer') loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform refresh_my_reminders();
    perform refresh_grade_reminders();
    perform refresh_item_reminders();
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  perform sv_refresh_due(null);
  delete from notifications where kind in ('post', 'assignment', 'due') and created_at < now() - interval '90 days';

  select coalesce(array_agg(n.id), '{}') into v_ids from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '6 hours'
    and exists (select 1 from push_subscriptions s where s.user_id = n.user_id);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

-- 8. Quyền
revoke execute on function sv_notify_class(uuid, text, text, text, text, text), sv_class_title(uuid),
  sv_notify_post(), sv_notify_assignment(), sv_refresh_due(uuid) from public, anon, authenticated;
revoke execute on function refresh_my_student_reminders() from public, anon;
grant execute on function refresh_my_student_reminders() to authenticated;
revoke execute on function push_subscribe(text, text, text, text) from public, anon;
grant execute on function push_subscribe(text, text, text, text) to authenticated;
revoke execute on function push_run(text) from public;
grant execute on function push_run(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 40 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
