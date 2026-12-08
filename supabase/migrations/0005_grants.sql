-- =====================================================================
-- Sổ lớp mini-LMS · 0005_grants.sql
-- Project Supabase mới (từ 2025–2026) KHÔNG tự cấp quyền bảng trong schema public cho
-- vai trò "authenticated" (người đã đăng nhập). Cấp rõ ràng ở đây. Ai được xem / sửa
-- dòng nào vẫn do Row Level Security (0002, 0004) quyết định.
-- Khách chưa đăng nhập (anon) KHÔNG được cấp gì. Chạy lại nhiều lần không sao.
-- =====================================================================
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  semesters, courses, classes, students, class_groups, enrollments, sessions, attendance,
  requests, assignments, submissions, peer_reviews, grade_confirmations, class_schedules
  to authenticated;
grant select, update on profiles to authenticated;
grant select on v_grades, v_submissions to authenticated;

-- Hàm: cấp cho người đã đăng nhập (mỗi hàm tự kiểm quyền bên trong)
grant execute on all functions in schema public to authenticated;

-- Giữ kín: bảng / view / hàm nội bộ
revoke all on lecturer_invites from anon, authenticated;
revoke all on v_grades_all from anon, authenticated;
revoke execute on function qr_sig(uuid, int, bigint) from public, anon, authenticated;
revoke execute on function handle_new_user() from public, anon, authenticated;
