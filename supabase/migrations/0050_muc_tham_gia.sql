-- 0050: Hoạt động không cần nộp bài, chấm mức tham gia (28/12/2026, thầy Kiên: tab Bài tập tạo "Bài tập / Hoạt động",
-- có đề bài / tiêu đề hoạt động, chọn "Không cần nộp bài" thì giảng viên chấm mức tham gia từng bạn:
-- Có tham gia (xanh lá), Tích cực (xanh ngọc), Đỉnh (xanh dương)).
--
-- assignments.participation: true = hoạt động chấm mức tham gia (app lưu kèm mode 'offline', không tính điểm).
-- submissions.level: 1 = Có tham gia, 2 = Tích cực, 3 = Đỉnh, null = chưa chấm.
-- Quyền giữ nguyên chính sách cũ của submissions: giảng viên chủ lớp ghi, sinh viên chỉ đọc dòng của mình.
-- Không xoá dữ liệu, không đổi công thức điểm (mức tham gia không thành điểm). app_schema_version() = 50. Chạy lại vẫn an toàn.

alter table assignments add column if not exists participation boolean not null default false;
alter table submissions add column if not exists level smallint;
alter table submissions drop constraint if exists submissions_level_valid;
alter table submissions add constraint submissions_level_valid check (level is null or level between 1 and 3);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 50 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
