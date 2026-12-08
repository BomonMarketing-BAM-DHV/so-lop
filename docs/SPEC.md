# SPEC — Sổ lớp mini-LMS

> **Cập nhật 08/12/2026:** kiến trúc mới thay Google Drive / Google Forms / Apps Script bằng Supabase Storage + form trong app, thêm 3 vai trò admin / lecturer / student, lịch giảng dạy và giao diện Galaxy & Mirror. Nguồn chính thức: `CLAUDE.md` §2–§9 và `supabase/migrations/0004_multitenant_storage.sql`. Các mục nói tới Drive / Apps Script bên dưới là thiết kế cũ.

## 1. Tóm tắt

Chuyển Sổ lớp từ Google Sheets + Apps Script sang Next.js + Supabase. Một Apps Script nhỏ được giữ lại làm cầu nối Drive. Mọi nghiệp vụ hiện có được giữ nguyên, trừ email (đã bỏ). Dữ liệu chia theo cây: Học kỳ → Lớp học phần → Sinh viên của lớp → Bài tập & điểm, Điểm danh, Đơn từ.

Hệ thống cũ gồm 3 phần:
- Mỗi lớp một file Google Sheet.
- Web app Sổ lớp cho giảng viên, tức Apps Script gắn vào sheet.
- Cổng sinh viên dùng chung, là một Apps Script web app riêng.

Hạn chế của hệ thống cũ:
- Mỗi lần mở phải đọc lại cả sheet, kể cả IMPORTRANGE của file đơn từ chung cả khoa, nên mất 5–15 giây.
- Mỗi lớp nằm ở một file riêng, không xem được nhiều lớp hay nhiều học kỳ cùng lúc.

## 2. Tính năng phải có (giữ từ hệ thống cũ)

| Nhóm | Bản mới cần làm | Ghi chú logic |
| --- | --- | --- |
| Học kỳ & lớp | Trung tâm lớp học; **Tạo lớp mới** chép cấu hình từ lớp cũ | `clone_class` |
| Danh sách sinh viên | Import Excel/CSV; nhóm TT, nhóm CK, % đóng góp TT/CK | MSSV chuẩn hoá chữ hoa, bỏ khoảng trắng |
| Buổi học | Tối đa 30 buổi (cũ: 20); ngày học; bật/tắt "tính điểm danh" từng buổi | LEGACY §3.1 |
| Điểm danh | Tick nhanh trên điện thoại; chỉ ghi các ô vừa đổi | Không đè lượt quét QR |
| Điểm danh QR | Mã đổi mỗi 60 giây, chữ ký HMAC-SHA256 | LEGACY §4 |
| Lớp trưởng điểm danh | Link có mã bí mật; đổi mã thì link cũ hết hiệu lực | `classes.monitor_code` |
| Đơn từ | Sinh viên gửi đơn xin phép / trễ / về sớm / điểm cộng trên Cổng; giảng viên duyệt hoặc bỏ | Chặn trùng ở DB |
| Bài tập | Tối đa 11 bài/lớp (bản mới không giới hạn); loại Cá nhân / Nhóm giữa kỳ / Nhóm cuối kỳ; đề bài, hạn, thư mục Drive | LEGACY §5 |
| Kiểm tra nộp bài | Quét thư mục Drive, tự tick bạn hoặc nhóm đã nộp; chỉ thêm tick, không bỏ tick tay | LEGACY §5 |
| Đề tài & thuyết trình | Danh sách đề tài, gán nhóm, buổi thuyết trình, điểm và nhận xét nhóm TT | `class_groups` kind TT |
| Nhóm trưởng | Chọn nhóm trưởng TT/CK cho từng nhóm, lưu một lần | `class_groups.leader_id` |
| Đăng ký nhóm | Sinh viên tự đăng ký, giảng viên duyệt | Đổi nhóm sau khi mở đánh giá phải được giảng viên duyệt |
| % đóng góp | Sinh viên chấm % cho bạn cùng nhóm; tính trung bình; cảnh báo lệch | LEGACY §6 |
| Điểm tiểu luận | Điểm, xếp loại, lời phê, nhận xét, điểm 9 tiêu chí cho từng nhóm CK | `class_groups` kind CK |
| Điểm khuyến khích / điểm trừ | Nhập tay theo từng sinh viên | `enrollments.bonus_kk`, `minus_pts` |
| Cấu hình điểm | 20 tham số theo từng lớp, có xem trước ảnh hưởng | LEGACY §3 |
| Xác nhận điểm | Sinh viên xác nhận hoặc gửi ý kiến; giảng viên trả lời, mời xác nhận lại, đặt hạn chót, khoá | LEGACY §7 |
| Phiếu điểm | Xuất bảng GK–CK (điểm số + điểm chữ) ra Excel/PDF | LEGACY §8 |
| Cổng sinh viên | Bật/tắt từng chức năng cho từng lớp | `classes.portal` |
| Quay số gọi tên | Vòng quay ngẫu nhiên, lưu lịch sử | Phụ |

**Đã bỏ:** email kết quả (`sendStudentInfo`), mọi luồng gửi email, Google Form đơn từ (thay bằng Cổng).

## 3. Kiến trúc

| Thành phần | Vai trò |
| --- | --- |
| Next.js trên Vercel | `/gv` giảng viên, `/sv` Cổng sinh viên; Server Actions để ghi dữ liệu |
| Supabase Postgres | Toàn bộ dữ liệu; view `v_grades`; Row Level Security |
| Supabase Auth | Giảng viên đăng nhập Google; sinh viên theo §7.1 |
| Supabase Realtime | Số bạn có mặt trên màn chiếu QR tăng trực tiếp |
| Apps Script webhook | `drive.createFolder`, `drive.scan`; xác thực bằng khoá bí mật chung (header) |

Hiệu năng:
- Mỗi màn hình chỉ truy vấn theo `class_id`, có chỉ mục.
- Ghi dữ liệu theo kiểu optimistic.
- Không có truy vấn liên file như IMPORTRANGE.

## 4. Cấu trúc thư mục

```text
so-lop/
├─ app/
│  ├─ (auth)/login/
│  ├─ (gv)/page.tsx                    # Trung tâm lớp học
│  ├─ (gv)/hoc-ky/[semesterId]/
│  ├─ (gv)/lop/[classId]/{sinh-vien,diem-danh,don-tu,bai-tap,nhom,bang-diem,xac-nhan,cai-dat}/
│  ├─ (sv)/sv/[classId]/               # Cổng sinh viên
│  └─ api/{qr/[sessionId],import,gas/[action]}/route.ts
├─ components/{ui,grade-grid,class-card,roster-import,qr-screen,wheel}/
├─ lib/{supabase,grading(config,compute,words),import(parse-xlsx,normalize),gas.ts}
├─ supabase/migrations/ + seed.sql
├─ gas/Webhook.gs                      # chỉ Drive
└─ scripts/migrate-from-sheets.ts
```

## 5. Màn hình

| Màn hình | Người dùng | Nội dung | Giai đoạn |
| --- | --- | --- | --- |
| Trung tâm lớp học | GV | Chọn học kỳ; thẻ lớp (sĩ số, buổi kế tiếp, đơn chờ duyệt); nút Tạo lớp mới | 2 |
| Tạo lớp mới | GV | 3 bước: học phần, mã lớp, lịch học → chép cấu hình → import danh sách | 2 |
| Import danh sách | GV | Kéo thả Excel/CSV, tự nhận cột, xem trước lỗi/trùng | 2 |
| Bảng điểm | GV | Sửa trong ô; GK/CK tự tính lại; xuất phiếu điểm | 2 |
| Tổng quan lớp | GV | Chuyên cần theo buổi, phân bố điểm, danh sách cần chú ý | 3 |
| Điểm danh + màn chiếu QR | GV | Lưới sinh viên × buổi; QR 60 giây | 3 |
| Đơn từ | GV | Duyệt / bỏ, lọc theo loại và ngày | 3 |
| Bài tập | GV | Giao bài, tạo thư mục Drive, quét nộp bài, chấm điểm | 3 |
| Nhóm & đề tài | GV | Đề tài, nhóm trưởng, % đóng góp kèm cảnh báo, điểm và nhận xét nhóm | 3 |
| Xác nhận điểm | GV | Ý kiến sinh viên, trả lời, hạn chót, khoá | 3 |
| Cài đặt lớp | GV | Cấu hình điểm, chức năng Cổng | 3 |
| Đăng nhập, Trang của tôi, Gửi đơn, Nhóm của tôi, Quét QR & xác nhận điểm | SV | Mobile-first | 3 |

## 6. Dữ liệu

Xem `supabase/migrations/0001_schema.sql`. Các bảng: `profiles, semesters, courses, classes, students, enrollments, class_groups, sessions, attendance, requests, assignments, submissions, peer_reviews, grade_confirmations`; view `v_grades`; hàm `clone_class`, `import_roster`.

## 7. Điểm cần thầy duyệt (đề xuất áp dụng nếu thầy không đổi)

**Trạng thái (08/12/2026):** thầy giao Claude quyết, nên cả 6 điểm áp dụng theo cột "Đề xuất". Thầy đổi lúc nào cũng được.

| # | Cần quyết | Đề xuất |
| --- | --- | --- |
| 1 | Sinh viên đăng nhập bằng gì | Mã 6 số gửi về email trường (vd. …@st.vhu.edu.vn); dự phòng: MSSV + ngày sinh |
| 2 | Google Form đơn từ | Bỏ Form, sinh viên gửi đơn trên Cổng; Form cũ chỉ dùng để nhập lịch sử |
| 3 | Dữ liệu học kỳ này | Nhập 4 lớp IMC để đối chiếu điểm, dùng thật từ học kỳ sau |
| 4 | Nơi chạy ứng dụng | Vercel + Supabase gói miễn phí. Supabase miễn phí tự tạm dừng sau 7 ngày không ai dùng: đặt tác vụ giữ sống, hoặc dùng gói Pro 25 USD/tháng |
| 5 | Một giảng viên hay cả bộ môn | Thiết kế sẵn cho nhiều giảng viên; trước mắt chỉ thầy dùng |
| 6 | Hai trường | Dùng chung một ứng dụng; mỗi lớp ghi tên trường |

Đã chốt: **không làm tính năng gửi email**.

Ghi chú kỹ thuật cho điểm 1: bộ gửi email có sẵn của Supabase chỉ gửi tới email thành viên trong nhóm dự án và bị giới hạn vài email mỗi giờ, nên không đủ cho 60–150 sinh viên một lớp. Trước khi cho sinh viên dùng thật, phải cấu hình SMTP riêng trong Supabase (Auth → SMTP Settings), ví dụ Gmail SMTP kèm mật khẩu ứng dụng, hoặc Resend; Claude B hướng dẫn thầy từng bước. Bảng `students` hiện chưa có cột ngày sinh: muốn dùng cách dự phòng "MSSV + ngày sinh" thì phải thêm cột này trong một migration mới.

Ghi chú cho điểm 4: tác vụ giữ sống dùng Vercel Cron gọi một truy vấn nhẹ mỗi ngày.
