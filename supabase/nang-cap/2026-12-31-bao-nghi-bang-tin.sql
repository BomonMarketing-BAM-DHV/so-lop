-- 0057: Báo nghỉ tự đăng lên Bảng tin lớp (31/12/2026, thầy Kiên: "lúc nào báo nghỉ thì tự động gửi lên bảng tin cho các lớp nha").
--
-- Mỗi buổi báo nghỉ (session_moves.kind = 'nghi', mọi đường: tự nhập, AI, Thời khoá biểu) có đúng 1 tin trên bảng tin của lớp đó
-- (class_posts.move_id, duy nhất). Tin tự cập nhật khi xếp / đổi / bỏ lịch bù, tự gỡ khi huỷ báo nghỉ (xoá dòng session_moves).
-- Xưng hô theo giảng viên chủ lớp (user_prefs.layout.xungHo + tenGoi, Cài đặt → Xưng hô): "Thầy Kiên", "Cô Linh"; chưa chọn
-- thì "Giảng viên". KHÔNG ghi lý do nghỉ lên bảng tin (lý do có thể là việc riêng, chỉ giảng viên xem ở Lịch nghỉ / bù).
-- Đổi phòng / đổi giờ không đăng (thầy chỉ yêu cầu báo nghỉ). Các buổi nghỉ đã báo trước file này không đăng lại,
-- trừ khi sau này sửa (vd xếp lịch bù) thì mới có tin. Giảng viên vẫn sửa / ghim / xoá tin như tin thường.
-- Không đổi công thức điểm. app_schema_version() = 57. Chạy lại vẫn an toàn.

alter table class_posts add column if not exists move_id uuid references session_moves(id) on delete cascade;
create unique index if not exists class_posts_move_id_key on class_posts (move_id);

-- "Thứ Hai, 05/01/2027, 07:30–11:00 (tiết 1–4), phòng A.101"
create or replace function move_post_when(p_date date, p_start time, p_end time, p_pf smallint, p_pt smallint, p_room text) returns text
language sql immutable set search_path = public, extensions, pg_temp as $$
  select (array['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'])[extract(dow from p_date)::int + 1]
         || ', ' || to_char(p_date, 'DD/MM/YYYY')
         || case when p_start is not null then ', ' || to_char(p_start, 'HH24:MI') || coalesce('–' || to_char(p_end, 'HH24:MI'), '') else '' end
         || case when p_pf is not null then case when p_start is not null then ' (' else ', ' end
                 || 'tiết ' || p_pf || coalesce('–' || p_pt, '') || case when p_start is not null then ')' else '' end else '' end
         || coalesce(', phòng ' || nullif(btrim(p_room), ''), '')
$$;

-- Viết / sửa / gỡ tin của 1 dòng báo nghỉ.
create or replace function sync_move_post(p_move uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  r record;
  v_who text;
  v_low text;
  v_body text;
begin
  select m.id, m.kind, m.class_id, m.orig_date, m.created_by,
         coalesce(m.orig_start_time, cs.start_time) o_st, coalesce(m.orig_end_time, cs.end_time) o_et,
         coalesce(m.orig_period_from, cs.period_from) o_pf, coalesce(m.orig_period_to, cs.period_to) o_pt, coalesce(m.orig_room, cs.room) o_room,
         s.no, s.date n_date, coalesce(s.start_time, cs.start_time) n_st, coalesce(s.end_time, cs.end_time) n_et,
         coalesce(s.period_from, cs.period_from) n_pf, coalesce(s.period_to, cs.period_to) n_pt, coalesce(s.room, cs.room) n_room,
         c.section_code, co.name course_name, se.teacher_id, up.layout
    into r
  from session_moves m join sessions s on s.id = m.session_id join classes c on c.id = m.class_id
  join semesters se on se.id = c.semester_id left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  left join user_prefs up on up.user_id = se.teacher_id
  where m.id = p_move;
  if not found or r.kind <> 'nghi' or r.orig_date is null then
    delete from class_posts where move_id = p_move;
    return;
  end if;

  v_who := case r.layout->>'xungHo' when 'thay' then 'Thầy' when 'co' then 'Cô' else null end;
  v_who := case when v_who is null then 'Giảng viên'
                else v_who || coalesce(' ' || nullif(btrim(r.layout->>'tenGoi'), ''), '') end;
  v_low := case when v_who = 'Giảng viên' then 'giảng viên' else lower(left(v_who, 1)) || substr(v_who, 2) end;

  v_body := '📢 Lớp ' || r.section_code || coalesce(' – ' || r.course_name, '') || E'\n'
         || v_who || ' báo nghỉ buổi ' || r.no || ': '
         || move_post_when(r.orig_date, r.o_st, r.o_et, r.o_pf, r.o_pt, r.o_room) || '.' || E'\n'
         || case when r.n_date is not null and r.n_date <> r.orig_date
                 then 'Lịch dạy bù: ' || move_post_when(r.n_date, r.n_st, r.n_et, r.n_pf, r.n_pt, r.n_room) || '.'
                 else 'Lịch dạy bù ' || v_low || ' sẽ báo sau.' end;

  if exists (select 1 from class_posts where move_id = p_move) then
    -- Nội dung đổi (vd vừa xếp lịch bù) thì đưa tin lên đầu bảng tin
    update class_posts set body = v_body, created_at = now() where move_id = p_move and body is distinct from v_body;
  else
    insert into class_posts (class_id, body, created_by, move_id) values (r.class_id, v_body, coalesce(r.created_by, r.teacher_id), p_move);
  end if;
end $$;
revoke execute on function sync_move_post(uuid) from public, anon, authenticated;

create or replace function session_moves_post() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform sync_move_post(new.id);
  return null;
end $$;
revoke execute on function session_moves_post() from public, anon, authenticated;
drop trigger if exists session_moves_post on session_moves;
create trigger session_moves_post after insert or update on session_moves for each row execute function session_moves_post();

-- Đổi ngày / giờ / phòng của buổi (xếp bù, bỏ lịch bù) → sửa tin của buổi đó.
create or replace function sessions_move_post() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid;
begin
  select id into v_id from session_moves where session_id = new.id and kind = 'nghi';
  if v_id is not null then perform sync_move_post(v_id); end if;
  return null;
end $$;
revoke execute on function sessions_move_post() from public, anon, authenticated;
drop trigger if exists sessions_move_post on sessions;
create trigger sessions_move_post after update of date, start_time, end_time, period_from, period_to, room on sessions
  for each row when (old.date is distinct from new.date or old.start_time is distinct from new.start_time
    or old.end_time is distinct from new.end_time or old.period_from is distinct from new.period_from
    or old.period_to is distinct from new.period_to or old.room is distinct from new.room)
  execute function sessions_move_post();

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 57 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
