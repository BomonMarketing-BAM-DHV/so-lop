-- 0052: Cơ cấu đánh giá của lớp (29/12/2026, thầy Kiên: "check các hình thức thi các môn trong học kỳ này và cập nhật
-- lên thông tin trong môn học"). Hình thức thi cuối kỳ đã có ở classes.exam_form (0016, dùng để tính hạn nộp điểm);
-- cột mới giữ phần còn lại theo ĐCCT: hình thức giữa kỳ, tỷ trọng quá trình / cuối kỳ, thời gian làm bài, điểm cần chốt.
--
-- classes.exam_note: chữ tự do, tối đa 2000 ký tự, hiện ở Cài đặt lớp → "Thi & hạn nộp điểm".
-- Chỉ là ghi chú: KHÔNG đổi công thức điểm (classes.grading giữ nguyên). Quyền theo chính sách cũ của classes
-- (giảng viên chủ lớp đọc / sửa). app_schema_version() = 52. Chạy lại vẫn an toàn.

alter table classes add column if not exists exam_note text;
alter table classes drop constraint if exists classes_exam_note_len;
alter table classes add constraint classes_exam_note_len check (exam_note is null or char_length(exam_note) <= 2000);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 52 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
