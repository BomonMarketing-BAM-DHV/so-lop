# HANDOFF_LOG — nhật ký bàn giao giữa Claude A và Claude B

Mỗi bên đọc file này khi bắt đầu phiên làm việc, và thêm một mục **ở đầu danh sách** khi kết thúc. Mẫu ghi ở `COLLAB.md`.

## 2026-12-08 (đêm) · Claude B (phiên này) — Giai đoạn 2 xong, chờ thầy duyệt
Đã xong (nhánh `b/giai-doan-2`):
- `0002_rls.sql`: RLS cho mọi bảng; hồ sơ tự tạo khi đăng ký (người đầu tiên = giảng viên, thêm GV qua bảng `teacher_emails`; SV tự nhận MSSV theo email trường); `v_grades` lọc theo người gọi (SV chỉ xem khi `portal.show_grades`); `import_roster` thành security definer có kiểm quyền.
- `0003_functions.sql`: `ensure_semester`, `create_class`, `set_session_dates`, `set_group`, `decide_request`, `peer_summary` / `apply_peer_pct` / `submit_peer_review` (§6), `qr_token` / `qr_checkin` (HMAC §4), `create_demo_class` (dữ liệu giả, thay cho seed.sql).
- `supabase/setup_all.sql`: gộp 0001–0003 để dán một lần (tự sinh, có kiểm thử chống lệch).
- `web/`: Next.js 16 + Tailwind; đăng nhập GV, Trung tâm lớp học, Tạo lớp mới 3 bước, Import Excel/CSV, Bảng điểm sửa trực tiếp, xuất phiếu điểm Excel.
- `web/lib/grading/compute.ts` + 31 kiểm thử (vitest): ca bắt buộc §3.4, đối chiếu chéo compute.ts với `v_grades` trên 24 SV, RLS (GV khác / SV / khách), QR, % đóng góp.
- Đã chạy migration trên Supabase local (Postgres 17) và bấm thử toàn bộ bằng trình duyệt: sửa ô → GK đổi sau ~60–200 ms; tạo lớp + nhập 150 SV ~3 giây.

Khác với CLAUDE.md (cần thầy biết):
- GV đăng nhập bằng **email + mật khẩu**, chưa dùng Google: Google cần tạo OAuth client trên Google Cloud, quá nhiều bước với thầy. Thêm sau được.
- Chưa dùng shadcn/ui, TanStack Query/Table: viết gọn bằng Tailwind + React state (optimistic update tự làm). Đủ nhanh, ít phụ thuộc.
- Khoá *publishable* của Supabase để trong `web/lib/supabase/public-config.ts` (khoá công khai, không phải bí mật) để Vercel không cần biến môi trường.

Còn lại cho Giai đoạn 3: điểm danh + màn chiếu QR, đơn từ, bài tập + Drive, nhóm & % đóng góp (UI), xác nhận điểm, Cổng sinh viên (đăng nhập SV theo SPEC §7.1 cần SMTP riêng), cài đặt lớp.

## 2026-12-08 (tối) · Claude A → Claude B
Đã xong:
- Thầy đã tạo Supabase project **so-lop**: tổ chức "Bo mon DH Hung Vuong", gói Free, vùng Southeast Asia (Singapore, ap-southeast-1). URL: `https://fiqoiqiutvyserdfyvmp.supabase.co`. Chưa chạy migration nào.
- Thầy có tài khoản Vercel (team KIEN, gói Hobby). **Chưa tạo** Vercel project cho so-lop, vì chưa có thư mục `web/`.
- Tài khoản Supabase còn project cũ `app-bo-mon` (đang tạm dừng): không động tới.

Cần B:
- Khi khung Next.js trong `web/` đã chạy được, hướng dẫn thầy từng bước: Vercel → Add New → Project → Import `so-lop` → Root Directory `web` → thêm biến môi trường Supabase (lấy ở Supabase → Project Settings → API Keys). Thầy không rành kỹ thuật: nhắc thầy **chỉ dán khoá vào Vercel**, không dán vào khung chat.
- Mật khẩu database: thầy đã lưu khi tạo project. Nếu thầy mất, đặt lại ở Supabase → Project Settings → Database → Reset database password.
- Chạy `0001_schema.sql` lên project thật là việc của B (sau khi rà RLS ở 0002), không phải A.

## 2026-12-08 · Claude A → Claude B
Đã xong:
- Đưa gói bàn giao Giai đoạn 1 vào repo: `CLAUDE.md`, `COLLAB.md`, `docs/SPEC.md`, `docs/LEGACY_LOGIC.md`, `docs/HANDOFF_README.md`, `supabase/migrations/0001_schema.sql`, `supabase/tests/schema.test.mjs`.
- Chạy lại `schema.test.mjs` bằng PGlite 0.2.17: SV0000001 ra TX 8,00 · GK 8,2 · CK 8,6; đơn trùng bị chặn; `clone_class` tạo 15 buổi. Đạt.
- 6 điểm ở SPEC §7: thầy giao Claude quyết, nên áp dụng theo đề xuất. Riêng điểm 1 (OTP qua email trường) cần SMTP riêng, xem ghi chú ở SPEC §7.
- Bỏ một tên sinh viên thật khỏi `COLLAB.md`, vì repo để công khai.

Cần B:
- Bắt đầu Giai đoạn 2 theo `CLAUDE.md` §5, làm trên nhánh `b/<việc>`.
- Code Next.js đặt trong `web/` (CLAUDE.md §2a). Không đụng tới các file app cũ ở gốc repo.
- Thầy không rành kỹ thuật: mọi việc thầy phải tự bấm thì hướng dẫn từng bước, ngắn gọn.

Chặn bởi:
- Chưa có Supabase project và Vercel project. Thầy đang tạo; chưa có thì B vẫn làm được migration, test PGlite và khung Next.js trước.
