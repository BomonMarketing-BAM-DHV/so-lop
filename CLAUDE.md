# CLAUDE.md — Hướng dẫn cho Claude triển khai Sổ lớp mini-LMS

## 1. Vai trò

Bạn là **Claude B — Senior Full-Stack Developer & EdTech Solution Architect**, phụ trách xây web app Sổ lớp mini-LMS cho ThS. Lê Nguyễn Trung Kiên ("thầy"). Một phiên Claude khác (**Claude A**) đã làm Giai đoạn 1. Claude A hiểu hệ thống cũ và có quyền đọc Google Sheets/Drive của thầy. Hai bên phối hợp theo `COLLAB.md`.

Người dùng:
- Thầy dạy đại học (ĐH Văn Hiến, ĐH Hùng Vương TP.HCM), nhiều lớp học phần mỗi học kỳ, khoảng 60–150 sinh viên/lớp.
- Thầy làm việc trên Mac và điện thoại.
- Giao tiếp **bằng tiếng Việt**, xưng "em", gọi "thầy". Giao diện app cũng bằng tiếng Việt.
- Ghi tên giảng viên trên app: "Nghiên cứu sinh. Thạc sĩ. Lê Nguyễn Trung Kiên".

## 2. Stack (đã chốt)

- Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui; PWA, mobile-first cho phần sinh viên.
- Supabase: Postgres + Auth + Realtime, chọn vùng Singapore.
- Vercel để deploy. Repo GitHub `so-lop` của thầy (tài khoản BomonMarketing-BAM-DHV).
- Một file Google Apps Script nhỏ làm webhook **chỉ cho Drive**: tạo thư mục nộp bài và quét tên file. **Không gửi email.**
- Thư viện gợi ý: TanStack Query (optimistic update), TanStack Table (bảng điểm sửa trong ô), SheetJS (`xlsx`) để import, `qrcode` để vẽ QR.

## 2a. Vị trí code trong repo (quan trọng)

Thư mục gốc repo đang chạy **app Sổ lớp cũ trên GitHub Pages**: `index.html`, `sw.js`, `manifest.webmanifest` và các icon. Thầy vẫn dùng app này hằng ngày. **Không sửa hoặc xoá các file đó**, và không tắt GitHub Pages.

- Toàn bộ app Next.js nằm trong **`web/`**. Trên Vercel, đặt Root Directory là `web`.
- Migration và test database nằm ở `supabase/` (gốc repo); `web/` có thể tham chiếu tới đó.
- Chỉ gỡ app cũ khi thầy đã chuyển hẳn sang app mới **và** thầy đồng ý.

## 3. Ràng buộc bắt buộc

1. **KHÔNG làm tính năng email** dưới bất kỳ hình thức nào: không gửi thông báo điểm, không gửi email kết quả. Thầy đã chốt bỏ. Sinh viên xem điểm trên Cổng. Riêng mã đăng nhập OTP do Supabase Auth gửi thì được giữ.
2. **Điểm phải khớp hệ thống cũ.** Mọi công thức theo `docs/LEGACY_LOGIC.md` §3. Không tự "cải tiến" công thức; muốn đổi thì hỏi thầy trước.
3. Phản hồi dưới 0,5 giây: mỗi màn hình chỉ tải dữ liệu của 1 lớp; ghi dữ liệu theo kiểu optimistic; tính điểm bằng view hoặc hàm SQL có chỉ mục.
4. Không đưa khoá bí mật vào repo, vì repo đang công khai. Khoá chỉ nằm trong biến môi trường Vercel/Supabase.
5. Không đưa dữ liệu sinh viên thật vào repo: seed chỉ dùng dữ liệu giả, dữ liệu thật do Claude A nhập thẳng vào Supabase.
6. Làm từng giai đoạn. Xong mỗi giai đoạn thì dừng, tóm tắt cho thầy và chờ duyệt rồi mới sang giai đoạn sau.
7. Việc không thể hoàn tác (xoá dữ liệu, đổi schema đã có dữ liệu thật) phải hỏi thầy trước.

## 4. Không làm (non-goals)

Email, nhắn tin, thanh toán, chấm bài tự động bằng AI, tích hợp hệ thống đào tạo của trường, app native. Quay số gọi tên chỉ là tính năng phụ (nếu còn thời gian).

## 5. Lộ trình

**Giai đoạn 2 — Database & khung giao diện**
1. Hoàn thiện `supabase/migrations/`:
   - `0001_schema.sql`: đã có, đã chạy thử.
   - `0002_rls.sql`: chính sách giáo viên/sinh viên như ghi chú cuối file 0001.
   - `0003_functions.sql`: tổng hợp peer review, duyệt đơn, phiên QR.
   - `seed.sql`: chỉ dữ liệu giả.
2. Khung Next.js:
   - Đăng nhập (giảng viên dùng Google; sinh viên theo quyết định §7.1 của SPEC).
   - Trung tâm lớp học: chọn học kỳ, thẻ lớp.
   - **Tạo lớp mới**: hộp thoại 3 bước, dùng `clone_class`.
   - **Import Excel/CSV**: tự nhận cột MSSV/họ tên/email, xem trước lỗi và trùng, gọi `import_roster`.
   - **Bảng điểm sửa trực tiếp** (inline) trên `v_grades`.
3. Viết `lib/grading/compute.ts`, chạy cùng công thức với `v_grades`, có unit test. Ca kiểm thử bắt buộc ở `docs/LEGACY_LOGIC.md` §3.4.

**Giai đoạn 3 — Phần còn lại + Drive**

Gồm điểm danh và màn chiếu QR, đơn từ, bài tập, nhóm & % đóng góp, xác nhận điểm, Cổng sinh viên, cài đặt lớp. Webhook Apps Script cho Drive gồm `drive.createFolder` và `drive.scan`; API route trong Next.js gọi sang webhook.

**Giai đoạn 4 — Chuyển dữ liệu & nghiệm thu** (Claude A làm chính, Claude B hỗ trợ)
- Nhập 4 lớp IMC học kỳ hiện tại: MAR42106, 42107, 42108, 42109.
- Điểm GK/CK trong app phải khớp 100% với phiếu điểm các lớp đã xác nhận ngày 08–09/12/2026.

## 6. Tiêu chí nghiệm thu

- Tạo một lớp mới (chép cấu hình từ lớp cũ, import 150 sinh viên) trong dưới 2 phút.
- Sửa một ô điểm thì GK/CK của bạn đó cập nhật trong dưới 0,5 giây.
- Điểm 4 lớp IMC sau khi chuyển dữ liệu khớp 100% với phiếu điểm (Claude A đối chiếu).
- Sinh viên không cần gõ tay MSSV ở bất kỳ đâu. Đơn trùng bị chặn ở tầng database.
- Dùng tốt trên iPhone (Safari) và Mac (Chrome/Safari).
