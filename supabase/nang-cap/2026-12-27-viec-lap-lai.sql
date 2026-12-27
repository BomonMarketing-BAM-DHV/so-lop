-- 0048: Việc lặp lại cho "Việc của tôi" (27/12/2026, thầy Kiên yêu cầu: thẻ việc thiếu nút sửa, lặp lại…).
--
-- my_items.repeat jsonb (null = không lặp): {freq: 'day' | 'weekday' | 'week' | 'month', every: 1–99, until?: 'yyyy-mm-dd'}.
--   'weekday' = mỗi ngày làm việc (T2–T6). Chỉ việc (kind = 'task') có hạn mới lặp được.
-- Trigger my_items_repeat_next: khi một việc lặp được tick xong (done_at từ null → có giá trị), database tự tạo việc kỳ sau:
--   chép tên, ghi chú, địa điểm / link, mức độ, danh mục, cờ báo cáo, cách lặp; hạn = hạn cũ + chu kỳ (giữ giờ theo giờ VN),
--   nếu vẫn ở quá khứ thì cộng tiếp tới khi sau lúc tick; quá ngày `until` thì thôi. Đã có việc cùng tên, cùng hạn chưa xong
--   (tick rồi bỏ tick rồi tick lại) thì không tạo trùng. Chạy bằng quyền người tick (RLS my_items_own vẫn áp).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột + trigger). app_schema_version() = 48. Chạy lại vẫn an toàn.

alter table my_items add column if not exists repeat jsonb;
alter table my_items drop constraint if exists my_items_repeat_valid;
alter table my_items add constraint my_items_repeat_valid check (
  repeat is null or (
    jsonb_typeof(repeat) = 'object'
    and repeat ->> 'freq' in ('day', 'weekday', 'week', 'month')
    and coalesce((repeat ->> 'every')::int, 1) between 1 and 99
    and (repeat ->> 'until' is null or (repeat ->> 'until') ~ '^\d{4}-\d{2}-\d{2}$')
  )
);

create or replace function my_items_next_due(p_due timestamptz, p_repeat jsonb, p_after timestamptz) returns timestamptz
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare
  v_local timestamp := p_due at time zone 'Asia/Ho_Chi_Minh';
  v_every int := greatest(1, least(99, coalesce((p_repeat ->> 'every')::int, 1)));
  v_freq text := p_repeat ->> 'freq';
  v_i int := 0;
begin
  if p_due is null or v_freq is null then return null; end if;
  loop
    v_i := v_i + 1;
    if v_freq = 'day' then v_local := v_local + make_interval(days => v_every);
    elsif v_freq = 'week' then v_local := v_local + make_interval(weeks => v_every);
    elsif v_freq = 'month' then v_local := v_local + make_interval(months => v_every);
    elsif v_freq = 'weekday' then
      v_local := v_local + interval '1 day';
      while extract(isodow from v_local) > 5 loop v_local := v_local + interval '1 day'; end loop;
    else return null;
    end if;
    exit when (v_local at time zone 'Asia/Ho_Chi_Minh') > coalesce(p_after, '-infinity'::timestamptz) or v_i >= 1000;
  end loop;
  return v_local at time zone 'Asia/Ho_Chi_Minh';
end $$;
revoke execute on function my_items_next_due(timestamptz, jsonb, timestamptz) from public, anon;
grant execute on function my_items_next_due(timestamptz, jsonb, timestamptz) to authenticated;

create or replace function my_items_repeat_next() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare
  v_next timestamptz;
  v_until date;
begin
  if new.kind <> 'task' or new.repeat is null or new.starts_at is null or old.done_at is not null or new.done_at is null then
    return null;
  end if;
  v_next := my_items_next_due(new.starts_at, new.repeat, greatest(new.done_at, new.starts_at));
  if v_next is null then return null; end if;
  v_until := nullif(new.repeat ->> 'until', '')::date;
  if v_until is not null and (v_next at time zone 'Asia/Ho_Chi_Minh')::date > v_until then return null; end if;
  if exists (select 1 from my_items m where m.user_id = new.user_id and m.kind = 'task' and m.title = new.title
             and m.starts_at = v_next and m.done_at is null) then
    return null;
  end if;
  insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, type_id, in_report, repeat)
  values (new.user_id, 'task', new.title, new.notes, v_next,
          case when new.ends_at is null then null else v_next + (new.ends_at - new.starts_at) end,
          new.all_day, new.location, new.priority, 'manual', new.type_id, new.in_report, new.repeat);
  return null;
end $$;
drop trigger if exists my_items_repeat_next on my_items;
create trigger my_items_repeat_next after update of done_at, status on my_items for each row execute function my_items_repeat_next();
revoke execute on function my_items_repeat_next() from public, anon, authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 48 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
