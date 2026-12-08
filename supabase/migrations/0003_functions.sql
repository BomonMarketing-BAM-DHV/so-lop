-- =====================================================================
-- Sổ lớp mini-LMS · 0003_functions.sql
-- Hàm nghiệp vụ: tạo lớp, lịch học, gán nhóm, duyệt đơn, % đóng góp (peer review),
-- phiên QR, lớp mẫu để thử. Chạy sau 0002_rls.sql.
-- Hàm "security invoker" (mặc định) chạy theo RLS của người gọi.
-- Hàm "security definer" tự kiểm quyền bằng owns_class / is_my_enrollment.
-- =====================================================================

-- ===== HỌC KỲ & LỚP =====
create or replace function ensure_semester(p_code text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo học kỳ'; end if;
  insert into semesters (teacher_id, code) values (auth.uid(), trim(p_code))
  on conflict (teacher_id, code) do update set code = excluded.code
  returning id into v_id;
  return v_id;
end $$;

-- Lớp mới không chép từ lớp cũ (lớp đầu tiên của một học phần).
create or replace function create_class(
  p_semester uuid, p_course_code text, p_course_name text, p_section_code text,
  p_label text default null, p_school text default null, p_session_total smallint default 15
) returns uuid language plpgsql as $$
declare v_course uuid; v_class uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo lớp'; end if;
  insert into courses (teacher_id, code, name)
  values (auth.uid(), upper(trim(p_course_code)), trim(p_course_name))
  on conflict (teacher_id, code) do update set name = coalesce(nullif(excluded.name, ''), courses.name)
  returning id into v_course;

  insert into classes (semester_id, course_id, section_code, label, school, session_total)
  values (p_semester, v_course, upper(trim(p_section_code)), nullif(trim(p_label), ''),
          nullif(trim(p_school), ''), coalesce(p_session_total, 15))
  returning id into v_class;

  insert into sessions (class_id, no)
  select v_class, g from generate_series(1, coalesce(p_session_total, 15)) g;
  return v_class;
end $$;

-- Đặt ngày cho các buổi theo thứ tự: p_dates[1] → buổi 1, ...
create or replace function set_session_dates(p_class uuid, p_dates date[]) returns void
language plpgsql as $$
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  update sessions s set date = p_dates[s.no]
  where s.class_id = p_class and s.no <= coalesce(array_length(p_dates, 1), 0);
end $$;

-- ===== NHÓM =====
-- Gán SV vào nhóm theo tên ("Nhóm 7" hoặc "7"); tạo nhóm nếu chưa có. Tên rỗng = bỏ nhóm.
create or replace function set_group(p_enrollment uuid, p_kind group_kind, p_name text)
returns uuid language plpgsql as $$
declare v_class uuid; v_name text; v_group uuid;
begin
  select class_id into v_class from enrollments where id = p_enrollment;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với lớp này'; end if;
  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name ~ '^\d+$' then v_name := 'Nhóm ' || v_name::int; end if;

  if v_name is not null then
    insert into class_groups (class_id, kind, name) values (v_class, p_kind, v_name)
    on conflict (class_id, kind, name) do update set name = excluded.name
    returning id into v_group;
  end if;

  if p_kind = 'TT' then update enrollments set tt_group_id = v_group where id = p_enrollment;
  else update enrollments set ck_group_id = v_group where id = p_enrollment; end if;
  return v_group;
end $$;

-- ===== ĐƠN TỪ =====
create or replace function decide_request(p_id uuid, p_status req_status) returns void
language plpgsql as $$
declare v_class uuid;
begin
  select class_id into v_class from requests where id = p_id;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với đơn này'; end if;
  update requests set status = p_status,
         decided_at = case when p_status = 'pending' then null else now() end
  where id = p_id;
end $$;

-- ===== % ĐÓNG GÓP (LEGACY_LOGIC §6) =====
-- avg  = trung bình điểm các bạn KHÁC chấm cho X (không tính tự chấm), làm tròn
-- self = X tự chấm; lead = nhóm trưởng chấm X
-- warn = |self − avg| > lech_pct hoặc |lead − avg| > lech_pct
create or replace function peer_summary(p_group uuid)
returns table (enrollment_id uuid, n_reviews int, avg_pct int, self_pct numeric, lead_pct numeric, warn boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_class uuid; v_kind group_kind; v_leader uuid; v_lech numeric;
begin
  select g.class_id, g.kind, g.leader_id, (c.grading->>'lech_pct')::numeric
    into v_class, v_kind, v_leader, v_lech
  from class_groups g join classes c on c.id = g.class_id where g.id = p_group;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với nhóm này'; end if;

  return query
  with members as (
    select e.id from enrollments e
    where e.class_id = v_class
      and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group
  ), votes as (
    select m.id as target, pr.reviewer_id, (pr.ratings->>m.id::text)::numeric as v
    from members m join peer_reviews pr on pr.group_id = p_group
    where pr.ratings ? m.id::text
  ), agg as (
    select m.id,
      count(v.v) filter (where v.reviewer_id <> m.id)::int                as n,
      round(avg(v.v) filter (where v.reviewer_id <> m.id))::int           as a,
      max(v.v) filter (where v.reviewer_id = m.id)                        as s,
      max(v.v) filter (where v.reviewer_id = v_leader)                    as l
    from members m left join votes v on v.target = m.id
    group by m.id
  )
  select agg.id, agg.n, agg.a, agg.s, agg.l,
         coalesce(abs(agg.s - agg.a) > v_lech, false) or coalesce(abs(agg.l - agg.a) > v_lech, false)
  from agg;
end $$;

-- "Áp %" cho cả nhóm: ghi avg vào tt_pct / ck_pct cho các bạn không bị cảnh báo.
-- Bạn bị cảnh báo: giảng viên chốt tay. Trả về số bạn đã áp.
create or replace function apply_peer_pct(p_group uuid) returns int
language plpgsql as $$
declare v_kind group_kind; v_n int;
begin
  select kind into v_kind from class_groups where id = p_group;
  with s as (select * from peer_summary(p_group) where not warn and avg_pct is not null)
  update enrollments e
     set tt_pct = case when v_kind = 'TT' then least(100, s.avg_pct) else e.tt_pct end,
         ck_pct = case when v_kind = 'CK' then least(100, s.avg_pct) else e.ck_pct end
  from s where e.id = s.enrollment_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- SV gửi % đóng góp cho nhóm của mình (khi lớp mở peer_tt / peer_ck). Gửi lại = ghi đè.
create or replace function submit_peer_review(p_group uuid, p_ratings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_kind group_kind; v_me uuid; v_open boolean;
begin
  select g.class_id, g.kind,
         coalesce((c.portal->>(case when g.kind = 'TT' then 'peer_tt' else 'peer_ck' end))::boolean, false)
    into v_class, v_kind, v_open
  from class_groups g join classes c on c.id = g.class_id where g.id = p_group;
  if not coalesce(v_open, false) then raise exception 'Lớp chưa mở đánh giá'; end if;

  select e.id into v_me from enrollments e
  where e.class_id = v_class and e.student_id = my_student_id()
    and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group;
  if v_me is null then raise exception 'Bạn không thuộc nhóm này'; end if;

  if exists (select 1 from jsonb_each_text(p_ratings) r
             where r.value !~ '^\d+(\.\d+)?$' or r.value::numeric > 100
                or not exists (select 1 from enrollments e where e.id::text = r.key and e.class_id = v_class
                                 and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group)) then
    raise exception 'Điểm đóng góp không hợp lệ';
  end if;

  insert into peer_reviews (group_id, reviewer_id, ratings) values (p_group, v_me, p_ratings)
  on conflict (group_id, reviewer_id) do update set ratings = excluded.ratings, created_at = now();
end $$;

-- ===== ĐIỂM DANH QR (LEGACY_LOGIC §4) =====
-- slot = floor(now_ms / 60000)
-- sig  = base64url(HMAC_SHA256(key = qr_secret, msg = class_id|buổi|slot)), bỏ '=', 16 ký tự đầu
create or replace function qr_sig(p_class uuid, p_no int, p_slot bigint) returns text
language sql stable security definer set search_path = public, extensions as $$
  select left(rtrim(translate(encode(
           hmac(p_class::text || '|' || p_no::text || '|' || p_slot::text, c.qr_secret, 'sha256'),
           'base64'), '+/', '-_'), '='), 16)
  from classes c where c.id = p_class
$$;
revoke execute on function qr_sig(uuid, int, bigint) from public, anon, authenticated;

create or replace function qr_slot() returns bigint language sql stable as $$
  select floor(extract(epoch from clock_timestamp()) * 1000 / 60000)::bigint
$$;

-- Màn chiếu của GV: mã hiện tại + số bạn đã có mặt.
create or replace function qr_token(p_class uuid, p_no int)
returns table (slot bigint, sig text, present int)
language plpgsql security definer set search_path = public as $$
declare v_slot bigint := qr_slot();
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  return query select v_slot, qr_sig(p_class, p_no, v_slot),
    (select count(*)::int from attendance a join sessions s on s.id = a.session_id
     where s.class_id = p_class and s.no = p_no and a.present);
end $$;

-- SV quét QR. Nhận mã của phút hiện tại hoặc phút trước. Không bỏ tick nào đã có.
create or replace function qr_checkin(p_class uuid, p_no int, p_slot bigint, p_sig text) returns int
language plpgsql security definer set search_path = public as $$
declare v_now bigint := qr_slot(); v_session uuid; v_me uuid;
begin
  if not coalesce((select (portal->>'qr')::boolean from classes where id = p_class), false) then
    raise exception 'Lớp chưa bật điểm danh QR';
  end if;
  if p_slot not in (v_now, v_now - 1) or p_sig is distinct from qr_sig(p_class, p_no, p_slot) then
    raise exception 'Mã QR đã hết hạn, hãy quét lại';
  end if;
  select id into v_me from enrollments where class_id = p_class and student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  select id into v_session from sessions where class_id = p_class and no = p_no;
  if v_session is null then raise exception 'Không có buổi %', p_no; end if;

  insert into attendance (session_id, enrollment_id, present, source)
  values (v_session, v_me, true, 'qr')
  on conflict (session_id, enrollment_id) do update
    set present = true,
        source = case when attendance.present then attendance.source else 'qr' end,
        marked_at = case when attendance.present then attendance.marked_at else now() end;
  return (select count(*)::int from attendance where session_id = v_session and present);
end $$;

-- ===== LỚP MẪU (DỮ LIỆU GIẢ) =====
-- Tạo một lớp có sẵn sinh viên giả, điểm danh, nhóm và đơn để thầy bấm thử.
-- Gọi lại thì trả về lớp mẫu đã có.
create or replace function create_demo_class() returns uuid
language plpgsql as $$
declare v_sem uuid; v_class uuid; v_rows jsonb; v_e record; v_i int := 0;
        ho  text[] := array['Nguyễn','Trần','Lê','Phạm','Hoàng','Võ','Đặng','Bùi'];
        dem text[] := array['Văn','Thị','Minh','Ngọc','Gia','Thanh'];
        ten text[] := array['An','Bình','Chi','Dũng','Giang','Hà','Khoa','Linh','My','Nam','Oanh','Phúc'];
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo lớp mẫu'; end if;
  v_sem := ensure_semester('Lớp mẫu (thử)');
  select id into v_class from classes where semester_id = v_sem and section_code = 'DEMO01';
  if v_class is not null then return v_class; end if;

  v_class := create_class(v_sem, 'DEMO', 'Học phần mẫu (dữ liệu giả)', 'DEMO01', 'Lớp mẫu', 'Trường mẫu', 15::smallint);
  perform set_session_dates(v_class,
    array(select (date '2026-09-07' + (g - 1) * 7) from generate_series(1, 15) g));

  select jsonb_agg(jsonb_build_object(
           'mssv', 'DEMO' || lpad(g::text, 4, '0'),
           'ho_ten', ho[1 + g % 8] || ' ' || dem[1 + g % 6] || ' ' || ten[1 + g % 12],
           'email', 'demo' || g || '@example.com'))
    into v_rows from generate_series(1, 24) g;
  perform import_roster(v_class, v_rows);

  -- 11 buổi đã điểm danh; một số bạn vắng
  for v_e in select e.id, row_number() over (order by st.student_code) as rn
             from enrollments e join students st on st.id = e.student_id where e.class_id = v_class loop
    insert into attendance (session_id, enrollment_id, present)
    select s.id, v_e.id, not (s.no = 1 + (v_e.rn * 5) % 11 and v_e.rn % 3 = 0)
                     and not (s.no = 1 + (v_e.rn * 7) % 11 and v_e.rn % 5 = 0)
    from sessions s where s.class_id = v_class and s.no <= 11;

    perform set_group(v_e.id, 'TT', ((v_e.rn - 1) / 4 + 1)::text);
    perform set_group(v_e.id, 'CK', ((v_e.rn - 1) / 4 + 1)::text);
    if v_e.rn % 4 = 0 then
      insert into requests (class_id, enrollment_id, type, for_date, points, reason)
      values (v_class, v_e.id, 'bonus', date '2026-10-05', 2, 'Phát biểu xây dựng bài (mẫu)');
    end if;
    if v_e.rn % 3 = 0 then
      insert into requests (class_id, enrollment_id, type, for_date, reason)
      select v_class, v_e.id, 'leave', s.date, 'Xin phép (mẫu)'
      from sessions s where s.class_id = v_class and s.no = 1 + (v_e.rn * 5) % 11;
    end if;
  end loop;

  update class_groups set score = 6.5 + (substring(name from '\d+')::int % 4) * 0.7
  where class_id = v_class;
  update enrollments set bonus_kk = 0.3 where class_id = v_class
    and id in (select id from enrollments where class_id = v_class order by id limit 3);
  return v_class;
end $$;

-- ===== QUYỀN GỌI HÀM =====
revoke execute on function ensure_semester(text) from public, anon;
revoke execute on function create_class(uuid, text, text, text, text, text, smallint) from public, anon;
revoke execute on function set_session_dates(uuid, date[]) from public, anon;
revoke execute on function set_group(uuid, group_kind, text) from public, anon;
revoke execute on function decide_request(uuid, req_status) from public, anon;
revoke execute on function peer_summary(uuid) from public, anon;
revoke execute on function apply_peer_pct(uuid) from public, anon;
revoke execute on function submit_peer_review(uuid, jsonb) from public, anon;
revoke execute on function qr_token(uuid, int) from public, anon;
revoke execute on function qr_checkin(uuid, int, bigint, text) from public, anon;
revoke execute on function create_demo_class() from public, anon;
grant execute on function ensure_semester(text), create_class(uuid, text, text, text, text, text, smallint),
  set_session_dates(uuid, date[]), set_group(uuid, group_kind, text), decide_request(uuid, req_status),
  peer_summary(uuid), apply_peer_pct(uuid), submit_peer_review(uuid, jsonb), qr_token(uuid, int),
  qr_checkin(uuid, int, bigint, text), create_demo_class() to authenticated;
