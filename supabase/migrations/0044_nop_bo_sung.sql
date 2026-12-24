-- 0044: Nộp bổ sung (24/12/2026, thầy Kiên yêu cầu; 0043 là lịch nghỉ / bù ở PR #87).
-- Sinh viên đã nộp bài dạng file có thể thêm file vào bài đã nộp, giữ nguyên các file cũ:
--   append_submission(bài, files)   files = [{path, name, size, type, store}] như submit_assignment.
-- Luật:
--   - Chỉ bài 'file' đã công bố, đã có bài nộp (bấm Nộp bài trước). Bài nhóm: thêm cho cả nhóm.
--   - Đường dẫn file kiểm như submit_assignment (đúng thư mục bài, mang MSSV người nộp, không vượt dung lượng).
--   - Hết hạn mà bài không cho nộp trễ thì khoá, như nộp lại.
--   - Không đổi submitted_at / submit_count, nên không tính lại trễ hạn cho cả bài.
--     Mỗi file thêm vào ghi "added_at" để giảng viên thấy file nào bổ sung lúc nào (sau hạn thì hiện là trễ).
--   - Mỗi lần thêm tối đa max_files file; cả bài tối đa 20 file.
-- Chỉ thêm 1 hàm; không đổi bảng, công thức điểm hay app_schema_version(). Chạy lại vẫn an toàn.

create or replace function append_submission(p_assignment uuid, p_files jsonb)
returns table (files_total int, appended_at timestamptz)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a record; v_me uuid; v_group uuid; v_now timestamptz := now(); v_code text; v_prefix text; f jsonb;
  v_old jsonb; v_add jsonb := '[]'::jsonb; v_total int;
begin
  select * into a from assignments where id = p_assignment;
  if a.id is null or not a.published then raise exception 'Không tìm thấy bài tập'; end if;
  if a.mode <> 'file' then raise exception 'Chỉ bài nộp file mới nộp bổ sung được'; end if;
  select e.id, case a.kind when 'group_mid' then e.tt_group_id when 'group_final' then e.ck_group_id end, st.student_code
    into v_me, v_group, v_code
  from enrollments e join students st on st.id = e.student_id
  where e.class_id = a.class_id and e.student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if a.kind <> 'individual' and v_group is null then raise exception 'Bạn chưa có nhóm cho bài này'; end if;
  if a.due_at is not null and v_now > a.due_at and not a.allow_late then raise exception 'Đã quá hạn nộp'; end if;

  select s.files into v_old from submissions s
  where s.assignment_id = a.id and s.enrollment_id = v_me and s.submitted;
  if not found then raise exception 'Bạn chưa nộp bài này. Bấm Nộp bài trước'; end if;

  if p_files is null or jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) = 0 then
    raise exception 'Chưa có file nào';
  end if;
  if jsonb_array_length(p_files) > a.max_files then raise exception 'Mỗi lần thêm tối đa % file', a.max_files; end if;
  v_prefix := (select c.semester_id::text from classes c where c.id = a.class_id) || '/' || a.class_id || '/' || a.id || '/' || v_code || '_';
  for f in select * from jsonb_array_elements(p_files) loop
    if not starts_with(coalesce(f->>'path', ''), v_prefix)
       or position('/' in substr(f->>'path', length(v_prefix) + 1)) > 0
       or length(f->>'path') = length(v_prefix)
       or coalesce((f->>'size')::bigint, 0) > a.max_file_mb::bigint * 1048576 then
      raise exception 'File không hợp lệ: %', coalesce(f->>'name', f->>'path');
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(v_old, '[]'::jsonb)) o where o->>'path' = f->>'path') then
      raise exception 'File đã có trong bài nộp: %', coalesce(f->>'name', f->>'path');
    end if;
    v_add := v_add || jsonb_build_array(f || jsonb_build_object('added_at', v_now));
  end loop;
  v_total := jsonb_array_length(coalesce(v_old, '[]'::jsonb)) + jsonb_array_length(v_add);
  if v_total > 20 then raise exception 'Bài nộp tối đa 20 file'; end if;

  update submissions s
     set files = coalesce(s.files, '[]'::jsonb) || v_add, checked_at = v_now
   where s.assignment_id = a.id
     and s.enrollment_id in (
       select e.id from enrollments e
       where e.class_id = a.class_id
         and (e.id = v_me or (a.kind = 'group_mid' and e.tt_group_id = v_group) or (a.kind = 'group_final' and e.ck_group_id = v_group)));

  return query select v_total, v_now;
end $$;
revoke execute on function append_submission(uuid, jsonb) from public, anon;
grant execute on function append_submission(uuid, jsonb) to authenticated;
