-- 0024: Chính sách RLS chạy nhanh hơn (tối ưu 14/12/2026, theo cảnh báo "Auth RLS Initialization Plan" của Supabase).
--
-- Trong chính sách RLS, auth.uid() và các hàm không tham số (is_teacher(), is_admin(), my_student_id(),
-- can_edit_grade_rules()) bị tính lại cho TỪNG dòng. Bọc thành (select …) thì Postgres tính một lần cho cả câu truy vấn.
-- Kết quả lọc y hệt, chỉ nhanh hơn khi bảng nhiều dòng (danh sách lớp, điểm danh, thông báo…).
--
-- Cách làm: duyệt mọi chính sách trong schema public, viết lại biểu thức USING / WITH CHECK bằng ALTER POLICY
-- (không xoá chính sách, không đổi dữ liệu). Chỗ nào đã bọc (select …) thì giữ nguyên.
-- Chạy lại file này lần nữa vẫn an toàn (lần sau không còn gì để đổi).

do $do$
declare
  r record;
  q text;
  c text;
  stmt text;
  -- auth.uid() và hàm không tham số, chưa đứng sau "select "
  pat constant text := '(?<![Ss][Ee][Ll][Ee][Cc][Tt] )(\m(auth\.uid|is_teacher|is_admin|my_student_id|can_edit_grade_rules)\(\))';
begin
  for r in
    select tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
  loop
    q := case when r.qual is null then null else regexp_replace(r.qual, pat, '(select \1)', 'g') end;
    c := case when r.with_check is null then null else regexp_replace(r.with_check, pat, '(select \1)', 'g') end;
    if q is not distinct from r.qual and c is not distinct from r.with_check then
      continue;
    end if;
    stmt := format('alter policy %I on public.%I', r.policyname, r.tablename);
    if q is not null and r.cmd <> 'INSERT' then
      stmt := stmt || format(' using (%s)', q);
    end if;
    if c is not null and r.cmd not in ('SELECT', 'DELETE') then
      stmt := stmt || format(' with check (%s)', c);
    end if;
    execute stmt;
  end loop;
end $do$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 24 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
