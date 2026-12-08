# Sổ lớp mini-LMS — Gói bàn giao (Giai đoạn 1 → 2)

Gói này bàn giao dự án **Sổ lớp mini-LMS** của ThS. Lê Nguyễn Trung Kiên (NCS) sang một phiên Claude khác để triển khai thành web app. Mục tiêu: thay hệ thống Google Sheets + Apps Script hiện tại bằng một ứng dụng Next.js + Supabase có phản hồi dưới 0,5 giây và có nút **"Tạo lớp mới"** theo từng học kỳ.

Ngày đóng gói: 08/12/2026 · Trạng thái: **Giai đoạn 1 xong**. Giai đoạn 2 chưa bắt đầu và chờ thầy duyệt 6 điểm trong `docs/SPEC.md` §7.

## Trong gói có gì

| File | Dành cho | Nội dung |
| --- | --- | --- |
| `CLAUDE.md` | Claude triển khai | Vai trò, stack, quy tắc làm việc, những việc KHÔNG làm, tiêu chí nghiệm thu |
| `COLLAB.md` | Cả hai Claude + thầy | Cách hai phiên Claude phối hợp, ai làm gì, nhật ký bàn giao |
| `docs/SPEC.md` | Claude triển khai | Tính năng, màn hình, kiến trúc, các điểm cần thầy duyệt |
| `docs/LEGACY_LOGIC.md` | Claude triển khai | Logic hệ thống cũ, ghi chính xác: công thức điểm, QR, % đóng góp, quét Drive, đơn từ |
| `supabase/migrations/0001_schema.sql` | Claude triển khai | Schema nháp đã chạy thử. Tính lại đúng điểm thật của một sinh viên lớp MAR42109 (TX 8,0 · GK 8,2 · CK 8,6) |
| `supabase/tests/schema.test.mjs` | Claude triển khai | Chạy thử schema bằng PGlite (không cần Supabase), kiểm ca điểm thật, chặn đơn trùng, `clone_class` |

Tài liệu gốc để thầy đọc và bình luận: "Sổ lớp mini-LMS – Giai đoạn 1: Phân tích & Kiến trúc" (Claude Docs, trong tài khoản của thầy). Nội dung trong gói này là bản đã chốt: đã bỏ tính năng email.

## Bắt đầu (Claude triển khai)

1. Đọc `CLAUDE.md` → `COLLAB.md` → `docs/SPEC.md` → `docs/LEGACY_LOGIC.md`.
2. Hỏi thầy kết quả duyệt 6 điểm ở `docs/SPEC.md` §7. Thầy chưa trả lời thì làm theo cột "Đề xuất".
3. Giai đoạn 2: làm tiếp từ `0001_schema.sql`, gồm RLS, seed và khung Next.js. Các bước cụ thể ở `CLAUDE.md` §5.

## Những gì gói này KHÔNG chứa

- **Dữ liệu sinh viên thật**: không có tên, MSSV hay điểm của sinh viên. Phiên Claude cũ (Claude A) có quyền đọc các Google Sheet của thầy nên sẽ lo việc chuyển dữ liệu và đối chiếu điểm (xem `COLLAB.md`).
- **Khoá bí mật**: không có khoá Supabase, Vercel, webhook nào. Thầy tự tạo và dán vào biến môi trường.
- **Mã Apps Script cũ nguyên văn**: logic đã được chép lại chính xác trong `docs/LEGACY_LOGIC.md`. Nếu cần xem nguyên văn, mã nằm ở dự án Apps Script gắn với sheet "Chiều thứ 2 (QT IMC)" (lớp MAR42107).
