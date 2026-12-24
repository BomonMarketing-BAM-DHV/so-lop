-- 0043: Lịch nghỉ / bù (24/12/2026, thầy Kiên yêu cầu): mỗi lần báo nghỉ, dạy bù, đổi phòng, đổi giờ (bằng AI hoặc tự nhập)
-- ghi lại trạng thái gốc của buổi để Thời khoá biểu vẽ buổi nghỉ (gạch ngang, không còn hiện lịch trường trùng giờ),
-- và để giảng viên xem, sửa, huỷ ở trang Lịch nghỉ / bù.
--
-- session_moves: 1 dòng / buổi (buổi đổi nhiều lần vẫn giữ trạng thái gốc lần đầu).
--   kind: 'nghi' (nghỉ; sessions.date null = chờ bù, có ngày = đã xếp bù) | 'doi_phong' | 'doi_gio'.
--   Đọc: chủ lớp. Ghi: chỉ qua hàm bên dưới.
--   session_move_apply(buổi, kind, patch jsonb, lý do, nguồn)  sửa buổi (date / room / giờ / tiết / note) + ghi trạng thái gốc
--   session_move_undo(dòng)                                      trả buổi về như cũ, xoá dòng
--   my_session_moves(từ, đến)                                    danh sách (null = tất cả) kèm giờ / phòng gốc và mới
-- Ghi lại các buổi đã báo nghỉ trước khi có file này (ghi chú "Nghỉ dd/mm…" / "Dạy bù cho buổi nghỉ dd/mm").
-- Không đổi bảng cũ, không đổi công thức điểm. app_schema_version() = 43. Chạy lại vẫn an toàn.

create table if not exists session_moves (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references sessions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  kind text not null check (kind in ('nghi', 'doi_phong', 'doi_gio')),
  orig_date date,
  orig_room text,
  orig_start_time time,
  orig_end_time time,
  orig_period_from smallint,
  orig_period_to smallint,
  orig_note text,
  reason text check (reason is null or char_length(reason) <= 300),
  source text not null default 'tay' check (source in ('ai', 'tay')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists session_moves_class_idx on session_moves (class_id);
create index if not exists session_moves_orig_date_idx on session_moves (orig_date);
create index if not exists session_moves_created_by_fk_idx on session_moves (created_by);

alter table session_moves enable row level security;
drop policy if exists session_moves_read on session_moves;
create policy session_moves_read on session_moves for select using (owns_class(class_id));
revoke all on session_moves from anon;
grant select on session_moves to authenticated;

-- Sửa 1 buổi + ghi trạng thái gốc. p_patch chỉ đổi các khoá có mặt: date, room, start_time, end_time,
-- period_from, period_to, note (chuỗi rỗng = null). Đổi ngày mà không kèm giờ → buổi về giờ lịch cố định (trigger 0016).
create or replace function session_move_apply(p_session uuid, p_kind text, p_patch jsonb,
  p_reason text default null, p_source text default 'tay') returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_s sessions%rowtype;
  v_id uuid;
  v_p jsonb := coalesce(p_patch, '{}'::jsonb);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_date date;
  t text;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  select * into v_s from sessions where id = p_session for update;
  if not found or not owns_class(v_s.class_id) then raise exception 'Không có quyền với buổi học này'; end if;
  if p_kind not in ('nghi', 'doi_phong', 'doi_gio') then raise exception 'Loại thay đổi không hợp lệ'; end if;
  if coalesce(p_source, 'tay') not in ('ai', 'tay') then raise exception 'Nguồn không hợp lệ'; end if;
  if char_length(coalesce(v_reason, '')) > 300 then raise exception 'Lý do tối đa 300 ký tự'; end if;
  for t in select jsonb_object_keys(v_p) loop
    if t not in ('date', 'room', 'start_time', 'end_time', 'period_from', 'period_to', 'note') then
      raise exception 'Không sửa được trường %', t;
    end if;
  end loop;
  v_date := nullif(v_p->>'date', '')::date;
  if v_p ? 'date' and v_date is null and p_kind <> 'nghi' then raise exception 'Chỉ buổi nghỉ mới được để trống ngày'; end if;

  insert into session_moves (session_id, class_id, kind, orig_date, orig_room, orig_start_time, orig_end_time,
                             orig_period_from, orig_period_to, orig_note, reason, source, created_by)
  values (v_s.id, v_s.class_id, p_kind, v_s.date, v_s.room, v_s.start_time, v_s.end_time,
          v_s.period_from, v_s.period_to, v_s.note, v_reason, coalesce(p_source, 'tay'), auth.uid())
  on conflict (session_id) do update
    set kind = case when session_moves.kind = 'nghi' or excluded.kind = 'nghi' then 'nghi'
                    when session_moves.kind = 'doi_gio' or excluded.kind = 'doi_gio' then 'doi_gio'
                    else excluded.kind end,
        reason = coalesce(excluded.reason, session_moves.reason),
        source = excluded.source,
        updated_at = now()
  returning id into v_id;

  -- Đổi ngày trước (trigger sessions_clear_override có thể xoá giờ / ghi chú riêng), rồi mới ghi các trường còn lại.
  if v_p ? 'date' then
    update sessions set date = v_date where id = v_s.id;
  end if;
  update sessions set
    room        = case when v_p ? 'room'        then nullif(btrim(v_p->>'room'), '') else room end,
    start_time  = case when v_p ? 'start_time'  then nullif(v_p->>'start_time', '')::time else start_time end,
    end_time    = case when v_p ? 'end_time'    then nullif(v_p->>'end_time', '')::time else end_time end,
    period_from = case when v_p ? 'period_from' then nullif(v_p->>'period_from', '')::smallint else period_from end,
    period_to   = case when v_p ? 'period_to'   then nullif(v_p->>'period_to', '')::smallint else period_to end,
    note        = case when v_p ? 'note'        then nullif(btrim(v_p->>'note'), '') else note end
  where id = v_s.id;
  return v_id;
end $$;
revoke execute on function session_move_apply(uuid, text, jsonb, text, text) from public, anon;
grant execute on function session_move_apply(uuid, text, jsonb, text, text) to authenticated;

-- Huỷ thay đổi: buổi về đúng ngày / phòng / giờ / ghi chú gốc.
create or replace function session_move_undo(p_move uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_m session_moves%rowtype;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  select * into v_m from session_moves where id = p_move for update;
  if not found or not owns_class(v_m.class_id) then raise exception 'Không tìm thấy lịch nghỉ / bù này'; end if;
  update sessions set date = v_m.orig_date where id = v_m.session_id;
  update sessions set room = v_m.orig_room, start_time = v_m.orig_start_time, end_time = v_m.orig_end_time,
         period_from = v_m.orig_period_from, period_to = v_m.orig_period_to, note = v_m.orig_note
  where id = v_m.session_id;
  delete from session_moves where id = v_m.id;
end $$;
revoke execute on function session_move_undo(uuid) from public, anon;
grant execute on function session_move_undo(uuid) to authenticated;

-- Danh sách lịch nghỉ / bù của tôi. Có khoảng ngày thì lấy dòng có ngày gốc hoặc ngày mới (hoặc đang chờ bù) trong khoảng.
create or replace function my_session_moves(p_from date default null, p_to date default null)
returns table (id uuid, session_id uuid, class_id uuid, section_code text, course_name text, session_no smallint,
               kind text, reason text, source text, created_at timestamptz, updated_at timestamptz,
               orig_date date, orig_start_time time, orig_end_time time, orig_period_from smallint, orig_period_to smallint, orig_room text,
               new_date date, new_start_time time, new_end_time time, new_period_from smallint, new_period_to smallint, new_room text,
               note text, attendance_n int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.session_id, m.class_id, c.section_code, co.name, s.no,
         m.kind, m.reason, m.source, m.created_at, m.updated_at,
         m.orig_date, coalesce(m.orig_start_time, cs.start_time), coalesce(m.orig_end_time, cs.end_time),
         coalesce(m.orig_period_from, cs.period_from), coalesce(m.orig_period_to, cs.period_to), coalesce(m.orig_room, cs.room),
         s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         s.note, (select count(*)::int from attendance a where a.session_id = s.id)
  from session_moves m join sessions s on s.id = m.session_id join classes c on c.id = m.class_id
  join semesters se on se.id = c.semester_id left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and se.teacher_id = auth.uid()
    and (p_from is null or m.orig_date between p_from and coalesce(p_to, p_from + 366)
         or s.date between p_from and coalesce(p_to, p_from + 366) or s.date is null)
  order by coalesce(m.orig_date, s.date), c.section_code, s.no
$$;
revoke execute on function my_session_moves(date, date) from public, anon;
grant execute on function my_session_moves(date, date) to authenticated;

-- Ghi lại buổi đã báo nghỉ / bù trước khi có bảng này (ghi chú do "Báo nghỉ / bù (AI)" đặt).
insert into session_moves (session_id, class_id, kind, orig_date, orig_room, source)
select s.id, s.class_id, 'nghi',
       case when d < coalesce(c.start_date, current_date) - 60 then (d + interval '1 year')::date else d end,
       s.room, 'ai'
from sessions s join classes c on c.id = s.class_id,
     lateral (select regexp_match(s.note, '[Nn]ghỉ (\d{2})/(\d{2})') m) r,
     lateral (select make_date(extract(year from coalesce(c.start_date, current_date))::int, r.m[2]::int, r.m[1]::int) d) x
where (s.note like 'Nghỉ %' or s.note like 'Dạy bù%') and r.m is not null
  and r.m[2]::int between 1 and 12 and r.m[1]::int between 1 and 31
  and not exists (select 1 from session_moves sm where sm.session_id = s.id)
on conflict (session_id) do nothing;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 43 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
