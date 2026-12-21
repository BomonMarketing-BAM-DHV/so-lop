-- 0036: Giảng viên tạo sẵn tài khoản Cổng sinh viên cho cả lớp (21/12/2026, thầy Kiên chọn):
-- đăng nhập bằng MSSV, mật khẩu ban đầu cũng là MSSV, không bắt đổi (sinh viên tự đổi được trong Cổng).
--
-- create_class_portal_accounts(class) → số tài khoản vừa tạo
--   Chỉ chủ lớp. Chỉ THÊM tài khoản cho MSSV chưa có tài khoản; MSSV đã tự kích hoạt (hoặc đã tạo ở lớp khác) giữ nguyên
--   mật khẩu. Không sửa, không xoá dữ liệu cũ. Mật khẩu = MSSV viết như trong danh sách (đã bỏ khoảng trắng, chữ in hoa).
--   Rủi ro đã nói với thầy: ai biết MSSV là vào được tài khoản đó cho tới khi sinh viên tự đổi mật khẩu.
-- app_schema_version() = 36. Cần chạy sau 0035. Chạy lại vẫn an toàn.

create or replace function create_class_portal_accounts(p_class uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_st record; v_uid uuid; v_email text; v_n int := 0;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  for v_st in
    select distinct st.student_code as code, st.full_name
    from enrollments e join students st on st.id = e.student_id
    where e.class_id = p_class and coalesce(st.student_code, '') <> ''
  loop
    v_email := student_login_email(v_st.code);
    continue when exists (select 1 from profiles where student_code = v_st.code and role = 'student')
               or exists (select 1 from auth.users where email = v_email);
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            crypt(v_st.code, gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_st.full_name),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
    values (gen_random_uuid(), v_uid, v_uid::text, 'email',
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now(), null);
    update profiles set student_code = v_st.code, full_name = v_st.full_name where id = v_uid and role = 'student';
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function create_class_portal_accounts(uuid) from public, anon;
grant execute on function create_class_portal_accounts(uuid) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 36 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
