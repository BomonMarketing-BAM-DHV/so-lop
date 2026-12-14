# Bấm thử bằng Playwright (chỉ trên Supabase LOCAL)

Các script ở đây tạo tài khoản giả `@example.com` và dữ liệu mẫu, nên **chỉ chạy trên Supabase local**,
không bao giờ trỏ vào project thật (script tự dừng nếu địa chỉ Supabase không phải 127.0.0.1 / localhost).

1. Bật Docker, rồi ở một thư mục có `supabase/config.toml` (vd `npx supabase init`), chép các migration:
   `cp ../supabase/migrations/*.sql <thư mục>/supabase/migrations/` (đổi tên thành dạng `20261208000001_ten.sql`),
   rồi `npx supabase start` và `npx supabase db reset`.
2. Build và chạy app trỏ vào Supabase local:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<khoá publishable local> npm run build
   npx next start -p 3000
   ```
3. Chạy script (cần Playwright + Chromium):
   ```bash
   SUPABASE_KEY=<khoá publishable local> node e2e/smoke-dot-cai-tien.cjs
   ```
   Thử tính năng AI mà không tốn lượt Gemini thật: chạy `node e2e/gemini-mock.cjs` (Gemini giả, cổng 54400),
   khởi động app với `GEMINI_API_KEY=gia GEMINI_API_BASE=http://127.0.0.1:54400/models npx next start -p 3000`,
   chạy `smoke-dot-cai-tien.cjs` trước rồi `node e2e/smoke-ai.cjs`, `node e2e/smoke-ai-dau-ky.cjs`, `node e2e/smoke-hoan-thien.cjs`, `node e2e/smoke-lich-mail.cjs` (theo đúng thứ tự, sau một lần `db reset`).
   Ảnh chụp và file Excel tải về nằm ở `e2e/out/` (không commit).

Chạy lại từ đầu: `npx supabase db reset`.

| Script | Kiểm tra |
| --- | --- |
| `smoke-dot-cai-tien.cjs` | Đợt cải tiến 11/12/2026: hạn nộp điểm (lớp + phân công bộ môn + việc "Nộp điểm cuối kỳ"), ô Hôm nay, xuất cả lớp ra Excel 6 trang, tạo lớp từ phân công, chia sẻ lịch dạy bộ môn, trang 404, điểm danh 1 chạm trên iPhone. |
| `smoke-ai.cjs` | AI (Gemini giả): bật nút khi có khoá, báo nghỉ + dạy bù khác giờ / phòng → xem trước → lưu → Thời khoá biểu dùng giờ mới; ảnh giao việc → hộp Thêm việc điền sẵn → lưu đúng hạn giờ VN, ưu tiên, 3 bước. |
| `smoke-ai-dau-ky.cjs` | AI đầu kỳ (Gemini giả): nhập phân công từ file → xem trước, tự ghép GV → lưu (lịch, hình thức thi); tạo hàng loạt lớp của tôi (lịch T2, buổi xếp ngày đúng); đề cương → nội dung buổi + 2 bài tập chưa công bố, hạn theo buổi; soạn thông báo + Chép; tab Buổi học trên iPhone không tràn ngang. |
| `smoke-hoan-thien.cjs` | Hoàn thiện đợt 2: lớp trên iPhone (thông tin gọn, tab cuộn có mũi tên, không tràn ngang), Cài đặt lớp gập từng thẻ, Lên lớp hôm nay (ghi chú buổi, gọi tên ngẫu nhiên không trùng, QR), Bảng tin (đăng, ghim, AI soạn → đăng), Tiến trình đầu / cuối kỳ (tick lưu database), Tiến trình học kỳ, nhập danh sách lớp bằng AI, tiến độ theo giảng viên ở Bộ môn, thẻ Web Push ở Quản trị, Cổng SV (Bảng tin, Lịch học), `/api/push/run` từ chối mã sai. |
| `smoke-lich-mail.cjs` | Lịch + email tự động (0019): `/api/mail/inbound` (mã sai, email công việc → việc + lịch họp, quảng cáo bỏ qua, lời mời .ics, gửi trùng), trang Việc của tôi (tick xong, thêm tay, Đọc email (AI) → xem trước → lưu mục đã chọn, chờ duyệt → duyệt), script Gmail có mã + nút Chép, Thời khoá biểu hiện lịch từ email, nhắc 24 giờ, Cài đặt → Lịch sự kiện của trường, `/api/calendar/cron` + lịch pg_cron, iPhone không tràn ngang. |
