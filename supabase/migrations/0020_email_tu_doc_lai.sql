-- 0020: Email tự đọc lại khi Gemini lỗi / quá tải (yêu cầu 14/12/2026).
--
-- Trước đây email "chờ đọc" (máy chủ hết giờ) hoặc "lỗi" (Gemini quá tải 503, hết lượt 429…) chỉ được đọc lại khi
-- giảng viên bấm "Đọc lại". Nay lịch pg_cron 'so-lop-mail' (10 phút / lần) gọi POST /api/mail/cron kèm mã bí mật
-- (push_config, 0018): mail_cron_pending(mã) trả email cần đọc lại, mail_cron_store(mã, …) lưu kết quả bằng mã nhận
-- email của chủ email (như script Gmail). Lỗi thì giãn cách 5, 10, 20, 40, 80 phút… (tối đa 6 giờ); sau 8 lần lỗi
-- thì thôi tự đọc, giảng viên vẫn bấm "Đọc lại" được. Email nhận quá 7 ngày cũng thôi tự đọc.
--
-- Không có dữ liệu sinh viên. Chạy sau 0019. Chạy lại file này lần nữa vẫn an toàn.

alter table mail_items add column if not exists attempts int not null default 0;
alter table mail_items add column if not exists next_try_at timestamptz;
create index if not exists mail_items_retry on mail_items (next_try_at) where status in ('queued', 'error') and body is not null;

-- mail_store như 0019, thêm: lỗi → tăng lượt + hẹn giờ đọc lại; đọc được → xoá hẹn giờ.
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
      values (v_m.user_id, 'task', left('Từ email: ' || coalesce(v_m.subject, ''), 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null,
                          next_try_at = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task', left('Email cần duyệt: ' || coalesce(v_m.subject, ''), 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

-- Email cần đọc lại (chưa đọc xong, còn nội dung, đến giờ hẹn, nhận trong 7 ngày, hộp thư còn bật, chủ là giảng viên).
-- Giữ chỗ 15 phút để 2 lần chạy chồng nhau không đọc trùng.
create or replace function mail_cron_pending(p_secret text, p_limit int default 20)
returns table (id uuid, sender text, subject text, received_at timestamptz, body text)
language plpgsql security definer set search_path = public as $$
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  return query
  with picked as (
    select m.id from mail_items m
    join mail_inboxes b on b.user_id = m.user_id
    join profiles p on p.id = m.user_id and p.role in ('admin', 'lecturer')
    where m.status in ('queued', 'error') and m.body is not null and m.attempts < 8
      and m.created_at > now() - interval '7 days'
      and (m.next_try_at is null or m.next_try_at <= now())
    order by m.next_try_at nulls first, m.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update of m skip locked
  ), held as (
    update mail_items m set next_try_at = now() + interval '15 minutes' from picked where m.id = picked.id
    returning m.id, m.sender, m.subject, m.received_at, m.body
  )
  select held.id, held.sender, held.subject, held.received_at, held.body from held;
end $$;

create or replace function mail_cron_store(p_secret text, p_mail uuid, p_summary text, p_items jsonb, p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select b.token into v_token from mail_items m join mail_inboxes b on b.user_id = m.user_id where m.id = p_mail;
  if v_token is null then return 0; end if; -- hộp thư đã tắt: bỏ qua
  return mail_store(p_mail, p_summary, p_items, p_error, null, v_token);
end $$;

revoke execute on function mail_cron_pending(text, int), mail_cron_store(text, uuid, text, jsonb, text) from public;
grant execute on function mail_cron_pending(text, int), mail_cron_store(text, uuid, text, jsonb, text) to anon, authenticated;

-- Lịch đọc lại email 10 phút / lần (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-mail';
      perform cron.schedule('so-lop-mail', '3,13,23,33,43,53 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/mail/cron',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 300000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch đọc lại email (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;
