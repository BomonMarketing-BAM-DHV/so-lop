-- 0033: Nhắc việc (Web Push) chỉ đánh dấu "đã đẩy" sau khi gửi được (17/12/2026).
--
-- push_run (0019) đánh dấu pushed_at trước khi máy chủ gửi; gửi lỗi tạm thời (hết giờ, 5xx) là mất nhắc.
-- File này viết lại push_run y như 0019 nhưng bỏ dòng đánh dấu, và thêm push_mark_sent(secret, ids) để
-- route /api/push/run đánh dấu các thông báo đã gửi được. Nhắc chưa gửi được thì lần chạy sau (10 phút) gửi lại,
-- trong 6 giờ như cũ. app_schema_version() = 33. Cần chạy sau 0032. Chạy lại vẫn an toàn.

create or replace function push_run(p_secret text)
returns table (notification_id uuid, endpoint text, p256dh text, auth text, title text, body text, link text)
language plpgsql security definer set search_path = public as $$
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

create or replace function push_mark_sent(p_secret text, p_ids uuid[])
returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  update notifications set pushed_at = now() where id = any (coalesce(p_ids, '{}')) and pushed_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function push_run(text) from public;
grant execute on function push_run(text) to anon, authenticated;
revoke execute on function push_mark_sent(text, uuid[]) from public;
grant execute on function push_mark_sent(text, uuid[]) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 33 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
