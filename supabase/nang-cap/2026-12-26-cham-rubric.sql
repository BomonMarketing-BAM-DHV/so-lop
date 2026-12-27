-- 0047: Chấm theo tiêu chí (rubric) + chấm lần lượt từng bài (26/12/2026, tự đề xuất cho thầy Kiên: chấm tiểu luận,
-- thuyết trình, báo cáo thực tập theo tiêu chí mà không phải cộng tay).
--
-- assignments.rubric jsonb (null = không dùng rubric):
--   {criteria: [{id, name, max, desc?}] (1–20 tiêu chí, max > 0), levels: [{label, pct}] (mức chấm nhanh, 0–100%),
--    comments: [text] (nhận xét mẫu bấm để chèn), show: bool (sinh viên thấy tiêu chí khi xem bài)}.
--   Tổng max có thể là 10 (thang 10) hay 100 (vd báo cáo thực tập theo CLO); điểm bài = tổng điểm tiêu chí × 10 / tổng max,
--   app ghi vào submissions.score như nhập tay → công thức điểm KHÔNG đổi.
-- submissions.rubric_marks jsonb: {<id tiêu chí>: điểm} của lần chấm gần nhất (để mở lại sửa, sinh viên xem chi tiết
--   khi lớp cho xem điểm). Quyền đọc / ghi theo chính sách submissions sẵn có (giảng viên chủ lớp ghi, sinh viên chỉ đọc
--   bài của mình).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột). app_schema_version() = 47. Chạy lại vẫn an toàn.

alter table assignments add column if not exists rubric jsonb;
alter table assignments drop constraint if exists assignments_rubric_valid;
alter table assignments add constraint assignments_rubric_valid check (
  rubric is null or (
    jsonb_typeof(rubric) = 'object'
    and jsonb_typeof(rubric -> 'criteria') = 'array'
    and jsonb_array_length(rubric -> 'criteria') between 1 and 20
    and octet_length(rubric::text) <= 20000
  )
);

alter table submissions add column if not exists rubric_marks jsonb;
alter table submissions drop constraint if exists submissions_rubric_marks_valid;
alter table submissions add constraint submissions_rubric_marks_valid check (
  rubric_marks is null or (jsonb_typeof(rubric_marks) = 'object' and octet_length(rubric_marks::text) <= 4000)
);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 47 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
