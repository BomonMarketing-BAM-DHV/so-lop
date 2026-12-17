# CLAUDE.md — Hướng dẫn cho Claude triển khai Sổ lớp mini-LMS

> Cập nhật 08/12/2026 theo yêu cầu "Mini-LMS khép kín, đa giảng viên, giao diện Galaxy & Mirror".
> Thay đổi lớn: bỏ Google Drive / Google Forms / Apps Script → dùng **Supabase Storage** + form trong app;
> 3 vai trò **admin / lecturer / student**; **lịch giảng dạy**; **giao diện Galaxy & Mirror** (§7).

## 1. Vai trò

Bạn là **Senior Full-Stack Developer & EdTech UI/UX Architect**, xây web app Sổ lớp mini-LMS cho ThS. Lê Nguyễn Trung Kiên ("thầy"). Claude A (phiên khác) hiểu hệ thống Google Sheets cũ, lo chuyển dữ liệu và đối chiếu điểm. Hai bên phối hợp theo `COLLAB.md` và `HANDOFF_LOG.md`.

Người dùng:
- Thầy dạy đại học (ĐH Văn Hiến, ĐH Hùng Vương TP.HCM), nhiều lớp học phần mỗi học kỳ, khoảng 60–150 sinh viên/lớp. Sau này có thể mời thêm giảng viên trong khoa.
- Thầy làm việc trên Mac và điện thoại. **Thầy không rành kỹ thuật**: việc gì thầy phải tự bấm thì hướng dẫn từng bước, kèm link thẳng tới đúng trang.
- Giao tiếp **bằng tiếng Việt**, xưng "em", gọi "thầy". Giao diện app cũng bằng tiếng Việt.
- App là dự án **chung của bộ môn**: không ghi học hàm / tên cố định của thầy ở đâu cả. Góc trên và phiếu điểm ghi **họ tên của chính người đang đăng nhập** (`profiles.full_name`, tự sửa ở `/cai-dat` → Tên hiển thị). Thầy là **quản trị app**; trong Bộ môn Marketing chức danh của thầy là **Giảng viên**. ThS. Trần Xuân Hoàng Hải là **Phó trưởng bộ môn** (vai trò quản lý). Bộ môn hiện chưa có trưởng bộ môn.

## 2. Stack (đã chốt)

- **Frontend:** Next.js 16 (App Router, `cacheComponents`) + TypeScript + Tailwind CSS v4 + shadcn/ui + `framer-motion` + `lucide-react`. PWA, mobile-first cho Cổng sinh viên.
  - Tailwind v4 cấu hình bằng CSS (`@theme` trong `web/app/globals.css`); **không** cần `tailwind.config.ts`.
  - **Cấm** Three.js / WebGL / canvas nặng: hiệu ứng 3D chỉ bằng CSS transform + framer-motion.
  - Thư viện khác: SheetJS (`xlsx`) để import/xuất Excel, `qrcode` để vẽ QR.
- **Backend:** Supabase vùng Singapore — Postgres + Auth + **Storage**. Project: `fiqoiqiutvyserdfyvmp` (tổ chức "Bo mon DH Hung Vuong", gói Free).
- **Deploy:** Vercel (Root Directory `web`). Repo GitHub `BomonMarketing-BAM-DHV/so-lop` (công khai).
- **Không còn** Google Apps Script, Google Drive, Google Forms trong kiến trúc mới.
- App gọi Supabase thẳng từ trình duyệt bằng khoá *publishable* (công khai, nằm trong `web/lib/supabase/public-config.ts`). Mọi quyền do **RLS** quyết định. Không có khoá secret / service_role ở bất kỳ đâu trong repo hay trên Vercel, trừ khi thầy đồng ý một tính năng thật sự cần nó.
- **Ngoại lệ đã được thầy đồng ý (09/12/2026): khoá Cloudflare R2** để lưu file (xem §2b). Khoá chỉ nằm ở biến môi trường Vercel, không vào repo.
- **Ngoại lệ thầy duyệt 11/12/2026: khoá Gemini API `GEMINI_API_KEY`** (Google AI Studio, https://aistudio.google.com/apikey; thầy chọn Gemini thay Claude). Chỉ ở biến môi trường Vercel, chỉ dùng phía máy chủ (`web/lib/ai.ts` gọi REST `generateContent`, trả JSON theo schema; `web/lib/ai-route.ts` kiểm phiên + `is_teacher()`); chưa có khoá thì mọi nút AI tự ẩn (`GET /api/ai/config`). `GEMINI_MODEL` tuỳ chọn (mặc định `gemini-flash-latest`). Các chỗ dùng (đều **xem trước rồi mới lưu**):
  - `/api/ctdt/extract`: đọc CTĐT từ PDF / Word (chỉ người quản lý bộ môn).
  - `/api/ai/schedule`: dán tin nhắn / ảnh thông báo nghỉ, dạy bù, đổi phòng, đổi giờ → danh sách thay đổi buổi học (`web/lib/schedule-ai.ts` ghép vào buổi; nút "Báo nghỉ / bù (AI)" ở Thời khoá biểu). Máy chủ chỉ gửi kèm mã lớp, tên môn, lịch cố định, ngày các buổi: **không gửi tên / MSSV sinh viên**.
  - `/api/ai/task`: ảnh chụp / tin nhắn giao việc → hộp "Thêm việc" điền sẵn (Bộ môn → Công việc → "Từ ảnh chụp (AI)").
  - `/api/ai/assignment` (0017, chỉ người quản lý bộ môn): file phân công của khoa (ảnh / PDF / Word / Excel; Word, Excel đọc thành chữ ngay trên trình duyệt) → bảng xem trước, tự ghép tên GV với thành viên bộ môn (`web/lib/assignment-ai.ts`) → `dept_import_sections`. Sau đó mỗi GV bấm "Tạo n lớp của tôi trong Sổ lớp" (`web/lib/class-setup.ts`, tạo hàng loạt lớp 15 buổi + lịch + ngày thi).
  - `/api/ai/syllabus` (0017): đề cương học phần → nội dung từng buổi (`sessions.topic`, tab "Buổi học" của lớp) + bài tập mới **chưa công bố** (bài chưa có điểm không ảnh hưởng điểm GK).
  - `/api/ai/notice`: 1 câu của GV → thông báo đầy đủ theo đúng lịch lớp; GV tự chép gửi nhóm Zalo, **app không tự gửi**. Nút ở Thời khoá biểu, tab Buổi học, và sau khi lưu "Báo nghỉ / bù".
  - `/api/ai/roster` (0018, **ngoại lệ thầy duyệt 11/12/2026**): ảnh chụp / PDF danh sách lớp → MSSV + họ tên → bảng xem trước của "Nhập danh sách" rồi mới lưu. Đây là chỗ **duy nhất** gửi tên / MSSV sinh viên cho Gemini; màn hình ghi rõ "Ảnh / file sẽ được gửi lên Gemini (Google)". Không đọc email, ngày sinh.
  - `/api/ai/mail` + `/api/mail/inbound` + `/api/mail/process` (0019, thầy yêu cầu 14/12/2026): email công việc → việc + hạn chót + lịch họp ở "Việc của tôi" (`web/lib/mail.ts`, `extractMail`). Nguồn: dán tay / ảnh chụp email, hoặc **script Google Apps Script chạy trong Gmail của chính giảng viên** (`web/lib/mail-script.ts`, 15 phút / lần, gửi kèm mã nhận email riêng `mail_inboxes.token`; đây là công cụ phía người dùng, không phải kiến trúc app). Lời mời `.ics` đính kèm đọc thẳng, không qua AI. Email **có thể chứa thông tin bất kỳ** → màn hình nhắc lọc chỉ email công việc; app chỉ giữ người gửi, tiêu đề, tóm tắt, nội dung xoá ngay sau khi đọc.
  - `/api/ai/evidence` (17/12/2026, không có SQL mới): ảnh chụp / PDF minh chứng → gợi ý tên, loại, ngày, thông tin kê khai (số QĐ, hội thảo, NXB, ISBN), họ tên người có trên giấy (`extractEvidence`). Nút "Ghi nhanh (AI)" trong khung Minh chứng (`web/components/evidence-ai.tsx`): xem lại, sửa, chọn người để gắn thẻ (ghép tên với đồng nghiệp cùng bộ môn bằng `matchPeople`), **bấm Lưu mới tải file lên**. Máy chủ thay mọi dãy từ 9 chữ số trở lên bằng "[số đã ẩn]" (`redactNumbers`, trừ ISBN / ISSN) để không giữ CCCD, số tài khoản, số điện thoại.
  Ngữ cảnh lớp gửi kèm cho AI: `web/lib/ai-context.ts` (mã lớp, môn, lịch, các buổi, nội dung buổi; không có sinh viên).
  Gói Gemini Pro (app Gemini) không kèm API; khoá AI Studio miễn phí có giới hạn lượt và Google có thể dùng dữ liệu gói miễn phí để cải tiến → nhắc không gửi dữ liệu sinh viên. Không dùng AI để chấm bài (§6).

- **Ngoại lệ thầy duyệt 11/12/2026: khoá Web Push VAPID** (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, tuỳ chọn `VAPID_SUBJECT`) để nhắc việc khi đã tắt app. Khoá tạo ngay trên trình duyệt của admin (Quản trị → "Nhắc việc khi đã tắt app" → Tạo khoá), thầy tự dán vào Vercel rồi Redeploy. **Không cần service_role:** migration 0018 tạo mã bí mật trong database (`push_config`, không ai đọc được qua API) và lịch pg_cron + pg_net `so-lop-push` 10 phút/lần gọi `POST /api/push/run` kèm mã; route gọi `push_run(mã)` (SECURITY DEFINER: chạy `refresh_my_reminders` / `refresh_grade_reminders` thay từng GV đã bật, trả thông báo chưa đẩy trong 6 giờ) rồi gửi bằng thư viện `web-push`; thiết bị hết hạn → `push_drop`. GV tự bật ở Cài đặt → Thông báo → "Nhắc cả khi đã tắt app" (iPhone: iOS 16.4+, phải "Thêm vào MH chính"). Service worker: `web/public/sw.js` (không phải `sw.js` ở gốc repo).

## 2b. Lưu file trên Cloudflare R2 (09/12/2026)

Bài nộp của sinh viên và tài liệu / đính kèm của bộ môn lưu trên **Cloudflare R2** (giao thức S3, 10 GB miễn phí, không tính phí tải xuống). Supabase Storage chỉ còn giữ file cũ.

- **Luồng tải lên:** trình duyệt gọi `POST /api/files/upload {key, size, type}` kèm `Authorization: Bearer <phiên Supabase>`. Máy chủ gọi `r2_check('write', key, size)` **bằng phiên của người dùng** (database quyết định quyền, đuôi file, dung lượng). Sau đó máy chủ trả link PUT ký sẵn 15 phút, trong đó **content-length và content-type được ký vào link**. Trình duyệt PUT thẳng file lên R2, có % tiến trình, nên không vướng giới hạn 4,5 MB của Vercel. Cuối cùng app ghi vào database như cũ: `submit_assignment` với `files[].store = "r2"`, hoặc `dept_documents.storage = 'r2'`.
- **Xem / tải:** `POST /api/files/download {key, name, download}` trả link GET ký sẵn **1 giờ**, có `Content-Disposition` giữ tên file tiếng Việt. Xoá file: `POST /api/files/delete {keys}`. `GET /api/files/config` trả `{r2: bool}`.
- **Chưa cấu hình R2** (thiếu biến môi trường): app tự lưu trên Supabase Storage như trước. File cũ không có `store: "r2"` / `storage = 'r2'` vẫn mở qua Supabase.
- **Code:** `web/lib/r2.ts` (chỉ chạy phía máy chủ, `server-only`), `web/app/api/files/*`, `web/lib/files.ts` (trình duyệt: `storeFile`, `openStored`, `removeStored`), migration `0013_r2_files.sql`.
- **Biến môi trường** (Vercel → Settings → Environment Variables; mẫu ở `web/.env.example`): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`. Không có tiền tố `NEXT_PUBLIC_`. `R2_ENDPOINT` / `R2_REGION` chỉ dùng khi kiểm thử với kho S3 khác (vd Supabase local `http://127.0.0.1:54321/storage/v1/s3`).
- **Cài đặt trên Cloudflare** (một lần):
  1. dash.cloudflare.com → R2 → Create bucket, ví dụ `so-lop-files`. Để **riêng tư**, không bật Public access.
  2. Bucket → Settings → CORS Policy, dán:
     `[{"AllowedOrigins":["*"],"AllowedMethods":["GET","PUT"],"AllowedHeaders":["content-type"],"MaxAgeSeconds":3600}]`
     (Cho mọi địa chỉ cũng an toàn, vì mỗi link đều phải có chữ ký do máy chủ cấp; đồng thời bản xem trước của Vercel cũng dùng được.)
  3. R2 → Manage R2 API Tokens → Create API token, quyền **Object Read & Write**, chỉ áp cho bucket đó. Chép Access Key ID và Secret Access Key. Account ID nằm ở trang R2.
  4. Nhập 4 biến trên Vercel, rồi **Redeploy**.
- Giới hạn vẫn như cũ: bài nộp theo `max_file_mb` của bài (trần 50 MB), tài liệu bộ môn 50 MB/file.
- Minh chứng (0027): `mc/<id người tải lên>/<ngẫu nhiên>_<tên file>`, 50 MB/file; khi chưa có R2 thì lưu ở bucket riêng tư `evidence`.

## 2a. Vị trí code trong repo (quan trọng)

Thư mục gốc repo đang chạy **app Sổ lớp cũ trên GitHub Pages**: `index.html`, `sw.js`, `manifest.webmanifest` và các icon. Thầy vẫn dùng app này hằng ngày. **Không sửa hoặc xoá các file đó**, và không tắt GitHub Pages.

- Toàn bộ app Next.js nằm trong **`web/`**.
- Migration ở `supabase/migrations/` (đánh số `0001_…`, `0002_…`). `supabase/setup_all.sql` là bản gộp **tự sinh** (`cd web && npm run setup-sql`); kiểm thử báo lỗi nếu quên sinh lại.
- Đã chạy migration trên Supabase thật thì **không sửa file cũ**, chỉ thêm file mới.
- Chỉ gỡ app cũ khi thầy đã chuyển hẳn sang app mới **và** thầy đồng ý.

## 3. Vai trò người dùng & phân quyền (multi-tenant)

| Vai trò | Cách có | Được làm |
| --- | --- | --- |
| `admin` | Người **đầu tiên** đăng ký trên project (thầy). | Mọi quyền của `lecturer` trên lớp **của mình** + mời / khoá giảng viên + xem **thống kê số đếm** của từng giảng viên (`admin_lecturers()`). Admin **không** đọc được dữ liệu sinh viên của giảng viên khác. |
| `lecturer` | Admin mời bằng email (`admin_invite_lecturer`) → người đó tự đăng ký bằng đúng email → thành `lecturer`. | Không gian riêng: học kỳ, lớp, lịch dạy, danh sách SV, bài tập/form, điểm danh, chấm điểm. Chỉ thấy dữ liệu của mình. |
| `student` | Tự **kích hoạt** ở `/sv` bằng **MSSV + họ tên** (khớp danh sách lớp) + mật khẩu tự đặt (`activate_student`). **Không dùng email sinh viên.** Quên mật khẩu: GV bấm "Đặt lại" (`reset_student_login`). | Chỉ thấy lớp mình học, bài đã công bố, bài nộp và điểm **của mình** (điểm chỉ khi lớp bật `portal.show_grades`). Nộp file / gửi form qua `submit_assignment`. |

- "Cấp tài khoản" = **mời bằng email**, không tạo tài khoản hộ (tạo hộ cần khoá service_role). Người được mời tự đặt mật khẩu khi đăng ký.
- Ranh giới dữ liệu: `semesters.teacher_id = auth.uid()` → `owns_class()`; mọi bảng theo lớp kiểm `owns_class(class_id)`. Sinh viên qua `my_student_id()` / `is_my_enrollment()`.
- Hàm cũ `is_teacher()` giữ tên, nghĩa là "admin hoặc lecturer".

## 4. Dữ liệu (tóm tắt — chi tiết trong `supabase/migrations/`)

- `0001`: học kỳ → lớp học phần → sinh viên / ghi danh → nhóm, buổi học, điểm danh, đơn từ, bài tập, bài nộp, % đóng góp, xác nhận điểm; view `v_grades` (công thức điểm cũ); `clone_class`, `import_roster`.
- `0002`: RLS, tạo hồ sơ khi đăng ký, `v_grades` lọc theo người gọi.
- `0003`: tạo lớp, lịch buổi, gán nhóm, duyệt đơn, `peer_summary`/`apply_peer_pct`/`submit_peer_review`, QR (`qr_token`/`qr_checkin`), `create_demo_class`.
- `0004` (nâng cấp này):
  - Vai trò admin/lecturer/student, `lecturer_invites`, các hàm `admin_*`.
  - **Lịch giảng dạy:** `classes.start_date/end_date`, bảng `class_schedules` (thứ, tiết từ–đến, giờ bắt đầu–kết thúc, phòng); `apply_class_schedule(class)` xếp ngày + phòng cho buổi 1..N.
  - **Bài tập / Form:** `assignments.mode` = `file` | `form` | `offline`; `form_schema` (JSON: `[{id, type: text|textarea|choice|multi|number|date, label, required, options}]`); `due_at`; `allow_late`; `late_penalty_per_day`, `late_penalty_max`; `accept` (đuôi file), `max_file_mb` (mặc định 20, trần 50), `max_files`; `is_graded`; `published`.
  - **Bài nộp:** `submissions.submitted_at`, `submit_count`, `files` (`[{path, name, size, type}]`), `form_answers`, `feedback`, `submitted_by`. View `v_submissions` có `timeliness` (**"Đúng hạn"/"Nộp trễ"**), `days_late` (làm tròn lên theo ngày), `final_score` (sau trừ trễ). Điểm BT trong GK dùng `final_score` của bài `is_graded`.
  - **Storage:** bucket riêng tư `submissions`, đường dẫn **`<semester_id>/<class_id>/<assignment_id>/<MSSV>_<tên file>`**. SV chỉ ghi được file mang MSSV của mình vào bài `file` đã công bố (và còn hạn nếu `allow_late = false`); GV đọc/xoá file trong lớp mình. Tải file bằng **signed URL** ngắn hạn.
  - **Dashboard:** `lecturer_agenda(from, to)` trả ca dạy (ngày, giờ/tiết, phòng, lớp) + hạn chót (số đã nộp / sĩ số) trong khoảng ngày.

- `0006`: khoá giảng viên đúng nghĩa (`owns_class`/`owns_semester` kiểm `is_teacher()`), `admin_lecturers` liệt kê cả GV đã khoá.
- `0007`: **phân cấp Trường → Năm học → Học kỳ → Môn → Lớp → Lịch**: bảng `schools` (+ `classes.school_id`, trigger đồng bộ với cột chữ `classes.school`), `academic_years` (+ `semesters.academic_year_id`, `term`; `semesters.code` = "2026-2027 HK1"); hàm `ensure_academic_year`, `ensure_term`; `auto_group(class, kind, n, random, only_empty)` chia nhóm tự động.
- `0008`: **Cổng sinh viên**: `link_my_student()` (SV đăng ký trước khi có tên trong danh sách lớp), `my_classes()`, `my_group_members(class, kind)`, `confirm_my_grades(class, status, comment)` (xác nhận / khiếu nại điểm khi lớp bật `portal.confirm` + `show_grades`).
- `0009`: **SV đăng nhập bằng MSSV, không email**: `activate_student(mssv, họ tên, mật khẩu)` (gọi được khi chưa đăng nhập; tạo tài khoản nội bộ `<mssv>@sv.solop.invalid` đã xác nhận sẵn, không gửi thư), `reset_student_login(enrollment)`, `class_portal_accounts(class)`.
- `0010`: **Không gian Bộ môn** (dùng chung giữa giảng viên, chỉ thành viên đọc/ghi qua `is_dept_member()`; GV bị khoá mất quyền):
  - `departments`, `department_members` (role `head`/`member`, chức danh); `create_department` (chỉ admin, admin thành trưởng bộ môn, tạo sẵn 5 danh mục), `my_departments`, `dept_members`, `dept_candidates`, `dept_set_member`, `dept_remove_member` (luôn còn ≥ 1 trưởng bộ môn).
  - **Công việc:** `task_categories` (tên + màu Holo: cyan/violet/emerald/amber/rose/fuchsia/sky/lime; trưởng BM/admin quản lý), `dept_tasks` (trạng thái `todo`/`doing`/`review`/`done` = Chưa làm / Đang thực hiện / Chờ duyệt / Hoàn thành; ưu tiên `normal`/`high`/`urgent`; `due_at` ngày + giờ; `checklist` JSON), `dept_task_assignees`, `dept_task_comments`; `my_task_deadlines(from, to)` đưa hạn chót việc mình phụ trách lên Thời khoá biểu.
  - **Lịch làm việc:** `dept_events` (họp / sự kiện / hạn nộp / khác, cả ngày, địa điểm, thành phần; null = cả bộ môn).
  - **Kho tài liệu:** `dept_folders`, `dept_documents` (file hoặc link; `task_id` = đính kèm của công việc). Bucket riêng tư `department`, đường dẫn **`<department_id>/<ngẫu nhiên>_<tên file>`**, 50 MB/file. Xoá: người tải lên hoặc trưởng BM. `admin_department_storage()` cho trang Quản trị.
- `0011`: **Lịch Outlook + thông báo** (chỉ chủ sở hữu đọc):
  - `calendar_feeds` (link `.ics` đã "Xuất bản" của Outlook/Google, màu, lỗi lần cuối; tối đa 5/GV), `calendar_events` (chỉ đọc; ghi qua `sync_calendar_feed(feed, events, error)`, thay toàn bộ sự kiện của 1 lịch). API `/api/calendar/sync-ics` tải link bằng phiên của GV (không khoá bí mật), `node-ical` mở rộng lịch lặp −30 → +180 ngày.
  - `notifications` (kind `task`/`task_due`/`event`/`outlook`/`teaching`/`deadline`, `ref_id` chống trùng, GV chỉ được đánh dấu đã đọc / xoá). Trigger: được giao việc, bình luận, Chờ duyệt/Hoàn thành, lịch họp mới. `refresh_my_reminders()`: app gọi khi mở + mỗi 5 phút, tạo nhắc 24 giờ tới.
- `0012`: **Học kỳ & phân công giảng dạy của bộ môn** (đọc: thành viên; sửa: role `head` = trưởng/phó bộ môn, hoặc admin):
  - `dept_terms` (học kỳ của bộ môn, khác `semesters` riêng từng GV; 1 học kỳ hiện tại), `dept_offerings` (môn: mã môn tuỳ chọn, tên, tín chỉ, GV phụ trách môn), `dept_sections` (lớp học phần + GV dạy; GV chưa có tài khoản ghi `lecturer_name`). 1 môn nhiều lớp / nhiều GV, 1 GV nhiều lớp.
  - `dept_milestones` (đầu việc, phạm vi `term`/`course`/`section`, mục con, hạn). `dept_create_term` tạo sẵn 6 đầu việc (Phân lớp, Phân công giảng viên, Nộp điểm giữa kỳ, Nộp đề thi: đề/đáp án/biên bản/phiếu thẩm định, Chấm bài thi, Nộp điểm cuối kỳ) hoặc chép từ học kỳ cũ.
  - `dept_sync_term_tasks(term)` sinh `dept_tasks` (cột mới `term_id`/`milestone_id`/`offering_id`/`section_id`, khoá sau khi tạo) giao đúng người; chạy lại không trùng, giữ việc đã tick, lớp đổi GV thì đổi người phụ trách việc chưa xong.
  - Sau này: CTĐT → bảng môn theo **mã môn**, nối vào `dept_offerings.course_code`.
- `0013`: **File trên Cloudflare R2** (§2b): `r2_check(action, key, size)` kiểm quyền ghi / đọc / xoá theo đúng luật Storage cũ, kèm đuôi file + dung lượng; `dept_documents.storage` (`supabase` | `r2`); bài nộp ghi `"store":"r2"` trong từng phần tử `submissions.files`.
- `0014`: **Xuất lịch .ics sang app khác** (Google Calendar, Lịch iPhone/Mac, Outlook): `calendar_exports` (1 token 64 ký tự / GV, chỉ chủ thấy), `calendar_export_enable()` (tạo / tạo lại → link cũ hết hiệu lực), `calendar_export_disable()`, `calendar_export_items(token)` (gọi được không cần đăng nhập; buổi dạy, hạn nộp bài, hạn việc bộ môn mình phụ trách, lịch họp bộ môn, −60 → +240 ngày; không có tên / MSSV sinh viên; GV bị khoá → rỗng). Route `GET /api/calendar/export/<token>.ics` (`web/lib/ics-export.ts`, giờ UTC, nhắc trước 30 phút / 1 ngày). Nhập lịch Google (Gmail) dùng chung `calendar_feeds` với Outlook: "Địa chỉ bí mật ở định dạng iCal".
- `0015`: **Vai trò bộ môn linh hoạt + CTĐT**: bỏ luật "luôn còn ≥ 1 trưởng bộ môn"; admin tạo bộ môn thành *thành viên* chức danh "Giảng viên" nhưng vẫn quản lý (`can_manage_dept`, `is_dept_head` tính cả admin là thành viên). `dept_member_invites` + `dept_invite_member(dept, email, role, title)` / `dept_cancel_invite`: mời trước email đã được mời làm GV, đăng ký xong tự vào bộ môn (trigger trên `profiles`). **CTĐT:** `programs` (mã ngành, tên, khoá, hệ) → `program_courses` (mã môn duy nhất trong CTĐT, tên, tín chỉ, học kỳ, bắt buộc/tự chọn, LT/TH, khối kiến thức); thành viên đọc, người quản lý sửa; `import_program_courses(program, rows, replace)` (trùng mã → cập nhật); `my_program_courses()` cho ô "Chọn từ chương trình đào tạo" khi tạo lớp / thêm môn vào học kỳ bộ môn.
- `0016`: **Hạn nộp điểm + lịch dạy chung + Hôm nay**:
  - `grade_rules` (trường × hình thức thi `tap_trung`/`tieu_luan`/`van_dap`/`thuc_hanh`/`khac` → N ngày, ngày làm việc hoặc ngày lịch; trường `''` = mọi trường; admin / trưởng-phó BM sửa qua `can_edit_grade_rules()`), `add_business_days`, `grade_due_date(school, form, exam)`. Chưa nhập sẵn giá trị: Văn Hiến theo thư văn phòng khoa (tiểu luận 10 ngày làm việc, thi tập trung 15, vấn đáp nộp ngay) do thầy tự nhập; Hùng Vương chưa rõ.
  - `classes.exam_date/exam_form/grade_due_override/dept_section_id`, `dept_terms.school`, `dept_sections.exam_date/exam_form/grade_due_override`. Việc "Nộp điểm cuối kỳ…" sinh từ phân công tự lấy hạn (17:00 giờ VN) qua trigger. `my_grade_deadlines(from, to)` (bỏ lớp đã có việc bộ môn để không trùng), `calendar_export_grade_items(token)`, `refresh_grade_reminders()` (nhắc trước 3 ngày, 1 ngày, đúng ngày).
  - `department_members.share_schedule` + `dept_set_share_schedule`, `dept_teaching_schedule(dept, from, to)` (≤ 62 ngày, chỉ người bật chia sẻ, không có sinh viên); `dept_members` trả thêm `share_schedule`.
  - `my_today()` (buổi đã dạy chưa điểm danh 21 ngày gần nhất, đơn chờ duyệt, bài chưa chấm, khiếu nại điểm). `notifications` vào publication Realtime.
  - **Buổi học ghi đè giờ / phòng:** `sessions.start_time/end_time/period_from/period_to/note` (buổi dạy bù khác giờ lịch cố định). `lecturer_agenda`, `refresh_my_reminders`, `calendar_export_items`, `dept_teaching_schedule` dùng `coalesce(buổi, lịch cố định)`. Trigger `sessions_clear_override`: chỉ đổi ngày (không kèm giờ / ghi chú) thì xoá phần ghi đè.
  - File viết để **chạy lại vẫn an toàn** (`if not exists`, `drop … if exists`).
- `0017`: **AI đầu kỳ**: `sessions.topic` (nội dung buổi); `dept_sections.schedule` (jsonb, dạng `class_schedules`: weekday 0 = CN … 6 = T7) + `start_date` / `end_date`; `clean_section_schedule(jsonb)`; `dept_import_sections(term, rows)` (người quản lý bộ môn; khớp môn theo mã, không mã thì theo tên; trùng mã lớp thì cập nhật, không xoá; GV không phải thành viên bộ môn → chỉ ghi tên). Chạy lại vẫn an toàn.
- `0018`: **Hoàn thiện đợt 2**: `class_posts` (bảng tin lớp: GV chủ lớp sửa, SV trong lớp đọc; ghim); `classes.closeout` (jsonb, bước kết thúc học kỳ đã xong → thời điểm) + `class_closeout_mark(class, step, done)` (bước gk / de_thi / cham_thi / ck tự tick việc bộ môn tương ứng mà người gọi phụ trách, bỏ tick thì trả về Chưa làm); Web Push: `push_subscriptions` (≤ 10 thiết bị / GV), `push_config`, `notifications.pushed_at`, `push_subscribe` / `push_unsubscribe` / `push_run` / `push_drop` / `admin_push_status`, lịch pg_cron `so-lop-push` (nếu Supabase có pg_cron + pg_net). Chạy lại vẫn an toàn, giữ mã bí mật cũ.
- `0019`: **Lịch + email tự động**: lịch pg_cron `so-lop-calendar` (phút 7 và 37 mỗi giờ) gọi `POST /api/calendar/cron` kèm mã `push_config` → `cal_cron_feeds` / `cal_cron_store` đồng bộ mọi link `.ics` cũ hơn 25 phút kể cả khi không ai mở app (tối đa 10 lịch / GV); `my_items` (Việc của tôi: việc có / không hạn + lịch họp / sự kiện cá nhân, chỉ chủ thấy; hiện trên Thời khoá biểu, nhắc 24 giờ qua `refresh_item_reminders`, `push_run` gọi thêm); `mail_inboxes` (mã nhận email, `mail_inbox_enable/disable/set_auto`), `mail_items` (email đã nhận: chờ đọc / chờ duyệt / xong / bỏ qua / lỗi; nội dung chỉ giữ khi chưa đọc xong), `mail_ingest(token, messages)`, `mail_store(mail, summary, items, error, auto, token)` (tạo `my_items` + chuông, hoặc để chờ duyệt). Trang `/viec`.
- `0020`: **Email tự đọc lại** (thầy yêu cầu 14/12/2026): `mail_items.attempts` + `next_try_at`; `mail_store` lỗi → tăng lượt, hẹn đọc lại giãn cách 5, 10, 20… phút (tối đa 6 giờ), thôi sau 8 lần; lịch pg_cron `so-lop-mail` (phút 3, 13, 23… mỗi giờ) gọi `POST /api/mail/cron` kèm mã `push_config` → `mail_cron_pending` (email chờ đọc / lỗi tới giờ, nhận trong 7 ngày, giữ chỗ 15 phút) / `mail_cron_store` (lưu bằng mã nhận email của chủ). `web/lib/ai.ts`: lỗi tạm thời của Google (429 / 5xx) thì đợi rồi thử lại, vẫn lỗi thì thử model dự phòng; đọc email dùng `fast` (bớt suy nghĩ). `/api/mail/inbound` đọc 3 email song song.
- `0021`: **Hỏi đáp tự động cho sinh viên cố vấn** (thầy yêu cầu 14/12/2026): `qa_channels` (trang hỏi đáp, mã link `/hoi/<mã>`, gắn bộ môn → thành viên cùng trả lời), `qa_faqs` (câu hỏi thường gặp, sinh viên thấy câu đang hiện), `qa_sources` (tài liệu nguồn chỉ AI đọc), `qa_questions` (câu hỏi, mã riêng `token` để sinh viên xem lại; giảng viên đọc qua `qa_list`, không đọc bảng), `qa_mutes`. Sinh viên không đăng nhập: `qa_channel_public`, `qa_ask` (tối đa 40 câu / trang / 10 phút), `qa_tickets`, `qa_feedback`; máy chủ `/api/hoi/ask` gọi `qa_kb` / `qa_store_ai` bằng mã câu hỏi. Câu AI không trả lời được → `pending` + chuông loại `qa` (ràng buộc `notifications_kind_check` thêm `'qa'`) cho chủ trang + thành viên bộ môn; câu kẹt "AI đang đọc" quá 3 phút tự chuyển `pending`. Giảng viên: `qa_my_channels`, `qa_claim` (giữ chỗ 30 phút), `qa_answer` (tuỳ chọn lưu thành câu hỏi thường gặp), `qa_set_status`, `qa_update_channel`, `qa_regen_code`, `qa_set_notify`.
- `0022`: **Dọn cảnh báo an toàn / hiệu năng** (rà soát 14/12/2026): mọi hàm `public` (trừ của extension) cố định `search_path = public, extensions, pg_temp`; chỉ mục cho mọi khoá ngoại chưa có (`<bảng>_<cột>_fk_idx`, vòng lặp nên phủ cả bảng của file chạy trước); thu `EXECUTE` của `notify_*` (hàm trigger); `app_schema_version()` = 22 (file sau nâng số này). Không đổi dữ liệu. Chạy lại vẫn an toàn; chạy file hỏi đáp sau file này thì chạy lại file này. Trang Quản trị có thẻ **Tình trạng hệ thống** (`web/lib/system-status.ts`): dò file SQL nào chưa chạy (mỗi file một bảng / cột / hàm), khoá Gemini / R2 / VAPID (báo đúng tên biến thiếu), lịch tự đồng bộ, số quy định hạn nộp điểm. Khi thêm file nâng cấp mới, thêm 1 dòng vào `SQL_STEPS`.
- `0023`: **Việc kiểu Notion + báo cáo tháng**: `my_item_types` (loại việc riêng của từng GV, chỉ người tạo thấy; `in_report` = app tự tick báo cáo cho việc mới thuộc loại này); `my_items` thêm `type_id`, `status` (todo / doing / done, trigger `my_items_status_sync` giữ khớp với `done_at` vì mã cũ chỉ đổi `done_at`), `in_report`; `dept_task_assignees.in_report` chỉ đổi qua `dept_task_set_report` (mỗi người phụ trách tự tick của mình); `my_report(p_from, p_to)` trả jsonb {sessions, dept_tasks, items}: buổi đã dạy (bỏ buổi `note` bắt đầu bằng "Nghỉ" và buổi chưa tới ngày) + việc đã tick (xong trong kỳ hoặc còn dở), tối đa 3 tháng. `app_schema_version()` = 23. Trang `/viec` đọc được cả khi chưa chạy 0023 (tự lùi về cột cũ, ẩn loại / trạng thái / tick). Trang `/viec/bao-cao` dựng bản nháp (`web/lib/report.ts`), sửa được, giữ bản sửa trong localStorage, chép hoặc tải .doc; không gửi đi đâu.
- `0027`: **Kho minh chứng gắn với công việc** (thầy duyệt 17/12/2026; 0024–0026 xem file migration): bảng `evidence` (file hoặc link; `item_id` → `my_items` hoặc `task_id` → `dept_tasks`, hoặc không gắn việc; loại `category` quyet_dinh / giay_moi / anh / xuat_ban / toan_van / chung_nhan / bien_ban / khac; `happened_on`, `note`). Quyền: người tải lên xem / sửa / xoá; minh chứng của công việc bộ môn thì trưởng / phó bộ môn và quản trị **chỉ xem** (`evidence_visible`); thành viên khác không thấy. Chỉ sửa được cột mô tả (quyền theo cột). Xoá việc → minh chứng còn trong kho (`on delete set null`). File: `mc/<id người tải lên>/<ngẫu nhiên>_<tên file>` trên R2 (nhánh mới của `r2_check`) hoặc bucket riêng tư `evidence`, 50 MB/file. Không có cột cho CCCD, số tài khoản, không có dữ liệu sinh viên. Giao diện: khung Minh chứng trong việc (`/viec`, nút khiên) và trong công việc bộ môn, trang `/viec/minh-chung` (`web/components/evidence.tsx`, `web/lib/evidence.ts`). `app_schema_version()` = 27. Bước sau: gắn thẻ người cùng làm + xác nhận, AI đọc minh chứng, xuất ZIP / Excel.
- `0028`: **Gắn thẻ người cùng làm vào minh chứng** (17/12/2026): cột `evidence.owner_role`, `owner_share`; bảng `evidence_tags` (giảng viên cùng bộ môn với người tải lên qua `user_id`, trạng thái `cho` / `xac_nhan` / `tu_choi`; hoặc người ngoài chỉ ghi `name`, không cần xác nhận; vai trò chu_tri / tac_gia_chinh / dong_tac_gia / huong_dan / thanh_vien / khac, `share` %). Chỉ người tải lên gắn / gỡ thẻ; chỉ người được gắn thẻ đổi trạng thái (trigger `evidence_tags_guard`). Người được gắn thẻ **đã xác nhận** thì xem và mở file (sửa `evidence_read`, `evidence_can_read`), không sửa / xoá được; khi đang chờ chỉ thấy tóm tắt qua `my_pending_evidence()`. Thông báo trong app loại `evidence` (`evidence_tags_notify`, không gửi email). RPC `my_colleagues()`, `evidence_tag_names(p_evidence)`. Giao diện: nút Gắn thẻ trên dòng minh chứng, Gắn thẻ cả việc, mục Chờ xác nhận ở `/viec/minh-chung` (`web/components/evidence-tags.tsx`). `app_schema_version()` = 28.
- `0029`: **Đợt kê khai cuối năm** (17/12/2026): bảng `declarations` (đợt: tên, từ ngày, đến ngày) và `declaration_lines` (phần `giang_day` / `nckh` / `huong_dan` / `hanh_chinh` theo BM01-QTGLV, mã mục, nội dung, ĐVT, số lượng × định mức hoặc số giờ nhập tay, `evidence_ids` trỏ tới Kho minh chứng, `evidence_note`). Chỉ chủ đợt đọc / ghi (RLS `declarations_own`, `declaration_lines_own`, giảng viên). Trigger `declaration_lines_touch` (không cho đổi chủ / đợt, cập nhật `updated_at`), `declarations_guard`. Tổng giờ chuẩn = I + II/3 + III + IV/3 tính ở `web/lib/declaration.ts` (danh mục định mức phần III, IV lấy từ BM01). Giao diện `/viec/ke-khai` (`web/components/declaration.tsx`): thêm dòng từ danh mục, gắn minh chứng, minh chứng trong kỳ chưa kê khai, xuất Excel bản nháp BM01 (Mã CBGD để trống, cột MC khớp số file ZIP) và ZIP minh chứng. `app_schema_version()` = 29.
- `0030`: **Tổng hợp cho trưởng bộ môn** (17/12/2026): RPC `dept_evidence_summary(p_dept, p_from, p_to)` (security definer, chỉ `is_dept_head` hoặc quản trị) trả số liệu từng thành viên trong kỳ: số minh chứng tự tải lên và theo loại, số thẻ đã xác nhận / đang chờ, đợt kê khai gần nhất và giờ I–IV, tổng giờ chuẩn. Không trả tên file, ghi chú hay nội dung dòng kê khai. Tab "Minh chứng & kê khai" ở `/bo-mon` chỉ hiện với trưởng bộ môn / quản trị (`web/components/dept/evidence-summary.tsx`, `web/lib/dept-summary.ts`), xuất Excel. `app_schema_version()` = 30.
- `0031`: **Lịch xuất thêm** (17/12/2026): `calendar_export_items` (link lịch riêng ở Cài đặt, 0014) trả thêm Việc của tôi có hạn / lịch cá nhân (không kèm ghi chú), ngày thi từng lớp (cả ngày) và hạn nộp điểm từng lớp (`class_grade_due`, cả ngày, nhắc 9 giờ sáng hôm trước). Để Google Calendar, widget lịch iPhone và lịch Mac hiện đủ hạn chót. `app_schema_version()` = 31.
- `0032`: **Bỏ hạn nộp điểm bị lặp** (17/12/2026): viết lại `calendar_export_items` như 0031 nhưng bỏ nhánh `gradedue-`, vì route `/api/calendar/export` đã lấy hạn nộp điểm từ `calendar_export_grade_items` (0016, bỏ lớp đã có việc bộ môn "Nộp điểm cuối kỳ"). `app_schema_version()` = 32.
- `0033`: **Nhắc việc gửi lại khi lỗi** (17/12/2026): `push_run` không còn đánh dấu `pushed_at` trước khi gửi; route `/api/push/run` gọi `push_mark_sent(secret, ids)` cho thông báo đã gửi được, lỗi tạm thời thì lần chạy sau gửi lại (trong 6 giờ). `app_schema_version()` = 33.
  - Dùng lại kho (17/12/2026, không có SQL): trang `/viec/minh-chung` lọc theo khoảng ngày diễn ra, **Xuất bảng kê Excel** (xlsx, không có cột CCCD / số tài khoản) và **Tải ZIP** các file đang lọc (thư viện `fflate`, tên file `003_<tên>.pdf` trùng cột STT), tổng hợp theo người tải lên cho trưởng / phó bộ môn (`web/lib/evidence-export.ts`). Báo cáo tháng liệt kê minh chứng có ngày diễn ra trong tháng (`fetchReport` đọc thêm bảng `evidence`, chưa chạy 0027 thì bỏ qua).

## 5. Ràng buộc bắt buộc

1. **Email:** app **không gửi email và không dùng email của sinh viên** (thầy chốt 08/12/2026): không SMTP, không nút gửi email, nhập danh sách lớp **không lưu email**. Sinh viên tự xem thông tin của mình ở Cổng sinh viên (đăng nhập bằng MSSV).
2. **Điểm phải khớp hệ thống cũ.** Công thức theo `docs/LEGACY_LOGIC.md` §3; `web/lib/grading/compute.ts` phải cho cùng kết quả với `v_grades` (có kiểm thử đối chiếu chéo). Không tự "cải tiến" công thức; đổi thì hỏi thầy trước.
3. **Phản hồi dưới 0,5 giây:** mỗi màn hình chỉ tải dữ liệu của 1 lớp (hoặc 1 khoảng ngày cho lịch); ghi theo kiểu optimistic; tính điểm bằng view/hàm SQL có chỉ mục.
4. Không đưa khoá bí mật vào repo (repo công khai). Khoá publishable là ngoại lệ có chủ đích.
5. Không đưa dữ liệu sinh viên thật vào repo: chỉ dữ liệu giả (`create_demo_class`). Dữ liệu thật do Claude A nhập thẳng vào Supabase.
6. Làm từng bước. Xong mỗi bước thì dừng, tóm tắt cho thầy và chờ duyệt rồi mới làm bước sau.
7. Việc không thể hoàn tác (xoá dữ liệu, đổi schema đã có dữ liệu thật, xoá file Storage) phải hỏi thầy trước.
8. **Dung lượng:** file mới lưu trên Cloudflare R2: 10 GB miễn phí, vượt mức khoảng 0,015 USD/GB/tháng, tải xuống không tính phí. Nếu chưa cấu hình R2 thì dùng Supabase Storage gói Free, 1 GB tổng. Tối đa 50 MB/file, mặc định 20 MB/file, khuyến khích PDF. Theo dõi ở trang Admin; gần đầy thì báo thầy.

## 6. Không làm (non-goals)

Email thông báo / nhắc việc tự động (xem §5.1; nhắc việc đi qua chuông thông báo trong app + Web Push, sau này Zalo), nhắn tin, thanh toán, chấm bài tự động bằng AI, tích hợp hệ thống đào tạo của trường, app native, Three.js/WebGL. Quay số gọi tên chỉ là tính năng phụ.

## 7. Hệ thống giao diện Galaxy & Mirror (3D Glassmorphism)

> **15/12/2026: thầy đổi sang giao diện Sáng tối giản** (bản mẫu duyệt trên Claude Design: nền #F7F7F5, thẻ trắng viền #E4E4E0, chữ #16181D, màu nhấn xanh ngọc #0F766E, chữ Be Vietnam Pro). Cách làm trong `web/app/globals.css`: giữ tên lớp cũ, **đảo bảng màu** (`--color-white` = màu chữ, các sắc 50↔950, 100↔900, 200↔800, 300↔700, 400↔600) nên `text-slate-300`, `border-white/10`, `bg-white/[0.04]`… tự thành chữ đậm / viền mảnh / nền xám nhạt trên nền sáng; `galaxy-*` là màu nền sáng, `mirror` / `mirror-dense` là thẻ trắng phẳng, không blur, không hành tinh. Code mới viết như cũ; cần trắng thật (nền QR, chữ trên nút đậm) thì dùng `#fff`. Phần §7.1–7.2 dưới đây là thiết kế cũ, chỉ để tham khảo.

### 7.1 Màu & vật liệu
- **Nền Deep Galaxy:** gradient `#060818 → #0B0F29`; quầng tinh vân mờ ở các góc: Tím `#7C3AED`, Cyan `#06B6D4`, Magenta `#EC4899`, `opacity 0.15–0.25`, `blur` lớn; starfield bằng CSS thuần (nhiều `radial-gradient` / `box-shadow`), trôi rất chậm (≥ 120 s/vòng). Nền là **một lớp `position: fixed`** duy nhất, không vẽ lại khi cuộn.
- **Frosted Mirror** (thẻ lớp, sidebar, modal, khung lịch): `bg-white/[0.04] backdrop-blur-xl border border-white/15 border-t-white/30 border-l-white/25`, bo góc `rounded-2xl`.
- **Specular sheen:** khi hover thẻ lớp / nút chính, một vệt sáng chéo (`linear-gradient` trắng ~12%) lướt qua bề mặt, 600–800 ms.
- **Chữ:** `#F8FAFC` (chính), `slate-300` (phụ), `slate-400` (mờ). Màu nhấn: cyan `#06B6D4` (hành động), emerald `#34D399` (thành công/đã lưu), amber (cảnh báo/nộp trễ), rose (lỗi/cấm thi), violet (đang chọn).

### 7.2 3D nhẹ
- **Tilt card** (thẻ lớp ở Dashboard): `perspective: 1000px`, `rotateX/rotateY` tối đa **±5°** theo vị trí chuột, bóng `shadow-[0_20px_50px_rgba(8,112,184,0.2)]`. Chỉ trên thiết bị có chuột (`(hover: hover) and (pointer: fine)`).
- **Spatial transitions:** đổi tab học kỳ, mở lớp, mở modal: `scale 0.96 → 1`, `opacity 0 → 1`, **200 ms**.
- Tôn trọng `prefers-reduced-motion`: tắt tilt, sheen, starfield trôi; chỉ giữ fade.

### 7.3 Vùng dữ liệu dày đặc (ưu tiên tốc độ & dễ đọc)
- **Bảng điểm (150+ SV) và Thời khoá biểu** dùng kính tối đặc `bg-[#0D122B]/85`, chữ `#F8FAFC`, số `tabular-nums`. **Không** đặt `backdrop-blur` trên từng dòng/ô (chỉ trên khung ngoài), không animation theo từng ô.
- **Bảng điểm:** mặc định sắp theo MSSV tăng dần (bấm tiêu đề MSSV / Họ tên để đổi); mọi cột điểm 2 chữ số thập phân; %TT/%CK hiện `100%`; nhóm cột Sinh viên | Chuyên cần | Giữa kỳ | Cuối kỳ | Trạng thái ngăn bằng `border-r border-white/10`; ô nhóm là badge chọn nhanh; nút **Quản lý nhóm** (thêm nhóm, đề tài, điểm nhóm, chia tự động).
- **Nhập điểm kiểu Excel:** `Enter` / `↓` xuống dòng, `↑` lên dòng, `Tab` / `Shift+Tab` sang ô bên, `Esc` huỷ. Tự lưu khi rời ô; lưu xong ô loé viền `ring-emerald-400/50` (~800 ms); lỗi thì viền rose + trả giá trị cũ.
- **Floating Mirror Dock:** hiện ở đáy màn hình khi chọn ≥ 1 sinh viên (checkbox): "Xuất Excel", "Xuất CSV", "Bỏ chọn".
- **Cổng sinh viên:** vùng kéo-thả **Glowing Dropzone** (viền cyan phát sáng khi kéo file vào, nảy nhẹ 3D khi thả), hiện tiến trình tải, nhãn Đúng hạn/Nộp trễ ngay sau khi nộp. Mobile-first.

### 7.4 Component nền tảng (`web/components/ui/`)
`GalaxyBackground`, `MirrorCard` (có prop `tilt`, `sheen`, `dense`), `GalaxyButton` (primary/secondary/ghost/danger), `HoloBadge` (tone), `FloatingDock`, `GlowDropzone`, `MirrorDialog`, `MirrorInput`/`MirrorSelect`. Dựa trên shadcn/ui khi phù hợp; icon `lucide-react`.

### 7.5 Khả năng tiếp cận
Tương phản chữ ≥ 4.5:1 trên nền kính; focus ring rõ (`ring-cyan-400/60`); mọi nút icon có `aria-label`; không truyền đạt thông tin chỉ bằng màu (kèm chữ "Nộp trễ", "Cấm thi"…).

## 8. Lộ trình

**Bước 1 — Kiến trúc DB + CLAUDE.md** ✅ (08/12/2026): `0004_multitenant_storage.sql`, `setup_all.sql`, kiểm thử PGlite + kiểm thử tích hợp Storage trên Supabase local (`supabase/tests/storage.integration.mjs`).

**Bước 2 — Design system** ✅ (08/12/2026): `globals.css` (`@theme` màu/bóng/keyframes), cài shadcn/ui + framer-motion + lucide-react, các component §7.4; áp vào các màn hình hiện có (đăng nhập, Trung tâm lớp học, Tạo lớp, Bảng điểm) mà không làm chậm bảng điểm. *(Chưa cài shadcn/ui: các component tự viết theo đúng phong cách, chưa cần Radix; thêm shadcn khi cần combobox/popover phức tạp.)*

**Bước 3 — Admin + Dashboard giảng viên** ✅ (08/12/2026, thêm `0006_lock_lecturer.sql`: GV bị khoá không đọc được dữ liệu cũ qua API, admin vẫn thấy để mở khoá): trang `/admin` (mời / khoá giảng viên, thống kê, dung lượng Storage); Dashboard: tạo học kỳ, tạo lớp mới (thêm bước lịch học cố định: thứ, tiết/giờ, phòng, ngày bắt đầu–kết thúc → `apply_class_schedule`), **thời khoá biểu tuần/tháng** + danh sách hạn chót sắp tới (`lecturer_agenda`).

**Bước 4 — Chi tiết lớp + Cổng sinh viên** ✅ (08/12/2026, thêm `0008_student_portal.sql`; kèm đơn từ, % đóng góp, xác nhận điểm, cài đặt lớp): import Excel SV, điểm danh nhanh (+ QR), bảng điểm inline-edit (chọn nhiều → Floating Dock), tab Bài tập/Form (tạo, công bố, hạn chót, trừ trễ, xem/tải file bằng signed URL ngay từ bảng điểm); Cổng SV: đăng nhập, nộp file (Glowing Dropzone), điền form, tra cứu điểm.

**Bước 5 — Không gian Bộ môn** ✅ chờ thầy duyệt (09/12/2026, `0010_department.sql`): trang `/bo-mon` với các tab Tổng quan · Công việc (Kanban kéo thả kính + Danh sách, danh mục màu, đính kèm, trao đổi, checklist) · Lịch làm việc (tháng, bật kèm hạn công việc và lịch dạy) · Tài liệu (thư mục, file, link Drive) · Thành viên. Hạn chót công việc hiện trên `/lich` và Dashboard.

**Bước 6 — Lịch Outlook + thông báo** ✅ chờ thầy duyệt (09/12/2026, `0011_calendar_notifications.sql`; thầy chốt: chưa có Zalo OA, Outlook lấy qua `.ics`, gộp Bước 5 + 6 deploy một lần): trang `/cai-dat` (kết nối lịch `.ics`, bật thông báo trên thiết bị); lịch Outlook trên `/lich` (tự đồng bộ khi mở nếu cũ hơn 30 phút + nút "Đồng bộ ngay"); chuông thông báo trên thanh tiêu đề; nút "Copy cho nhóm Zalo" (công việc, lịch họp, tóm tắt tuần). **Không** nhắc qua email. Còn lại, chờ thầy: Web Push khi đã tắt app (§9.5), Zalo OA ZNS (§9.6), Microsoft Graph 2 chiều (§9.7).

**Bước 7 — Học kỳ & phân công giảng dạy** ✅ chờ thầy duyệt (09/12/2026, `0012_dept_terms.sql`): tab "Học kỳ & phân công" ở `/bo-mon`: phân công (theo môn / theo giảng viên), đầu việc học kỳ, nút "Chia việc theo phân công", bảng tiến độ đầu việc × môn / lớp có tick hoàn thành. Bộ môn hiện có: Bộ môn Marketing (Khoa Quản trị kinh doanh - Marketing), 4 giảng viên. Vai trò `head` hiển thị là "Quản lý bộ môn (trưởng / phó)".

**Bước 8 — Lưu file trên Cloudflare R2** ✅ chờ thầy duyệt (09/12/2026, `0013_r2_files.sql`): bài nộp và tài liệu bộ môn tải thẳng lên R2 bằng link ký sẵn, xem / tải bằng link 1 giờ; có % tiến trình; chưa cấu hình thì vẫn dùng Supabase Storage. Cần thầy tạo bucket + khoá R2 và nhập 4 biến trên Vercel (§2b).

**Bước 9 — Lịch Google + xuất lịch** ✅ chờ thầy duyệt (10/12/2026, `0014_calendar_export.sql`): `/cai-dat` có 2 nguồn nhập lịch (Outlook / Google-Gmail, kèm hướng dẫn từng bước) và mục "Xuất lịch sang app khác" (link .ics riêng + nút mở thẳng Google Calendar, Lịch iPhone/Mac, Outlook).

**Bước 10 — CTĐT + vai trò bộ môn** ✅ chờ thầy duyệt (10/12/2026, `0015_dept_roles_programs.sql`): tab "Chương trình đào tạo" ở `/bo-mon` (tạo CTĐT, nhập Excel tự nhận cột tiếng Việt + dòng nhóm "Học kỳ n" / "Khối kiến thức", file mẫu, xuất Excel, sửa tay); ô chọn môn từ CTĐT ở "Tạo lớp mới" và "Thêm môn" của học kỳ bộ môn; mời trước thành viên bộ môn bằng email; bỏ tên thầy khỏi thanh tiêu đề; link mời / link xuất lịch luôn dùng địa chỉ chính `https://so-lop-two.vercel.app` khi mở từ bản xem trước (`publicOrigin()` trong `web/lib/brand.ts`).

**Bước 11 — Đợt cải tiến** ✅ chờ thầy duyệt (11/12/2026, `0016_grade_due_shared_schedule.sql`, danh sách ở `docs/de-xuat-cai-tien-2026-12-11.md`; làm mục 1, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 16): hạn nộp điểm tự tính (Cài đặt lớp, phân công bộ môn, tab "Hạn nộp điểm", trang Quản trị, Thời khoá biểu, link lịch xuất, chuông nhắc); lịch dạy chung bộ môn (tự bật chia sẻ, lọc theo người, cảnh báo trùng giờ khi tạo lịch họp); ô "Hôm nay" ở Dashboard; điểm danh 1 chạm trên điện thoại; tạo lớp từ phân công (điền sẵn); xuất cả lớp ra Excel 6 trang; cảnh báo mã / tên môn lệch CTĐT + số lớp đang mở trong tab CTĐT; trang lỗi / 404 tiếng Việt; PWA (manifest màu Galaxy + `public/sw.js` tối giản, không lưu đệm API); CI GitHub Actions (`.github/workflows/web-ci.yml`); bàn phím số; chuông nhận đẩy Realtime; AI Gemini (cần khoá, §2): đọc CTĐT từ PDF / Word, báo nghỉ / dạy bù / đổi phòng từ tin nhắn hoặc ảnh chụp, tạo công việc từ ảnh chụp. Bấm thử: `web/e2e/`.

**Bước 12 — AI đầu kỳ** ✅ chờ thầy duyệt (11/12/2026, `0017_ai_dau_ky.sql`; thầy duyệt mục 1, 2, 4 trong danh sách đề xuất AI): nhập phân công từ file của khoa (Bộ môn → Học kỳ & phân công → "Nhập từ file (AI)") + "Tạo n lớp của tôi trong Sổ lớp" (lịch học điền sẵn; phân công hiện lịch học từng lớp); tab "Buổi học" ở lớp (nội dung từng buổi, sửa tay, "Nhập đề cương (AI)"); "Soạn thông báo (AI)". Bấm thử: `web/e2e/smoke-ai-dau-ky.cjs`.

**Bước 13 — Hoàn thiện đợt 2** ✅ chờ thầy duyệt (11/12/2026, `0018_hoan_thien.sql`; thầy duyệt toàn bộ danh sách A + mục B 1, 2, 3, 4, 5, 7, 10, 11): giao diện điện thoại (thông tin lớp gọn, tab cuộn có mũi tên, bỏ blur / sao trôi trên di động, ô chọn to hơn, thẻ Cài đặt gập lại `FoldCard`), báo lỗi "cần chạy file SQL mới" dễ hiểu; **Bảng tin lớp** (GV đăng / ghim, AI soạn → đăng thẳng; SV xem ở Cổng SV, kèm tab Lịch học); **Lên lớp hôm nay** (`/len-lop`: ghi chú buổi, QR, điểm danh tay, gọi tên ngẫu nhiên); **Tiến trình** của lớp (đầu kỳ tự nhận, cuối kỳ theo thứ tự thầy chốt: bảng điểm GK + sổ lên lớp → nhập điểm hệ thống → nộp đề thi → chấm thi → điểm CK) + **Tiến trình học kỳ** cho mọi lớp; **nhập danh sách lớp từ ảnh / PDF bằng AI**; Bộ môn: tiến độ theo giảng viên, lọc, chép nhắc việc quá hạn; **Web Push** (§2). Chưa làm: B6, B8 (thầy không cần), B9 (chờ file mẫu của thầy). Bấm thử: `web/e2e/smoke-hoan-thien.cjs`.

**Bước 14 — Lịch + email tự động** ✅ chờ thầy duyệt (14/12/2026, `0019_lich_mail_tu_dong.sql`; thầy yêu cầu làm luôn không hỏi): lịch ngoài tự đồng bộ nền 30 phút / lần; Cài đặt thêm nguồn "Lịch sự kiện của trường"; trang **Việc của tôi** (`/viec`, menu mới): việc + lịch cá nhân, "Đọc email (AI)" (dán / ảnh / .eml / .ics), hộp "Email đã đọc" (duyệt / đọc lại / bỏ qua), mục "Tự động" (script Gmail, hướng dẫn Outlook trường: quy tắc chuyển tiếp → Gmail, lỗi 5.7.520 thì chuyển tiếp tay / dán / nhờ IT). Không làm Microsoft Graph / Gmail API: cần IT trường cấp quyền (Graph) hoặc Google thẩm định bảo mật (Gmail API phạm vi hạn chế). Bấm thử: `web/e2e/smoke-lich-mail.cjs`.

**Bước 14b — Email tự đọc lại** ✅ chờ thầy duyệt (14/12/2026, `0020_email_tu_doc_lai.sql`): lần cài đầu, Gemini quá tải (503) làm 10 / 12 email nằm ở "lỗi" / "chờ đọc". Nay sổ lớp tự đọc lại 10 phút / lần, thử lại khi Google quá tải, chuyển model dự phòng; hộp "Email đã đọc" ghi giờ tự đọc lại.

**Bước 15 — Hỏi đáp tự động cho sinh viên cố vấn** ✅ chờ thầy duyệt (14/12/2026, `0021_hoi_dap.sql`): trang công khai `/hoi/<mã>` (không cần tài khoản): câu hỏi thường gặp, gửi câu hỏi → Gemini trả lời chỉ dựa trên câu hỏi thường gặp + tài liệu nguồn giảng viên đăng (che MSSV / email / số điện thoại; hỏi việc riêng như điểm, xin phép thì không trả lời); không trả lời được → hàng chờ + chuông. Sinh viên xem lại câu của mình bằng mã lưu trên máy, bấm "Đã rõ" / "Chưa rõ, hỏi giảng viên". Trang giảng viên `/hoi-dap` (menu mới "Hỏi đáp"): Chờ trả lời (Nhận trả lời, lưu thành câu hỏi thường gặp), Đã trả lời (xem lại máy trả lời), Câu hỏi thường gặp (thêm, nhập Excel), Tài liệu nguồn (dán / Word), Chia sẻ & cài đặt (link, QR, bật/tắt AI, đóng trang, tắt chuông). Chưa có khoá Gemini: mọi câu vào hàng chờ, kèm gợi ý câu hỏi thường gặp gần giống. **Ngoại lệ AI:** câu hỏi do sinh viên tự gõ được gửi Gemini (đã che MSSV / email / số điện thoại), không kèm tên, lớp hay thông tin liên hệ.

**Sau đó:** chuyển dữ liệu 4 lớp IMC (MAR42106–42109) và đối chiếu 100% với phiếu điểm (Claude A).

## 9. Câu hỏi chờ thầy chốt

1. ~~Email thông báo điểm~~ — đã chốt: không dùng email (§5.1).
2. ~~Sinh viên đăng nhập~~ — đã chốt: MSSV + mật khẩu, kích hoạt lần đầu bằng MSSV + họ tên (0009). Rủi ro còn lại: người biết MSSV + họ tên của bạn khác có thể kích hoạt trước; bạn thật báo GV bấm "Đặt lại".
3. ~~**Dung lượng**~~: đã chốt 09/12: lưu file trên Cloudflare R2 (§2b). Còn hỏi: có muốn nâng trần 50 MB/file (R2 cho phép lớn hơn) không.
4. **Email phiếu điểm:** yêu cầu 09/12 nói "chỉ giữ lại gửi email thủ công khi giảng viên bấm gửi phiếu điểm cho sinh viên", nhưng 08/12 thầy đã chốt không dùng / không lưu email sinh viên (§5.1) và nút đó đã bị gỡ. Giữ §5.1 cho tới khi thầy xác nhận lại.
5. ~~**Khoá bí mật cho nhắc việc khi đã tắt app**~~ — đã chốt 11/12/2026: Web Push bằng VAPID + pg_cron, không cần service_role (§2). Ghi chú cũ: hiện chuông + thông báo của trình duyệt chỉ chạy khi app đang mở. Web Push cần `VAPID_PRIVATE_KEY`; nhắc theo giờ (cron) phải đọc hạn chót của mọi giảng viên ở phía máy chủ → cần khoá `service_role` (hoặc Edge Function + pg_cron). Cả hai chỉ để ở biến môi trường Vercel/Supabase, không vào repo. Cần thầy đồng ý (§2).
6. **Zalo OA ZNS:** thầy chưa có Zalo OA (09/12) → tạm dùng nút "Copy cho nhóm Zalo". Khi có: cần Zalo OA doanh nghiệp đã xác thực, mẫu ZNS được Zalo duyệt, tính phí theo tin, và **số điện thoại** của giảng viên.
7. **Outlook Graph (2 chiều + đọc email Outlook trực tiếp):** cần đăng ký ứng dụng Azure AD (Entra ID) và thường cần quản trị IT của trường đồng ý quyền `Calendars.Read` / `Mail.Read`, kèm khoá bí mật trên Vercel + lưu refresh token. Đã làm bản chỉ đọc qua link `.ics`, đồng bộ nền 30 phút (0019) và email qua Gmail; nếu trường tắt "Xuất bản lịch" hoặc chặn chuyển tiếp email ra ngoài (lỗi 5.7.520) thì phải nhờ IT.

## 10. Tiêu chí nghiệm thu

- Tạo một lớp mới (chép cấu hình từ lớp cũ, lịch học cố định, import 150 sinh viên) trong dưới 2 phút.
- Sửa một ô điểm thì GK/CK của bạn đó cập nhật trong dưới 0,5 giây; cuộn bảng 150 dòng mượt trên MacBook và iPhone.
- Điểm 4 lớp IMC sau khi chuyển dữ liệu khớp 100% với phiếu điểm (Claude A đối chiếu).
- Giảng viên này không xem được bất kỳ dữ liệu / file nào của giảng viên khác (có kiểm thử).
- Bài nộp ghi đúng `submitted_at`, nhãn Đúng hạn/Nộp trễ, điểm trừ trễ theo cấu hình. Đơn trùng bị chặn ở tầng database.
- Dùng tốt trên iPhone (Safari) và Mac (Chrome/Safari); `prefers-reduced-motion` được tôn trọng.

## 11. Kiểm thử

- `cd web && npm test`: vitest — công thức điểm, import Excel, database trên PGlite (RLS, vai trò, lịch, trễ hạn, form, admin).
- R2: chạy app với `R2_ENDPOINT=http://127.0.0.1:54321/storage/v1/s3 R2_REGION=local` + khoá S3 của Supabase local (`npx supabase status`) để thử link ký sẵn mà không cần tài khoản Cloudflare.
- `supabase/tests/storage.integration.mjs`: Storage + nộp bài + đa giảng viên trên Supabase local (`npx supabase start`, cần Docker).
- Trước khi giao: `npm run lint`, `npx tsc --noEmit`, `npm run build`, và bấm thử luồng chính trên trình duyệt (Playwright, `web/e2e/`, chỉ trên Supabase local). GitHub Actions (`web-ci`) tự chạy lint, tsc, test, build cho mỗi PR.
