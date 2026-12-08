-- Nâng cấp Bước 4 (08/12/2026): chạy MỘT LẦN trên Supabase thật (đã có 0001–0007).
-- = 0008_student_portal.sql + 0009_student_login.sql. Chỉ thêm hàm và chỉ mục, không xoá / sửa dữ liệu.

-- =====================================================================
-- Sổ lớp mini-LMS · 0008_student_portal.sql
-- Cổng sinh viên + xác nhận điểm:
--   link_my_student()          SV đăng ký TRƯỚC khi có tên trong danh sách lớp: gắn MSSV sau.
--   my_classes()               Danh sách lớp của SV (kèm mã/tên môn, học kỳ, cờ Cổng).
--   my_group_members(...)      Thành viên nhóm của chính SV (để chấm % đóng góp).
--   confirm_my_grades(...)     SV xác nhận / khiếu nại điểm (khi lớp bật portal.confirm).
-- Chạy sau 0007. Bọc trong giao dịch: lỗi giữa chừng thì không thay đổi gì.
-- =====================================================================
begin;

-- SV đăng ký trước khi giảng viên nhập danh sách: lúc đó chưa gắn được MSSV.
-- Hàm này gắn lại theo email của tài khoản (email trường ưu tiên). Trả về MSSV hoặc NULL.
create or replace function link_my_student() returns text
language plpgsql security definer set search_path = public as $$
declare v_role text; v_code text; v_email text;
begin
  select role, student_code, lower(coalesce(email, '')) into v_role, v_code, v_email
  from profiles where id = auth.uid();
  if v_role is distinct from 'student' then return null; end if;
  if v_code is not null then return v_code; end if;
  if v_email = '' then return null; end if;

  select st.student_code into v_code from students st
  where (lower(st.school_email) = v_email or lower(st.email) = v_email)
    and not exists (select 1 from profiles p where p.student_code = st.student_code)
  order by (lower(st.school_email) = v_email) desc nulls last
  limit 1;
  if v_code is null then return null; end if;

  update profiles set student_code = v_code where id = auth.uid();
  return v_code;
end $$;

-- Lớp của SV đang đăng nhập (SV không đọc được bảng courses / semesters trực tiếp).
create or replace function my_classes()
returns table (class_id uuid, semester_id uuid, enrollment_id uuid, section_code text, label text, school text,
               course_code text, course_name text, semester_code text, lecturer text, portal jsonb,
               session_total smallint, tt_group_id uuid, ck_group_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.semester_id, e.id, c.section_code, c.label, c.school,
         co.code, co.name, s.code, p.full_name, c.portal,
         c.session_total, e.tt_group_id, e.ck_group_id
  from enrollments e
  join classes c on c.id = e.class_id
  join courses co on co.id = c.course_id
  join semesters s on s.id = c.semester_id
  left join profiles p on p.id = s.teacher_id
  where e.student_id = my_student_id()
  order by s.start_date desc nulls last, s.code desc, co.code, c.section_code
$$;

-- Thành viên nhóm (TT hoặc CK) của chính SV trong một lớp.
create or replace function my_group_members(p_class uuid, p_kind group_kind)
returns table (group_id uuid, group_name text, topic text, enrollment_id uuid,
               student_code text, full_name text, is_me boolean, is_leader boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select e.id, case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end as g
    from enrollments e where e.class_id = p_class and e.student_id = my_student_id()
  )
  select g.id, g.name, g.topic, e.id, st.student_code, st.full_name,
         e.id = me.id, e.id = g.leader_id
  from me
  join class_groups g on g.id = me.g
  join enrollments e on e.class_id = p_class
                    and (case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = me.g
  join students st on st.id = e.student_id
  order by st.student_code
$$;

-- SV xác nhận điểm (confirmed) hoặc khiếu nại (disputed, bắt buộc ghi lý do).
-- Lưu ảnh chụp GK/CK lúc gửi để giảng viên đối chiếu. Gửi lại = ghi đè, tăng số lần gửi.
create or replace function confirm_my_grades(p_class uuid, p_status text, p_comment text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_portal jsonb; v_me uuid; v_gk numeric; v_ck numeric;
begin
  if p_status not in ('confirmed', 'disputed') then raise exception 'Trạng thái không hợp lệ'; end if;
  select portal into v_portal from classes where id = p_class;
  if not coalesce((v_portal->>'confirm')::boolean, false) or not coalesce((v_portal->>'show_grades')::boolean, false) then
    raise exception 'Lớp chưa mở xác nhận điểm';
  end if;
  select id into v_me from enrollments where class_id = p_class and student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if p_status = 'disputed' and coalesce(trim(p_comment), '') = '' then
    raise exception 'Hãy ghi rõ điểm nào chưa đúng và lý do';
  end if;
  select gk, ck into v_gk, v_ck from v_grades_all where enrollment_id = v_me;

  insert into grade_confirmations (enrollment_id, status, gk_snapshot, ck_snapshot, student_comment, submitted_at, submit_count)
  values (v_me, p_status, v_gk, v_ck, nullif(trim(p_comment), ''), now(), 1)
  on conflict (enrollment_id) do update
    set status = excluded.status, gk_snapshot = excluded.gk_snapshot, ck_snapshot = excluded.ck_snapshot,
        student_comment = excluded.student_comment, submitted_at = excluded.submitted_at,
        submit_count = grade_confirmations.submit_count + 1;
  return p_status;
end $$;

revoke execute on function link_my_student(), my_classes(), my_group_members(uuid, group_kind),
  confirm_my_grades(uuid, text, text) from public, anon;
grant execute on function link_my_student(), my_classes(), my_group_members(uuid, group_kind),
  confirm_my_grades(uuid, text, text) to authenticated;

-- Chỉ mục cho tab Điểm danh / Đơn từ của giảng viên
create index if not exists attendance_session on attendance (session_id);
create index if not exists requests_class_created on requests (class_id, created_at desc);

commit;

-- =====================================================================
-- Sổ lớp mini-LMS · 0009_student_login.sql
-- Sinh viên đăng nhập bằng MSSV + mật khẩu, KHÔNG dùng email (thầy chốt 08/12/2026).
--   activate_student(mssv, họ tên, mật khẩu)  Kích hoạt lần đầu: MSSV + họ tên phải khớp
--       danh sách lớp. Tạo tài khoản đăng nhập nội bộ <mssv>@sv.solop.invalid (địa chỉ
--       không có thật, không gửi thư nào), đã xác nhận sẵn.
--   reset_student_login(enrollment)            Giảng viên xoá tài khoản đăng nhập của một
--       SV trong lớp mình (quên mật khẩu / bị người khác kích hoạt nhầm). Bài nộp, điểm,
--       điểm danh gắn với danh sách lớp nên không mất. SV kích hoạt lại.
--   class_portal_accounts(class)               SV nào trong lớp đã kích hoạt.
-- Chạy sau 0008. Bọc trong giao dịch.
-- =====================================================================
begin;

create or replace function norm_name(t text) returns text
language sql immutable as $$
  select lower(regexp_replace(trim(normalize(coalesce(t, ''), NFC)), '\s+', ' ', 'g'))
$$;

create or replace function student_login_email(p_code text) returns text
language sql immutable as $$
  select lower(p_code) || '@sv.solop.invalid'
$$;

create or replace function activate_student(p_mssv text, p_name text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_code text := upper(regexp_replace(coalesce(p_mssv, ''), '\s', '', 'g'));
        v_student record; v_email text; v_uid uuid := gen_random_uuid();
begin
  if length(coalesce(p_password, '')) < 6 then raise exception 'Mật khẩu cần ít nhất 6 ký tự'; end if;
  if not exists (select 1 from profiles where role = 'admin') then raise exception 'Hệ thống chưa sẵn sàng'; end if;

  select st.id, st.student_code, st.full_name into v_student
  from students st
  where st.student_code = v_code and norm_name(st.full_name) = norm_name(p_name)
    and exists (select 1 from enrollments e where e.student_id = st.id);
  if v_student.id is null then
    raise exception 'MSSV hoặc họ tên không khớp danh sách lớp. Gõ đúng họ tên có dấu như trong danh sách.';
  end if;

  v_email := student_login_email(v_code);
  if exists (select 1 from profiles where student_code = v_code) or exists (select 1 from auth.users where email = v_email) then
    raise exception 'MSSV này đã kích hoạt. Hãy đăng nhập; quên mật khẩu thì nhờ giảng viên bấm “Đặt lại”.';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
          crypt(p_password, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_student.full_name),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), v_uid, v_uid::text, 'email',
          jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now(), now());

  -- handle_new_user đã tạo hồ sơ student; gắn MSSV
  update profiles set student_code = v_code, full_name = v_student.full_name where id = v_uid and role = 'student';
  return v_email;
end $$;

create or replace function reset_student_login(p_enrollment uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_code text; v_n int;
begin
  select e.class_id, st.student_code into v_class, v_code
  from enrollments e join students st on st.id = e.student_id where e.id = p_enrollment;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với sinh viên này'; end if;
  delete from auth.users u using profiles p
  where p.id = u.id and p.role = 'student' and p.student_code = v_code;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function class_portal_accounts(p_class uuid)
returns table (enrollment_id uuid, activated boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  return query
  select e.id, exists (select 1 from profiles p where p.student_code = st.student_code and p.role = 'student')
  from enrollments e join students st on st.id = e.student_id where e.class_id = p_class;
end $$;

revoke execute on function activate_student(text, text, text), reset_student_login(uuid), class_portal_accounts(uuid) from public;
grant execute on function activate_student(text, text, text) to anon, authenticated;
grant execute on function reset_student_login(uuid), class_portal_accounts(uuid) to authenticated;
revoke execute on function reset_student_login(uuid), class_portal_accounts(uuid) from anon;

commit;
