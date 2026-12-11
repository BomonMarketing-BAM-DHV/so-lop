-- 0018: Hoàn thiện đợt 2 (rà soát 11/12/2026).
--
-- 1. class_posts: bảng tin lớp trên Cổng sinh viên. Giảng viên đăng / ghim / xoá; sinh viên của lớp chỉ đọc.
-- 2. Kết thúc học kỳ từng bước: classes.closeout (jsonb, mỗi bước = thời điểm đánh dấu xong) +
--    class_closeout_mark(class, step, done). Thứ tự các bước:
--      gk       Nộp bảng điểm giữa kỳ + sổ lên lớp
--      he_thong Nhập điểm lên hệ thống của trường
--      de_thi   Nộp đề thi (đề, đáp án, biên bản, phiếu thẩm định)
--      cham_thi Chấm bài thi
--      ck       Nộp điểm cuối kỳ
--    Lớp tạo từ phân công bộ môn: đánh dấu xong thì tự tick việc bộ môn tương ứng mà mình phụ trách
--    (Nộp điểm giữa kỳ / Nộp đề thi / Chấm bài thi / Nộp điểm cuối kỳ).
-- 3. Nhắc việc khi đã tắt app (Web Push):
--      push_subscriptions (thiết bị đã bật nhận nhắc, chỉ chủ thấy), push_subscribe / push_unsubscribe;
--      notifications.pushed_at; push_config (mã bí mật sinh ngẫu nhiên ngay trong database, không ai đọc qua API);
--      push_run(secret): tạo nhắc 24 giờ tới cho từng giảng viên có thiết bị, trả các thông báo chưa đẩy;
--      push_drop(secret, endpoints): bỏ thiết bị đã gỡ app.
--    Lịch chạy mỗi 10 phút bằng pg_cron + pg_net gọi https://so-lop-two.vercel.app/api/push/run,
--    mã bí mật đọc từ bảng lúc chạy (không nằm trong file này). Không có pg_cron thì bỏ qua, không báo lỗi.
--    Máy chủ Vercel cần thêm VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (tạo ở trang Quản trị).
--
-- Không có dữ liệu sinh viên. Chạy lại file này lần nữa vẫn an toàn.

-- ===== 1. BẢNG TIN LỚP =====
create table if not exists class_posts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4000),
  pinned boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_posts_class on class_posts (class_id, pinned desc, created_at desc);
alter table class_posts enable row level security;
drop policy if exists class_posts_teacher on class_posts;
create policy class_posts_teacher on class_posts for all using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists class_posts_student on class_posts;
create policy class_posts_student on class_posts for select using (in_my_class(class_id));
grant select, insert, update, delete on class_posts to authenticated;

create or replace function class_posts_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists class_posts_touch on class_posts;
create trigger class_posts_touch before update on class_posts for each row execute function class_posts_touch();

-- ===== 2. KẾT THÚC HỌC KỲ =====
alter table classes add column if not exists closeout jsonb not null default '{}'::jsonb;

create or replace function class_closeout_mark(p_class uuid, p_step text, p_done boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_c classes; v_off uuid; v_pat text; v_new jsonb;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_step not in ('gk', 'he_thong', 'de_thi', 'cham_thi', 'ck') then raise exception 'Bước không hợp lệ'; end if;
  select * into v_c from classes where id = p_class;
  v_new := case when coalesce(p_done, false)
                then coalesce(v_c.closeout, '{}'::jsonb) || jsonb_build_object(p_step, now())
                else coalesce(v_c.closeout, '{}'::jsonb) - p_step end;
  update classes set closeout = v_new where id = p_class;

  -- Việc bộ môn tương ứng (chỉ việc mình phụ trách)
  v_pat := case p_step when 'gk' then 'Nộp điểm giữa kỳ%' when 'de_thi' then 'Nộp đề thi%'
                       when 'cham_thi' then 'Chấm bài thi%' when 'ck' then 'Nộp điểm cuối kỳ%' end;
  if v_pat is not null and v_c.dept_section_id is not null then
    select offering_id into v_off from dept_sections where id = v_c.dept_section_id;
    update dept_tasks t set status = case when p_done then 'done' else 'todo' end
    where t.milestone_id in (select m.id from dept_milestones m where m.title ilike v_pat)
      and (t.section_id = v_c.dept_section_id or (t.section_id is null and t.offering_id = v_off))
      and exists (select 1 from dept_task_assignees a where a.task_id = t.id and a.user_id = auth.uid())
      and case when p_done then t.status <> 'done' else t.status = 'done' end;
  end if;
  return v_new;
end $$;

-- ===== 3. NHẮC VIỆC KHI ĐÃ TẮT APP (WEB PUSH) =====
alter table notifications add column if not exists pushed_at timestamptz;

create table if not exists push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  user_id uuid not null references profiles(id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on push_subscriptions (user_id);
alter table push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions for select using (user_id = auth.uid());
grant select on push_subscriptions to authenticated;

create table if not exists push_config (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_run_at timestamptz,
  last_sent int
);
alter table push_config enable row level security;          -- không có policy: không ai đọc qua API
revoke all on push_config from anon, authenticated;
insert into push_config (id) values (true) on conflict (id) do nothing;

create or replace function push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_teacher() then raise exception 'Chỉ giảng viên bật được nhắc việc'; end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
  -- Tối đa 10 thiết bị / người: bỏ thiết bị cũ nhất
  delete from push_subscriptions where endpoint in (
    select endpoint from push_subscriptions where user_id = auth.uid() order by created_at desc offset 10);
end $$;

create or replace function push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Gọi bởi /api/push/run (không đăng nhập) kèm mã bí mật trong push_config.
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
  -- Tạo nhắc 24 giờ tới cho từng giảng viên có thiết bị (giống khi giảng viên mở app)
  for v_user in select distinct s.user_id from push_subscriptions s join profiles p on p.id = s.user_id
                where p.role in ('admin', 'lecturer') loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform refresh_my_reminders();
    perform refresh_grade_reminders();
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  -- Thông báo chưa đẩy, chưa đọc, trong 6 giờ qua (bật nhắc lần đầu không bị dồn tin cũ)
  select coalesce(array_agg(n.id), '{}') into v_ids from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '6 hours'
    and exists (select 1 from push_subscriptions s where s.user_id = n.user_id);
  update notifications set pushed_at = now() where id = any (v_ids);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

create or replace function push_drop(p_secret text, p_endpoints text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  delete from push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- Trang Quản trị: lịch chạy đã bật chưa, lần chạy gần nhất, số thiết bị
create or replace function admin_push_status()
returns table (cron boolean, last_run_at timestamptz, last_sent int, devices int, my_devices int)
language plpgsql stable security definer set search_path = public as $$
declare v_cron boolean := false;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Chỉ quản trị app';
  end if;
  begin
    execute 'select exists (select 1 from cron.job where jobname = ''so-lop-push'')' into v_cron;
  exception when others then v_cron := false;
  end;
  return query select v_cron, c.last_run_at, c.last_sent,
    (select count(*)::int from push_subscriptions),
    (select count(*)::int from push_subscriptions where user_id = auth.uid())
  from push_config c;
end $$;

revoke execute on function class_closeout_mark(uuid, text, boolean), push_subscribe(text, text, text, text),
  push_unsubscribe(text), push_run(text), push_drop(text, text[]), admin_push_status(), class_posts_touch()
  from public, anon;
grant execute on function class_closeout_mark(uuid, text, boolean), push_subscribe(text, text, text, text),
  push_unsubscribe(text), admin_push_status() to authenticated;
grant execute on function push_run(text), push_drop(text, text[]) to anon, authenticated;

-- Lịch chạy 10 phút / lần (Supabase có sẵn pg_cron + pg_net; nơi khác không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-push';
      perform cron.schedule('so-lop-push', '*/10 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/push/run',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch nhắc tự động (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;
