-- 0049: Chỉ tiêu cho danh mục việc (27/12/2026, thầy Kiên: việc NCS phân cấp Nhóm lớn › Hạng mục › Việc con,
-- và chỉ tiêu kiểu "tham gia đủ 8 hội thảo" tick dần từng lần).
--
-- my_item_types.target (1–999, null = không có chỉ tiêu): số việc đã xong cần đạt trong danh mục (tính cả mục con).
-- my_item_types.target_due (date, tuỳ chọn): hạn đạt chỉ tiêu.
-- Phân cấp dùng danh mục nhiều cấp sẵn có (0025 / 0026); tiến độ (%) và "còn thiếu bao nhiêu" do app tính từ my_items.
-- Mỗi lần ghi (vd dự một hội thảo) là một việc đã xong trong danh mục, minh chứng gắn qua Kho minh chứng (0027).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột). app_schema_version() = 49. Chạy lại vẫn an toàn.

alter table my_item_types add column if not exists target int;
alter table my_item_types add column if not exists target_due date;
alter table my_item_types drop constraint if exists my_item_types_target_valid;
alter table my_item_types add constraint my_item_types_target_valid check (target is null or target between 1 and 999);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 49 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
