-- 0053: Sinh viên không xem học liệu môn học (29/12/2026, thầy Kiên: "Không cho svien check học liệu môn học
-- trên sổ lớp. Cho svien check chủ đề thuyết trình thôi").
--
-- Cổng sinh viên đã bỏ mục Học liệu (thay bằng mục Thuyết trình). File này khoá luôn ở database, để không ai
-- gọi thẳng API mà lấy được slide / tài liệu của thư mục môn:
--   my_course_materials(lớp): chỉ giảng viên chủ lớp nhận được danh sách (sinh viên nhận rỗng).
--   course_file_can_read(đường dẫn): người không sở hữu thư mục chỉ đọc được file ĐỀ đính kèm bài tập đã công bố
--     (nhánh assignments giữ nguyên như 0046), không đọc được file slide / tài liệu của thư mục.
-- Bài tập, file đề đính kèm bài tập, nội dung buổi (Lịch học), chủ đề thuyết trình: không đổi.
-- Cần 0046 (chạy sau 0052). Không đổi bảng, không xoá dữ liệu. app_schema_version() = 53. Chạy lại vẫn an toàn.

-- 1. Danh sách học liệu: chỉ giảng viên chủ lớp
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.folder_id = k.library_id
  where k.id = p_class and owns_class(p_class) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;
revoke execute on function my_course_materials(uuid) from public, anon;
grant execute on function my_course_materials(uuid) to authenticated;

-- 2. File của thư mục môn: chủ thư mục đọc mọi file; sinh viên chỉ đọc file đề của bài đã công bố trong lớp mình
create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  f uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if f is null then return false; end if;
  if owns_library(f) then return true; end if;
  return exists (
    select 1 from assignments a
      join classes k on k.id = a.class_id
      join semesters s on s.id = k.semester_id
      join library_folders lf on lf.id = f and lf.teacher_id = s.teacher_id
    where a.published and a.attachments @> ref and in_my_class(k.id));
end $$;
revoke execute on function course_file_can_read(text) from public, anon;
grant execute on function course_file_can_read(text) to authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 53 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
