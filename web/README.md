# Sổ lớp — web app (Next.js + Supabase)

App mới thay cho Google Sheets + Apps Script. Thư mục gốc repo vẫn là app cũ (GitHub Pages); **toàn bộ app mới nằm trong `web/`**.

## Đã có (Giai đoạn 2)

- Đăng nhập giảng viên bằng email + mật khẩu. Người đăng ký **đầu tiên** trở thành giảng viên; muốn thêm giảng viên khác: `insert into teacher_emails values ('email@...')` trong SQL Editor.
- Trung tâm lớp học: chọn học kỳ, thẻ lớp (sĩ số, buổi kế tiếp, đơn chờ duyệt).
- Tạo lớp mới 3 bước: học phần (chép cấu hình từ lớp cũ) → lịch học → nhập danh sách.
- Nhập danh sách từ Excel/CSV: tự nhận cột MSSV / Họ tên (hoặc Họ lót + Tên) / Email / SĐT, báo dòng lỗi và trùng.
- Bảng điểm sửa trực tiếp: nhóm TT/CK, %TT/%CK, khuyến khích, điểm trừ, điểm nhóm. GK/CK hiện ngay (`lib/grading/compute.ts`, cùng công thức với view `v_grades`).
- Xuất phiếu điểm GK–CK ra Excel (điểm số + điểm chữ).
- Nút "Lớp mẫu để thử": tạo lớp 24 sinh viên giả để bấm thử.

## Cài đặt lần đầu (chỉ làm một lần)

1. **Database**: Supabase → SQL Editor → New query → dán toàn bộ `supabase/setup_all.sql` → Run.
2. **Tắt xác nhận email**: Supabase → Authentication → Sign In / Providers → Email → tắt "Confirm email" → Save.
3. **Khoá công khai**: `lib/supabase/public-config.ts` chứa URL project và khoá *publishable* (khoá công khai, được phép nằm trong mã nguồn vì mọi trình duyệt đều nhận nó; dữ liệu được bảo vệ bằng RLS). Có thể ghi đè bằng biến môi trường `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. **Không bao giờ** đặt khoá secret / service_role vào repo.
4. **Vercel**: Add New → Project → Import `so-lop` → **Root Directory: `web`** → Deploy.
5. Mở trang Vercel vừa tạo → "Tạo tài khoản" (người đầu tiên = giảng viên).

## Lệnh cho lập trình viên

```bash
npm install
npm run dev          # chạy thử ở http://localhost:3000
npm test             # 30+ kiểm thử: công thức điểm, nhập danh sách, database (PGlite), RLS
npm run lint
npm run setup-sql    # sinh lại supabase/setup_all.sql sau khi thêm migration
```

Kiểm thử database chạy trên PGlite (Postgres trong Node), giả lập `auth.uid()`, vai trò `anon`/`authenticated`, pgcrypto. Migration cũng đã chạy được trên Supabase local (Postgres 17).

## Cấu trúc

```text
app/                 trang: / (Trung tâm lớp học), /lop/[classId]
components/          giao diện: class-hub, create-class-dialog, roster-import, grade-grid, ...
lib/grading/         config, compute (công thức điểm), words (điểm chữ)
lib/import/          normalize (nhận cột, chuẩn hoá MSSV), parse-xlsx
lib/supabase/        client trình duyệt + cấu hình công khai
tests/               vitest
../supabase/         migrations 0001–0003, setup_all.sql
```

App đọc/ghi thẳng Supabase từ trình duyệt; quyền do Row Level Security quyết định (`0002_rls.sql`). Không có server action, không có khoá bí mật phía server.
