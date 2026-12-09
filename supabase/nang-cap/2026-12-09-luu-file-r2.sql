-- =====================================================================
-- Sổ lớp mini-LMS · 0013_r2_files.sql
-- Lưu file lớn trên CLOUDFLARE R2 (thầy yêu cầu 09/12/2026) thay cho Supabase Storage (1 GB gói Free).
--   • Trình duyệt tải file THẲNG lên R2 bằng link ký tạm thời (presigned URL) do máy chủ Vercel
--     tạo (/api/files/*); file không đi qua Vercel nên không vướng giới hạn 4,5 MB.
--   • Database chỉ lưu đường dẫn (key), tên gốc, dung lượng, thời gian nộp — như cũ.
--   • Khoá R2 nằm ở biến môi trường Vercel (phía máy chủ). Máy chủ KHÔNG tự quyết quyền: nó gọi
--     r2_check() bằng phiên đăng nhập của người dùng, nên quyền vẫn do database quyết định.
--   • Đường dẫn (key) giữ nguyên dạng cũ:
--       bài nộp    <semester_id>/<class_id>/<assignment_id>/<MSSV>_<tên file>
--       bộ môn     <department_id>/<ngẫu nhiên>_<tên file>
--   • File cũ trên Supabase Storage vẫn mở được: bài nộp ghi "store":"r2" trong từng phần tử
--     submissions.files; tài liệu bộ môn có cột storage = 'supabase' | 'r2'.
-- Chạy sau 0012. Bọc trong giao dịch.
-- =====================================================================
begin;

alter table dept_documents add column storage text not null default 'supabase'
  check (storage in ('supabase', 'r2'));

-- p_action: 'write' (tải lên), 'read' (xem / tải xuống), 'delete'.
-- Trả về số byte tối đa được phép (write) hoặc 0; không có quyền thì báo lỗi.
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

commit;
