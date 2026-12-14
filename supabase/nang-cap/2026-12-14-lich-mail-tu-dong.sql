-- 0019: Lịch + email tự động (yêu cầu 14/12/2026).
--
-- 1. Lịch ngoài (.ics: Outlook trường, Google cá nhân, lịch sự kiện của trường) tự đồng bộ 30 phút / lần
--    ngay cả khi không ai mở app: lịch pg_cron 'so-lop-calendar' gọi POST /api/calendar/cron kèm mã bí mật
--    (bảng push_config của 0018). cal_cron_feeds(mã) trả các lịch đã cũ; cal_cron_store(mã, …) lưu thay
--    chủ lịch. Tối đa 10 lịch / giảng viên (trước đây 5).
-- 2. Việc của tôi (my_items): việc cá nhân (có / không có hạn) và sự kiện cá nhân (họp, hội thảo…), tạo tay
--    hoặc tự tạo từ email. Hiện trên Thời khoá biểu, được nhắc trước 24 giờ (chuông + Web Push).
-- 3. Hộp thư việc: mỗi giảng viên có 1 mã nhận email riêng (mail_inboxes). Script trong Gmail của chính
--    giảng viên (Google Apps Script, 15 phút / lần) gửi email mới tới POST /api/mail/inbound kèm mã;
--    máy chủ cho Gemini đọc → việc + hạn chót + sự kiện → tự tạo (hoặc chờ duyệt nếu tắt "tự tạo").
--    mail_items chỉ giữ người gửi, tiêu đề, tóm tắt; nội dung email chỉ giữ tạm khi chưa đọc xong.
--
-- Không có dữ liệu sinh viên. Chạy sau 0018 (lỡ chạy lại 0018 sau file này thì chạy lại file này, vì push_run
-- của 0018 không có nhắc Việc của tôi). Chạy lại file này lần nữa vẫn an toàn.

-- ===== 0. Mã bí mật của lịch chạy nền (dùng chung với Web Push, 0018) =====
create or replace function cron_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_secret is not null and exists (select 1 from push_config where secret = p_secret)
$$;
revoke execute on function cron_secret_ok(text) from public, anon, authenticated;

-- Chạy 1 lệnh "thay" giảng viên (giống khi giảng viên đó đăng nhập) trong cùng giao dịch.
create or replace function act_as(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
end $$;
revoke execute on function act_as(uuid) from public, anon, authenticated;

-- ===== 1. LỊCH NGOÀI ĐỒNG BỘ NỀN =====
create or replace function calendar_feeds_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from calendar_feeds f where f.user_id = new.user_id) >= 10 then
      raise exception 'Tối đa 10 lịch kết nối cho mỗi giảng viên';
    end if;
  else
    new.user_id := old.user_id;
    if new.url is distinct from old.url then
      new.last_synced_at := null; new.last_error := null;
    end if;
  end if;
  return new;
end $$;

create or replace function cal_cron_feeds(p_secret text, p_limit int default 30)
returns table (id uuid, url text)
language plpgsql security definer set search_path = public as $$
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  return query
  select f.id, f.url from calendar_feeds f join profiles p on p.id = f.user_id
  where p.role in ('admin', 'lecturer')
    and (f.last_synced_at is null or f.last_synced_at < now() - interval '25 minutes')
  order by f.last_synced_at nulls first
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
end $$;

create or replace function cal_cron_store(p_secret text, p_feed uuid, p_events jsonb default '[]', p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_user uuid; n int;
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select user_id into v_user from calendar_feeds where id = p_feed;
  if v_user is null then raise exception 'Không tìm thấy lịch này'; end if;
  perform act_as(v_user);
  n := sync_calendar_feed(p_feed, p_events, p_error);
  perform act_as(null);
  return n;
end $$;

-- ===== 2. VIỆC CỦA TÔI =====
create table if not exists mail_inboxes (
  user_id uuid primary key default auth.uid() references profiles(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(32), 'hex'),
  auto_create boolean not null default true,
  created_at timestamptz not null default now(),
  last_received_at timestamptz,
  received int not null default 0
);
alter table mail_inboxes enable row level security;
drop policy if exists mail_inboxes_own on mail_inboxes;
create policy mail_inboxes_own on mail_inboxes for select using (user_id = auth.uid() and is_teacher());
revoke insert, update, delete on mail_inboxes from anon, authenticated;
grant select on mail_inboxes to authenticated;

create table if not exists mail_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  message_id text not null,
  source text not null default 'gmail' check (source in ('gmail', 'outlook', 'manual', 'other')),
  sender text,
  subject text,
  received_at timestamptz,
  body text,                                   -- chỉ giữ khi chưa đọc xong (queued / error)
  summary text,
  -- queued: chờ AI đọc · pending: AI đã đọc, chờ giảng viên duyệt · done: đã tạo việc / không có việc
  -- ignored: giảng viên bỏ qua · error: AI lỗi (đọc lại được)
  status text not null default 'queued' check (status in ('queued', 'pending', 'done', 'ignored', 'error')),
  suggestions jsonb not null default '[]'::jsonb,
  created_count int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);
create index if not exists mail_items_user_time on mail_items (user_id, created_at desc);
alter table mail_items enable row level security;
drop policy if exists mail_items_own on mail_items;
create policy mail_items_own on mail_items for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());
grant select, update, delete on mail_items to authenticated;

create table if not exists my_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  kind text not null check (kind in ('task', 'event')),
  title text not null check (length(trim(title)) between 1 and 300),
  notes text check (notes is null or length(notes) <= 4000),
  starts_at timestamptz,                       -- việc: hạn chót (null = chưa có hạn) · sự kiện: bắt đầu
  ends_at timestamptz,
  all_day boolean not null default false,
  location text check (location is null or length(location) <= 300),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  done_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'mail', 'ics')),
  mail_id uuid references mail_items(id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind = 'task' or starts_at is not null),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index if not exists my_items_user_start on my_items (user_id, starts_at);
alter table my_items enable row level security;
drop policy if exists my_items_own on my_items;
create policy my_items_own on my_items for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());
grant select, insert, update, delete on my_items to authenticated;

-- Mã nhận email: tạo / tạo lại (mã cũ hết hiệu lực) / tắt / bật-tắt tự tạo việc.
create or replace function mail_inbox_enable() returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  insert into mail_inboxes (user_id) values (auth.uid())
  on conflict (user_id) do update set token = encode(extensions.gen_random_bytes(32), 'hex')
  returning token into v;
  return v;
end $$;

create or replace function mail_inbox_disable() returns void
language sql security definer set search_path = public as $$
  delete from mail_inboxes where user_id = auth.uid()
$$;

create or replace function mail_inbox_set_auto(p_auto boolean) returns void
language sql security definer set search_path = public as $$
  update mail_inboxes set auto_create = coalesce(p_auto, true) where user_id = auth.uid()
$$;

-- Nhận email từ script (không cần đăng nhập, kiểm bằng mã). Trùng message_id thì bỏ.
-- p_messages: [{id, from, subject, date, text}] (tối đa 20). Trả các email mới để máy chủ đọc.
create or replace function mail_ingest(p_token text, p_messages jsonb, p_source text default 'gmail')
returns table (mail_id uuid, message_id text, auto_create boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_box mail_inboxes; n int;
begin
  select b.* into v_box from mail_inboxes b join profiles p on p.id = b.user_id
  where b.token = p_token and p.role in ('admin', 'lecturer');
  if v_box.user_id is null then raise exception 'Sai mã'; end if;
  if jsonb_typeof(p_messages) <> 'array' or jsonb_array_length(p_messages) > 20 then
    raise exception 'Tối đa 20 email mỗi lần';
  end if;
  return query
  with ins as (
    insert into mail_items (user_id, message_id, source, sender, subject, received_at, body)
    select v_box.user_id, left(m.id, 300),
           case when p_source in ('gmail', 'outlook', 'other') then p_source else 'other' end,
           left(nullif(trim(m."from"), ''), 300), left(coalesce(nullif(trim(m.subject), ''), '(Không tiêu đề)'), 500),
           coalesce(m.date, now()), left(m.text, 20000)
    from jsonb_to_recordset(p_messages) as m(id text, "from" text, subject text, date timestamptz, text text)
    where nullif(trim(m.id), '') is not null
    on conflict (user_id, message_id) do nothing
    returning id, mail_items.message_id
  )
  select ins.id, ins.message_id, v_box.auto_create from ins;
  get diagnostics n = row_count;
  update mail_inboxes set last_received_at = now(), received = received + n where user_id = v_box.user_id;
end $$;

-- Lưu kết quả đọc 1 email. Gọi bằng mã (script) hoặc bằng phiên của chủ email (đọc lại trong app).
-- p_items: [{kind, title, notes, starts_at, ends_at, all_day, location, priority}]
-- p_auto = true: tạo luôn vào Việc của tôi + báo chuông; false: để ở "chờ duyệt".
create or replace function mail_store(p_mail uuid, p_summary text, p_items jsonb, p_error text default null,
                                      p_auto boolean default null, p_token text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_m mail_items; v_auto boolean; n int := 0;
begin
  select * into v_m from mail_items where id = p_mail;
  if v_m.id is null then raise exception 'Không tìm thấy email'; end if;
  if not coalesce(v_m.user_id = auth.uid() and is_teacher(), false)
     and not exists (select 1 from mail_inboxes b where b.user_id = v_m.user_id and b.token = p_token) then
    raise exception 'Không có quyền';
  end if;
  if p_error is not null then
    update mail_items set status = 'error', error = left(p_error, 500) where id = p_mail;
    return 0;
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  v_auto := coalesce(p_auto, (select b.auto_create from mail_inboxes b where b.user_id = v_m.user_id), true);

  if v_auto or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, mail_id)
    select v_m.user_id, i.kind, left(trim(i.title), 300), left(nullif(trim(i.notes), ''), 4000), i.starts_at,
           case when i.ends_at >= i.starts_at then i.ends_at end, coalesce(i.all_day, false),
           left(nullif(trim(i.location), ''), 300),
           case when i.priority in ('high', 'urgent') then i.priority else 'normal' end,
           case when i.source = 'ics' then 'ics' else 'mail' end, v_m.id
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(kind text, title text, notes text, starts_at timestamptz,
         ends_at timestamptz, all_day boolean, location text, priority text, source text)
    where i.kind in ('task', 'event') and length(trim(coalesce(i.title, ''))) > 0
      and (i.kind = 'task' or i.starts_at is not null)
    limit 20;
    get diagnostics n = row_count;
    update mail_items set status = 'done', summary = left(p_summary, 1000), suggestions = '[]', body = null,
                          error = null, created_count = n
    where id = p_mail;
    if n > 0 and v_m.user_id is distinct from auth.uid() then
      insert into notifications (user_id, kind, title, body, link, ref_id)
      values (v_m.user_id, 'task', left('Từ email: ' || coalesce(v_m.subject, ''), 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task', left('Email cần duyệt: ' || coalesce(v_m.subject, ''), 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

-- Nhắc 24 giờ tới cho Việc của tôi (app gọi khi mở; lịch Web Push gọi thay giảng viên).
create or replace function refresh_item_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, case when i.kind = 'event' then 'outlook' else 'task_due' end,
         case when i.kind = 'event' then 'Sắp tới: ' else 'Hạn việc: ' end || i.title,
         case when i.all_day then 'Cả ngày ' || to_char(i.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(i.starts_at) end || coalesce(' · ' || i.location, ''),
         '/viec', 'item:' || i.id || ':' || extract(epoch from i.starts_at)::bigint
  from my_items i
  where i.user_id = me and i.done_at is null and i.starts_at > now() and i.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Web Push (0018) chạy thêm nhắc Việc của tôi.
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
  update notifications set pushed_at = now() where id = any (v_ids);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

-- Trạng thái cho trang Quản trị / Việc của tôi: có lịch đồng bộ nền chưa.
create or replace function calendar_cron_status() returns boolean
language plpgsql security definer set search_path = public as $$
declare v boolean := false;
begin
  if not is_teacher() then return false; end if;
  begin
    execute 'select exists (select 1 from cron.job where jobname = ''so-lop-calendar'')' into v;
  exception when others then v := false;
  end;
  return v;
end $$;

revoke execute on function cal_cron_feeds(text, int), cal_cron_store(text, uuid, jsonb, text),
  mail_ingest(text, jsonb, text), mail_store(uuid, text, jsonb, text, boolean, text),
  mail_inbox_enable(), mail_inbox_disable(), mail_inbox_set_auto(boolean), refresh_item_reminders(),
  calendar_cron_status(), push_run(text) from public;
grant execute on function cal_cron_feeds(text, int), cal_cron_store(text, uuid, jsonb, text),
  mail_ingest(text, jsonb, text), mail_store(uuid, text, jsonb, text, boolean, text), push_run(text) to anon, authenticated;
grant execute on function mail_inbox_enable(), mail_inbox_disable(), mail_inbox_set_auto(boolean),
  refresh_item_reminders(), calendar_cron_status() to authenticated;

-- Lịch đồng bộ 30 phút / lần (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-calendar';
      perform cron.schedule('so-lop-calendar', '7,37 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/calendar/cron',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch đồng bộ tự động (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;
