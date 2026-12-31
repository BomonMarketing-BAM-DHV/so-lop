-- 0058: Zalo Bot → Việc của tôi + tóm tắt 8 giờ sáng (29/12/2026, thầy Kiên: "check các deadline trong Zalo và cập nhật
-- vào sổ lớp để làm và quản lý").
--
-- Giảng viên chuyển tiếp (forward) / gửi ảnh chụp tin giao việc vào khung chat với Zalo Bot của bộ môn. Máy chủ
-- (POST /api/zalo/webhook) ghi tin vào mail_items (nguồn 'zalo') rồi dùng lại đúng luồng email (0019, 0020):
-- Gemini đọc → mail_store tạo việc + hạn chót trong Việc của tôi (hoặc để "chờ duyệt" nếu tắt "Tự tạo việc"),
-- chuông + Web Push; Gemini lỗi thì lịch 'so-lop-mail' tự đọc lại. Mỗi sáng 8:00 giờ VN lịch 'so-lop-zalo-digest'
-- gọi POST /api/zalo/digest: bot nhắn cho từng giảng viên đã liên kết danh sách việc quá hạn, hạn hôm nay, lịch
-- hôm nay, 7 ngày tới, việc bộ môn, tin chờ duyệt.
--
--   zalo_config   mã bí mật của webhook (sinh trong database, không ai đọc qua API trừ quản trị), tên bot, trạng thái.
--   zalo_links    1 giảng viên ↔ 1 tài khoản Zalo (from.id), liên kết bằng mã 6 số có hạn 15 phút (/lienket MÃ).
--
-- Không có khoá service_role: các hàm máy chủ gọi kiểm mã bí mật (zalo_config.secret hoặc push_config.secret).
-- Không có dữ liệu sinh viên. Chạy sau 0057 (cần 0019, 0020). app_schema_version() = 58. Chạy lại vẫn an toàn.

-- 1. Nguồn 'zalo' cho mail_items
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.mail_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%source%'
  loop
    execute format('alter table mail_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table mail_items add constraint mail_items_source_check check (source in ('gmail', 'outlook', 'manual', 'other', 'zalo'));

-- 2. Bảng
create table if not exists zalo_config (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  bot_name text,
  webhook_url text,
  connected_at timestamptz,
  last_event_at timestamptz,
  events int not null default 0
);
alter table zalo_config enable row level security;          -- không có policy: không ai đọc qua API
revoke all on zalo_config from anon, authenticated;
insert into zalo_config (id) values (true) on conflict (id) do nothing;

create table if not exists zalo_links (
  user_id uuid primary key references profiles(id) on delete cascade,
  zalo_user_id text unique,
  chat_id text,
  display_name text,
  link_code text unique,
  code_expires_at timestamptz,
  linked_at timestamptz,
  digest boolean not null default true,
  last_digest_on date,
  last_message_at timestamptz,
  messages int not null default 0,
  created_at timestamptz not null default now()
);
alter table zalo_links enable row level security;
drop policy if exists zalo_links_own on zalo_links;
create policy zalo_links_own on zalo_links for select using (user_id = (select auth.uid()) and is_teacher());
revoke insert, update, delete on zalo_links from anon, authenticated;
grant select on zalo_links to authenticated;

create or replace function zalo_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p_secret is not null and exists (select 1 from zalo_config where secret = p_secret)
$$;
revoke execute on function zalo_secret_ok(text) from public, anon, authenticated;

-- 3. Giảng viên: lấy mã liên kết / bỏ liên kết / bật-tắt tóm tắt sáng
create or replace function zalo_link_start() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v text;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  loop
    v := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from zalo_links where link_code = v);
  end loop;
  insert into zalo_links (user_id, link_code, code_expires_at) values (auth.uid(), v, now() + interval '15 minutes')
  on conflict (user_id) do update set link_code = excluded.link_code, code_expires_at = excluded.code_expires_at;
  return v;
end $$;

create or replace function zalo_unlink() returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  delete from zalo_links where user_id = auth.uid()
$$;

create or replace function zalo_set_digest(p_on boolean) returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  update zalo_links set digest = coalesce(p_on, true) where user_id = auth.uid()
$$;

-- Tên bot để giảng viên tìm trên Zalo (đã kết nối chưa)
create or replace function zalo_bot_info() returns table (bot_name text, connected boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select c.bot_name, c.connected_at is not null from zalo_config c where is_teacher()
$$;

-- 4. Máy chủ (webhook): kiểm mã bí mật
create or replace function zalo_hit(p_secret text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not zalo_secret_ok(p_secret) then return false; end if;
  update zalo_config set last_event_at = now(), events = events + 1;
  return true;
end $$;

-- Liên kết bằng mã: trả họ tên giảng viên. Tài khoản Zalo đang liên kết với người khác thì chuyển sang người mới.
create or replace function zalo_link(p_secret text, p_code text, p_zalo_user text, p_chat text, p_name text)
returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_user uuid; v_name text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  if nullif(trim(p_zalo_user), '') is null then raise exception 'Thiếu tài khoản Zalo'; end if;
  select l.user_id into v_user from zalo_links l join profiles p on p.id = l.user_id
  where l.link_code = trim(p_code) and l.code_expires_at > now() and p.role in ('admin', 'lecturer');
  if v_user is null then raise exception 'Mã liên kết không đúng hoặc đã hết hạn'; end if;
  update zalo_links set zalo_user_id = null, chat_id = null where zalo_user_id = p_zalo_user and user_id <> v_user;
  update zalo_links set zalo_user_id = left(p_zalo_user, 100), chat_id = left(coalesce(nullif(p_chat, ''), p_zalo_user), 100),
                        display_name = left(p_name, 200), linked_at = now(), link_code = null, code_expires_at = null
  where user_id = v_user;
  select coalesce(nullif(trim(full_name), ''), 'giảng viên') into v_name from profiles where id = v_user;
  return v_name;
end $$;

-- Nhận 1 tin từ Zalo: chưa liên kết → {linked: false}. Đã liên kết → ghi mail_items nguồn 'zalo' (trùng message_id thì bỏ),
-- bảo đảm có mail_inboxes (để mail_store / lịch đọc lại dùng chung luật "Tự tạo việc").
create or replace function zalo_ingest(p_secret text, p_zalo_user text, p_chat text, p_message_id text, p_text text,
                                       p_sender text default null, p_date timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_link zalo_links; v_mail uuid; v_auto boolean; v_subject text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select l.* into v_link from zalo_links l join profiles p on p.id = l.user_id
  where l.zalo_user_id = p_zalo_user and p.role in ('admin', 'lecturer');
  if v_link.user_id is null then return jsonb_build_object('linked', false); end if;
  if nullif(trim(p_message_id), '') is null then raise exception 'Thiếu mã tin nhắn'; end if;

  insert into mail_inboxes (user_id) values (v_link.user_id) on conflict (user_id) do nothing;
  select auto_create into v_auto from mail_inboxes where user_id = v_link.user_id;
  v_subject := left(coalesce(nullif(trim(split_part(coalesce(p_text, ''), E'\n', 1)), ''), 'Tin nhắn Zalo'), 120);

  insert into mail_items (user_id, message_id, source, sender, subject, received_at, body)
  values (v_link.user_id, left('zalo:' || p_message_id, 300), 'zalo', left(coalesce(nullif(trim(p_sender), ''), 'Zalo'), 300),
          'Zalo: ' || v_subject, coalesce(p_date, now()), left(coalesce(p_text, ''), 20000))
  on conflict (user_id, message_id) do nothing
  returning id into v_mail;

  update zalo_links set last_message_at = now(), messages = messages + 1,
                        chat_id = coalesce(nullif(left(p_chat, 100), ''), chat_id)
  where user_id = v_link.user_id;
  return jsonb_build_object('linked', true, 'mail_id', v_mail, 'duplicate', v_mail is null, 'auto', coalesce(v_auto, true));
end $$;

-- Lưu kết quả AI đọc tin Zalo: dùng mail_store bằng mã nhận email của chính chủ.
create or replace function zalo_store(p_secret text, p_mail uuid, p_summary text, p_items jsonb, p_error text default null)
returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_token text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select b.token into v_token from mail_items m join mail_inboxes b on b.user_id = m.user_id
  where m.id = p_mail and m.source = 'zalo';
  if v_token is null then raise exception 'Không tìm thấy tin'; end if;
  return mail_store(p_mail, p_summary, p_items, p_error, null, v_token);
end $$;

-- Bật / tắt tóm tắt sáng bằng lệnh trên Zalo (/tat, /bat)
create or replace function zalo_set_digest_by_zalo(p_secret text, p_zalo_user text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  update zalo_links set digest = coalesce(p_on, true) where zalo_user_id = p_zalo_user;
  return found;
end $$;

-- 5. Tóm tắt việc. p_zalo_user null (lịch 8:00, mã push_config hoặc zalo_config): mọi giảng viên bật tóm tắt, chưa
-- gửi hôm nay → đánh dấu đã gửi. p_zalo_user có (lệnh /viec): chỉ người đó, không đánh dấu.
create or replace function zalo_digest(p_secret text, p_zalo_user text default null)
returns table (chat_id text, full_name text, overdue jsonb, today jsonb, events jsonb, upcoming jsonb, dept jsonb, pending int)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_start timestamptz := (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_end timestamptz := ((v_today + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_week timestamptz := ((v_today + 8)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if not (zalo_secret_ok(p_secret) or (p_zalo_user is null and cron_secret_ok(p_secret))) then raise exception 'Sai mã'; end if;
  return query
  with who as (
    select l.user_id, l.chat_id, p.full_name from zalo_links l join profiles p on p.id = l.user_id
    where l.chat_id is not null and l.zalo_user_id is not null and p.role in ('admin', 'lecturer')
      and case when p_zalo_user is null then l.digest and (l.last_digest_on is null or l.last_digest_on < v_today)
               else l.zalo_user_id = p_zalo_user end
  ), mark as (
    update zalo_links l set last_digest_on = v_today from who
    where p_zalo_user is null and l.user_id = who.user_id
    returning l.user_id
  )
  select w.chat_id, w.full_name,
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at < v_start and i.starts_at >= v_start - interval '60 days' order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at >= v_start and i.starts_at < v_end order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'all_day', x.all_day, 'location', x.location) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'event'
                    and i.starts_at >= v_start and i.starts_at < v_end order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at >= v_end and i.starts_at < v_week order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.due_at, 'priority', x.priority) order by x.due_at)
              from (select t.* from dept_tasks t join dept_task_assignees a on a.task_id = t.id
                    where a.user_id = w.user_id and t.status <> 'done' and t.due_at is not null and t.due_at < v_week
                      and t.due_at >= v_start - interval '60 days' order by t.due_at limit 10) x), '[]'),
    (select count(*)::int from mail_items m where m.user_id = w.user_id and m.status = 'pending')
  from who w
  where p_zalo_user is not null or exists (select 1 from mark where mark.user_id = w.user_id);
end $$;

-- 6. Quản trị: xem mã bí mật (để máy chủ cài webhook), ghi nhận đã kết nối, số người đã liên kết
create or replace function zalo_admin_status()
returns table (secret text, bot_name text, webhook_url text, connected_at timestamptz, last_event_at timestamptz, events int, linked int)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  return query select c.secret, c.bot_name, c.webhook_url, c.connected_at, c.last_event_at, c.events,
    (select count(*)::int from zalo_links where zalo_user_id is not null) from zalo_config c;
end $$;

create or replace function zalo_admin_connected(p_bot_name text, p_url text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  update zalo_config set bot_name = left(p_bot_name, 200), webhook_url = left(p_url, 500), connected_at = now();
end $$;

-- Tạo mã bí mật mới (lộ mã): webhook cũ bị từ chối tới khi bấm "Kết nối" lại.
create or replace function zalo_admin_new_secret() returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  update zalo_config set secret = encode(extensions.gen_random_bytes(32), 'hex'), connected_at = null;
end $$;

-- 7. mail_store như 0020, chỉ đổi chữ của chuông: tin nguồn 'zalo' ghi "Từ Zalo" / "Zalo cần duyệt"
create or replace function mail_store(p_mail uuid, p_summary text, p_items jsonb, p_error text default null,
                                      p_auto boolean default null, p_token text default null)
returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_m mail_items; v_auto boolean; n int := 0; v_zalo boolean;
begin
  select * into v_m from mail_items where id = p_mail;
  if v_m.id is null then raise exception 'Không tìm thấy email'; end if;
  if not coalesce(v_m.user_id = auth.uid() and is_teacher(), false)
     and not exists (select 1 from mail_inboxes b where b.user_id = v_m.user_id and b.token = p_token) then
    raise exception 'Không có quyền';
  end if;
  v_zalo := v_m.source = 'zalo';
  if p_error is not null then
    update mail_items set status = 'error', error = left(p_error, 500), attempts = attempts + 1,
                          next_try_at = case when attempts + 1 >= 8 then null
                                             else now() + make_interval(mins => least(5 * (2 ^ attempts)::int, 360)) end
    where id = p_mail;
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
                          error = null, created_count = n, next_try_at = null
    where id = p_mail;
    if n > 0 and v_m.user_id is distinct from auth.uid() then
      insert into notifications (user_id, kind, title, body, link, ref_id)
      values (v_m.user_id, 'task',
              left(case when v_zalo then 'Từ Zalo: ' || regexp_replace(coalesce(v_m.subject, ''), '^Zalo: ', '')
                        else 'Từ email: ' || coalesce(v_m.subject, '') end, 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null,
                          next_try_at = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task',
           left(case when v_zalo then 'Zalo cần duyệt: ' || regexp_replace(coalesce(v_m.subject, ''), '^Zalo: ', '')
                     else 'Email cần duyệt: ' || coalesce(v_m.subject, '') end, 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

revoke execute on function zalo_bot_info(), zalo_link_start(), zalo_unlink(), zalo_set_digest(boolean), zalo_hit(text),
  zalo_link(text, text, text, text, text), zalo_ingest(text, text, text, text, text, text, timestamptz),
  zalo_store(text, uuid, text, jsonb, text), zalo_set_digest_by_zalo(text, text, boolean), zalo_digest(text, text),
  zalo_admin_status(), zalo_admin_connected(text, text), zalo_admin_new_secret() from public, anon;
grant execute on function zalo_bot_info(), zalo_link_start(), zalo_unlink(), zalo_set_digest(boolean),
  zalo_admin_status(), zalo_admin_connected(text, text), zalo_admin_new_secret() to authenticated;
grant execute on function zalo_hit(text), zalo_link(text, text, text, text, text),
  zalo_ingest(text, text, text, text, text, text, timestamptz), zalo_store(text, uuid, text, jsonb, text),
  zalo_set_digest_by_zalo(text, text, boolean), zalo_digest(text, text) to anon, authenticated;

-- 8. Lịch 8:00 sáng giờ VN (01:00 UTC) mỗi ngày (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-zalo-digest';
      perform cron.schedule('so-lop-zalo-digest', '0 1 * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/zalo/digest',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 120000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch tóm tắt Zalo (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 58 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
