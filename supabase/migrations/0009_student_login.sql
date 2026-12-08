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
