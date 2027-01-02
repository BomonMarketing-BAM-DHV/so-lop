# HANDOFF_LOG — nhật ký bàn giao giữa Claude A và Claude B

Mỗi bên đọc file này khi bắt đầu phiên làm việc, và thêm một mục **ở đầu danh sách** khi kết thúc. Mẫu ghi ở `COLLAB.md`.

## 2027-01-02 (đợt 2) · Claude B — Thanh menu dưới điện thoại: nảy + giọt nước (không có SQL)
- Thầy Kiên: "Làm trên điện thoại luôn". Xem CLAUDE.md §7 (02/01/2027). Kiểm tra qua CI; chưa bấm thử trên điện thoại.

## 2027-01-02 · Claude B — Thanh menu trái kiểu Dock macOS + giọt nước (không có SQL)
- Thầy Kiên: thanh công cụ "dạng như macbook hoặc những giọt nước đưa vào tự nó bung ra", chọn "Làm cả giọt nước". Xem CLAUDE.md §7 (02/01/2027). Chỉ máy có chuột; tắt khi giảm chuyển động / mức Nhẹ / Tắt (còn nhãn tên trang). Kiểm tra qua CI (lint, tsc, test, build); chưa bấm thử trên trình duyệt.

## 2027-01-01 · Claude B — Đi sâu từng trang: phím tắt, đầu trang lớp gọn, điểm danh bằng phím, Bảng tin nhanh (không có SQL)
- Thầy Kiên "tiếp tục làm việc". Xem CLAUDE.md §7 (01/01/2027). Thử bằng Playwright trên Supabase local: phím 2/5 đổi nhóm, C/V ghi đúng, ? mở bảng phím, mẫu tin + Ctrl Enter đăng được, N ở Việc / Nghỉ bù đúng; không lỗi trang.

## 2026-12-31 (đêm, đợt 2) · Claude B — Neon có tương tác riêng (không có SQL)
- Thầy Kiên: Neon "không thể hiện ra được điều gì", muốn đổi con trỏ, cách nội dung xuất hiện, khối tương tác. `components/neon-fx.tsx` + CSS cuối `globals.css` (xem CLAUDE.md §7). Thử bằng Playwright trên Supabase local: con trỏ, nghiêng, hút, vòng sáng chạy; Sáng không bị ảnh hưởng; iPhone không có con trỏ riêng, không tràn ngang; không lỗi trang.
- Kèm: Tổng quan coi buổi hôm nay chưa xếp giờ là buổi tiếp theo (PR riêng trước đó).

## 2026-12-31 (đêm) · Claude B — Rà giao diện Sáng / Tối / Neon (không có SQL)
- Thầy Kiên đi ngủ, giao rà front-end. Dựng Supabase local (Docker) + Playwright (ảnh Docker `mcr.microsoft.com/playwright`), chụp 10 trang × 3 giao diện × 2 khổ, đo tràn ngang và chữ tương phản thấp.
- Sửa: nút chính giao diện Tối khó đọc; chữ xanh ngọc đậm trên nền tối; Neon còn sót xanh ngọc (logo, tab đang chọn, Chiếu QR, viền); ô "Lịch dạy hôm nay" buổi chưa có giờ hiện "Chưa có giờ".
- Thử báo nghỉ → tin bảng tin (Thầy Mẫu…), xếp bù sửa tin, huỷ gỡ tin: đúng trên Supabase local.

## 2026-12-31 (trưa) · Claude B — Báo nghỉ tự đăng lên Bảng tin lớp (0057)
- Thầy Kiên: "chỗ báo nghỉ á, lúc nào báo nghỉ thì tự động gửi lên bảng tin cho các lớp nha".
- `0057_bao_nghi_bang_tin.sql` + `nang-cap/2026-12-31-bao-nghi-bang-tin.sql`, **đã chạy trên Supabase thật**. Mọi đường báo nghỉ (tay, AI, Thời khoá biểu) đều qua `session_move_apply` nên trigger phủ hết. Không ghi lý do (có thể là việc riêng).
- Kiểm thử: khối 0057 trong `tests/db.test.ts`.

## 2026-12-31 · Claude B — Giao diện Neon + xưng hô từng giảng viên (không có SQL mới)
- Thầy Kiên: "chỉnh lại giao diện sổ lớp 1 tý… thêm tính năng, cô Thy, cô Linh, thầy Hải, thầy Kiên, chọn xưng hô cho đúng và tuỳ chỉnh lại các thông báo, tin nhắn". Kèm mẫu Cyber Neon (không lưu vào repo).
- Giao diện Neon: Cài đặt → Giao diện → Neon, hoặc nút giao diện ở thanh bên (Sáng → Tối → Neon). Xem CLAUDE.md §7 (31/12).
- Xưng hô: Cài đặt → Xưng hô. Đã ghi sẵn `user_prefs.layout.xungHo/tenGoi` cho 4 tài khoản trên Supabase thật (chỉ thêm khoá, không xoá gì). Thẻ tên dưới thanh bên hiện "Thầy Kiên"…; lời chào "Chào buổi sáng, cô Linh"; ~90 câu "thầy/cô" trong giao diện, chuông thông báo, thông báo lớp AI đổi theo người đăng nhập.
- Kiểm thử: `tests/xung-ho.test.ts`; lint, tsc, test, build đạt. Chưa bấm thử trên trình duyệt (máy thử không có Playwright).

## 2026-12-29 · Claude B — Các nhóm nhận xét và chấm điểm nhóm thuyết trình (0054)
- Thầy Kiên: "Thêm tính năng các nhóm nhận xét nhóm thuyết trình + chấm điểm cho nhóm đó luôn… Điểm có thể tới lẻ 0,1".
- `0054_nhom_cham_cheo.sql` + `nang-cap/2026-12-29-nhom-cham-cheo.sql`: bảng `group_reviews`, hàm `group_review_state`, `submit_group_review`. Thầy mở chấm bằng `portal.review_group`. **Chưa chạy trên Supabase thật.**
- GV: tab Thuyết trình → "Các nhóm nhận xét và chấm nhau" (`group-review-panel.tsx`): chọn nhóm đang thuyết trình, xem số nhóm đã chấm, điểm TB, từng nhận xét (xoá được), nút ghi điểm TB (làm tròn 0,1) vào điểm nhóm.
- SV: thẻ đầu mục Thuyết trình (`student-group-review.tsx`), tự tải lại mỗi 20 giây; hiện cả khi lớp tắt "hiện đề tài".
- Kiểm thử: khối 0054 trong `tests/db.test.ts`, `tests/group-review.test.ts`; bấm thử Chromium (GV desktop + SV iPhone) trên Supabase local.

## 2026-12-29 · Claude B — Chọn nhóm: giữ Tự đặt, cảnh báo khi chuyển loại nhóm, gợi ý tách đều (không có SQL)
- Thầy Kiên: lớp IMC (2621703401_NT1) nhóm thuyết trình và nhóm cuối kỳ lệch nhau. Nguyên nhân: lượt chọn TT 7g39–7g55 chạy trước khi có 0051 (chỉ chặn phẳng 8 bạn → 6 nhóm 8 bạn, Nhóm 8 trống); lượt CK (18 nhóm = 2 nhóm cho mỗi nhóm TT) bị Tự khớp chia 65 ÷ 18 = 11 nhóm 4 + 7 nhóm 3, nên nhóm TT 8 bạn không tách 4+4 được.
- Dữ liệu thật: theo lời thầy, đã đổi `portal` lớp IMC sang `pick_fit=false, pick_max=4` (không rút ai). 7 bạn chưa đăng nhập chưa có nhóm TT, thầy xếp tay.
- `initialFit` (lib/group-fit): ô Tối đa mỗi nhóm theo đúng `pick_fit` đã lưu (trước đây 4 = ceil(65/18) nên hiện Tự khớp, bấm Lưu là quay lại luật cũ).
- `splitHint`: số nhóm gấp r lần loại kia mà Tự khớp chặn nhóm đông nhất tách đều thì gợi ý Tự đặt ceil(đông nhất / r), có nút đặt nhanh.
- Chuyển sang mở loại nhóm kia khi còn bạn chưa có nhóm loại đang mở: hiện dòng cảnh báo và hỏi lại trước khi chuyển.
- Kiểm thử: `tests/group-fit.test.ts` (số liệu lớp IMC).

## 2026-12-29 · Claude B — Cổng SV bỏ Học liệu, thêm Thuyết trình (0053)
- Thầy Kiên: "Không cho svien check học liệu môn học trên sổ lớp. Cho svien check chủ đề thuyết trình thôi".
- Cổng SV: mục Học liệu → Thuyết trình (`student-presentations.tsx`: chủ đề nhóm giữa kỳ theo buổi, ngày buổi, nhóm của mình tô xanh; `portal.show_topics = false` thì không hiện). Xoá `student-materials.tsx`.
- `0053_sv_khong_xem_hoc_lieu.sql` + `nang-cap/2026-12-29-sv-khong-xem-hoc-lieu.sql`: khoá ở database (danh sách + file slide). File đề đính kèm bài tập vẫn đọc được. **Chưa chạy trên Supabase thật.** Chưa chạy thì Cổng SV vẫn không hiện học liệu, chỉ là API còn mở.
- GV: gỡ nút ẩn / hiện học liệu với sinh viên ở thư mục môn, sửa chữ hướng dẫn ở tab Học liệu môn.
- Kiểm thử: khối 0052 trong `tests/db.test.ts`, `presentationPlan` trong `tests/student-portal.test.ts`; bấm thử Chromium khổ iPhone trên Supabase local.
## 2026-12-29 · Claude B — Hình thức thi + cơ cấu đánh giá HK2 theo ĐCCT (0052)
- Thầy Kiên: "check các hình thức thi các môn học trong học kỳ này và cập nhật lên thông tin trong môn học".
- Đã ghi `classes.exam_form` trên Supabase thật cho 10 lớp HK2 của thầy (đối chiếu ĐCCT trên Drive); Kỹ năng giao tiếp 06042 để trống vì chưa có ĐCCT.
- `0052_co_cau_danh_gia.sql`: cột `classes.exam_note` (≤ 2000 ký tự), ô "Cơ cấu đánh giá (theo ĐCCT)" trong thẻ Thi & hạn nộp điểm. Thẻ đọc cột riêng nên lớp vẫn mở khi chưa chạy SQL. Không đổi công thức điểm.
- Cột `exam_note` + ghi chú 11 lớp **đã thêm trên Supabase thật** (29/12, không đổi số phiên bản vì 0050, 0051 chưa chạy). File `nang-cap/2026-12-29-co-cau-danh-gia.sql` vẫn cần chạy sau 0050, 0051 để lên phiên bản 52.

## 2026-12-28 · Claude B — Đi thử GV + SV, Cổng SV có "Việc cần làm" (không có SQL)
- Thầy Kiên: "đóng vai cả giảng viên + sinh viên, tối ưu hoá các hoạt động trên sổ lớp". Bấm thử bằng Chromium trên Supabase local với lớp mẫu (không có dữ liệu thật).
- Cổng SV (`student-todo.tsx`): thẻ Việc cần làm đầu lớp (chưa chọn nhóm khi lớp mở tự chọn; bài chưa nộp còn nộp được, gần hạn trước, trong 2 ngày tô cam), bấm là nhảy tới mục. Bấm là mở mục và cuộn tới thanh mục.
- Điểm danh SV (`attLabel`): Nghỉ không phép đỏ / Nghỉ có phép cam / Đi trễ, về sớm vàng / Có mặt xanh dương (có phép, trễ, sớm lấy từ đơn đã duyệt vì SV không đọc được `tracker_marks`), dải đếm 4 ô.
- Bài nhóm mà SV chưa có nhóm: báo trước, ẩn nút nộp (trước đây bấm nộp mới báo lỗi). Mục Nhóm: không hiện thẻ nhóm trống thừa.
- `/sv/qr`: mã hết hạn (thường do đăng nhập / kích hoạt lâu hơn 1 phút) thì có nút quét lại ngay.
- Bài nhóm phía GV và nút "Còn lại nghỉ không phép" ở PR riêng (xem mô tả PR).

## 2026-12-28 · Claude B — Màu điểm danh, hoạt động chấm mức tham gia, điểm quá trình (0050)
- Thầy Kiên: điểm danh Nghỉ không phép đỏ, Nghỉ có phép cam, Đi trễ/về sớm vàng, Có mặt xanh dương; tab Bài tập tạo "Bài tập / Hoạt động" có đề bài, chọn "Không cần nộp bài" thì chấm mức Có tham gia / Tích cực / Đỉnh (áp cho lớp thầy Hải); đổi "điểm giữa kỳ" thành "điểm quá trình".
- Màu chuẩn áp khi đọc mẫu (không sửa dữ liệu). Mẫu lớp thầy Hải (2 điểm danh + 2 hoạt động) tự hiện mức "Có tham gia / Tích cực / Đỉnh". Thêm màu Cam, Vàng.
- `0050_muc_tham_gia.sql` + `nang-cap/2026-12-28-muc-tham-gia.sql`: **chưa chạy trên Supabase thật**, chờ thầy.
- Kiểm thử: `tests/participation.test.ts`, khối 0050 trong `tests/db.test.ts`, cập nhật `tracker` / `att-requests` / `school-paste`. Chưa bấm thử trên trình duyệt (xem bản xem trước Vercel).

## 2026-12-24 · Claude B — Điểm danh nhiều cột canh thẳng hàng (không có SQL)
- Thầy Kiên (lớp Quản trị thương hiệu của thầy Hải, mẫu 2 điểm danh + 2 hoạt động + ghi chú): màn 1 buổi rối, các nút không thẳng hàng. Thầy chốt: giữ nút chữ, Điểm danh 1 / 2 xếp 2 dòng, Hoạt động 1 / 2 xếp 2 dòng ở khối kế bên, Ghi chú bên phải.
- `components/att-session.tsx`: mẫu nhiều cột gom cột theo loại (trạng thái / mức / ghi chú) thành khối xếp chồng; từ màn hình sm nhãn rộng 4.5rem, nút trạng thái 7rem, nút mức 6.25rem, mỗi dòng của khối rộng = nhãn + số lựa chọn nhiều nhất trong khối → nút thẳng hàng tuyệt đối giữa các bạn. Mẫu 1 cột giữ như cũ; điện thoại giữ như cũ.
- Chưa bấm thử trên trình duyệt (máy làm việc không có Chromium) → xem trên bản xem trước của Vercel.

## 2026-12-24 · Claude B — Lịch nghỉ / bù (0043)
- Thầy Kiên: báo nghỉ / bù bằng AI xong lịch không tự cắt, cần chỗ quản lý. Nguyên nhân: AI đã để trống ngày buổi nghỉ (3 buổi: 2620604206_GV2 & 2621703401_NT1 ngày 22/12, 2621701902 ngày 24/12), nhưng **lịch trường (Outlook) vẫn có buổi đó** và chỉ bị ẩn khi trùng một buổi của Sổ lớp → buổi đã nghỉ hiện lại từ lịch ngoài. Không có chỗ nào ghi ngày gốc nên không vẽ / quản lý được.
- `0043_lich_nghi_bu.sql`: `session_moves` + `session_move_apply` / `session_move_undo` / `my_session_moves`; ghi lại các buổi nghỉ cũ từ ghi chú. `lib/session-moves.ts`, trang `/lich/nghi-bu`, ô buổi nghỉ gạch ngang trên Thời khoá biểu / Dashboard / Kế hoạch, ẩn lịch trường trùng buổi nghỉ, nhãn "Dạy bù".
- Lưu ý dữ liệu: 2621701902 buổi 1 (24/12) đang báo nghỉ nhưng có 33 lượt điểm danh QR sáng 24/12 → hỏi thầy; nếu lớp vẫn học thì "Huỷ báo nghỉ" ở trang mới.

## 2026-12-24 · Claude B — Nộp bổ sung (0044)
- Thầy Kiên: sinh viên muốn nộp lại + nộp bổ sung. Nộp lại đã có (thay toàn bộ bài, giờ nộp theo lần cuối). Thêm "Nộp bổ sung": giữ file cũ, thêm file mới, không đổi giờ nộp.
- `0044_nop_bo_sung.sql` + `nang-cap/2026-12-24-nop-bo-sung.sql`: `append_submission` (xem CLAUDE.md §4). **Chưa chạy trên Supabase thật**, chờ thầy duyệt PR.
- `lib/upload.ts` `appendPath`; Cổng SV (`student-assignments.tsx`) nút Nộp bổ sung; tab Bài tập hiện "Bổ sung <giờ>" dưới file, sau hạn ghi "(sau hạn)".
- Kiểm thử: `tests/db.test.ts` mục 0044 (cả nhóm, giữ giờ nộp, chặn sai MSSV / trùng / quá số file / hết hạn), `tests/upload.test.ts`. Chưa bấm thử giao diện trên trình duyệt.

## 2026-12-24 · Claude B — Thời khoá biểu tuần theo khung giờ (không có SQL)
- Thầy Kiên: chia Thời khoá biểu thành khung sáng / trưa / chiều, thêm khung giờ. Ca của thầy bắt đầu 07:30, 12:45, 18:00 nên em dùng 3 khung **Sáng (trước 12:00) / Chiều (12:00–18:00) / Tối (từ 18:00)**, chờ thầy sửa nhãn nếu muốn.
- `lib/week-grid.ts` (`toMin`, `BANDS`, `bandOf`, `hourRange` mặc định 7–21 giờ nới theo mục, `layoutDay` xếp mục trùng giờ cạnh nhau, `sessionEnd`), `components/week-grid.tsx` (`WeekGrid`: cột giờ, vạch mỗi giờ, nền khác nhau từng khung, hàng "Cả ngày" cho hạn nộp điểm / lịch cả ngày, mục đặt theo giờ bắt đầu – kết thúc). `calendar.tsx`: tuần ở màn hình ≥ 1024 px dùng lưới giờ, nhỏ hơn dùng danh sách ngày như cũ kèm tiêu đề Sáng / Chiều / Tối; Tháng giữ nguyên. Lịch họp của tôi lấy thêm giờ kết thúc (`lib/agenda.ts`).
- Kiểm thử `tests/week-grid.test.ts`; bấm thử bằng Chromium trên trang tạm dữ liệu giả ở 1440 / 2560 px (không đưa vào PR).

## 2026-12-24 · Claude B — Điểm danh 1 buổi dễ bấm + nối Đơn từ với điểm danh (không có SQL)
- Thầy Kiên: bảng điểm danh rộng, ô "–" nhỏ khó bấm, chú thích tách rời; hỏi Cổng SV đã có xin vào trễ / về sớm / vắng có phép chưa (đã có ở Đơn từ, chọn ngày); không cần minh chứng.
- `components/att-session.tsx` (`SessionSheet`): khi chọn 1 buổi, mỗi bạn một dòng, mỗi lựa chọn một nút có khung (bấm lại = bỏ trống; điện thoại hiện chữ tắt CM / VKP…, màn rộng hiện đủ nhãn), thanh đếm từng trạng thái (bấm để lọc, kiêm chú thích, có "Chưa điểm danh"), ô tìm, nút chính "Còn lại có mặt: n" cho từng cột điểm danh, đơn của buổi hiện trên dòng (duyệt tại chỗ). "Cả học kỳ" vẫn là bảng cũ.
- `lib/att-requests.ts` + `-db.ts`: nhận loại đơn theo nhãn lựa chọn (không dấu: "tre", "som", "co phep", bỏ "khong phep"). Duyệt / ghi đơn → ô điểm danh buổi trùng ngày đổi theo (xin phép: mọi cột điểm danh; trễ: cột đầu; sớm: cột cuối; lớp chưa có mẫu: attendance có mặt khi trễ / sớm, vắng khi xin phép). Bỏ duyệt / xoá đơn → gỡ ô đó. Giảng viên tự bấm VCP / VT / VS → ghi kèm đơn đã duyệt (lý do `AUTO_REASON`), có đơn chờ thì duyệt luôn, đổi ô khác thì gỡ đơn app ghi (không gỡ đơn SV gửi). Lý do: `v_grades` chỉ tính có phép / trễ / sớm theo đơn đã duyệt; trước đây bấm VCP trong sổ vẫn bị tính vắng không phép.
- Cổng SV → Đơn từ: 3 nút loại đơn, chọn **buổi học** (mặc định buổi hôm nay / sắp tới; "Ngày khác…" nếu cần). Giảng viên thấy "Buổi N" ở tab Đơn từ.
- Lưu ý dữ liệu lớp 2621701902: mẫu điểm danh đặt "Về sớm", "Vào trễ" là **không** có mặt → bạn vào trễ bị tính vắng (+ trừ trễ). Chưa sửa, chờ thầy.
- Kiểm thử `tests/att-requests.test.ts`; bấm thử bằng Chromium trên trang tạm dữ liệu giả (không đưa vào PR).

## 2026-12-24 · Claude B — Tab Thuyết trình sắp theo buổi (không có SQL)
- Thầy hỏi vì sao đề tài buổi 2 (Persona, Nhóm 8) nằm cuối: dữ liệu cũ của dòng đó chưa có số thứ tự nên PR #79 xếp nó sau mọi dòng có số. Nay `topicRows` sắp theo buổi thuyết trình, chưa có buổi xếp cuối, cùng buổi theo `detail.no`. Đổi buổi thì dòng chuyển tới đúng chỗ, tự cuộn tới và tô sáng 1 giây. Bấm thử bằng Chromium với trang tạm dữ liệu giả (không đưa vào PR).

## 2026-12-24 · Claude B — Tab Thuyết trình ổn định + báo có bản mới (không có SQL)
- Thầy báo sau PR #77 vẫn lỗi (ảnh vẫn là giao diện cũ: không nút Xoá, ô Nhóm không có số SV → trang mở từ trước, chạy mã cũ). Thêm `/api/version` + `components/update-banner.tsx` (so `NEXT_PUBLIC_BUILD_SHA` với bản đang chạy, hiện "Tải lại").
- Dòng nhảy chỗ khi đổi nhóm: `lib/presentations.ts` `normalizeOrder` đánh số 1..n cho mọi dòng đề tài, số đi theo nội dung đề tài khi đổi chỗ; dòng cũ thiếu số xếp sau. `planAdd`: dòng mới ở cuối. Chọn nhóm đang có đề tài khác → hỏi trước.
- Nút Xoá có chữ, Thêm đề tài là nút chính và cuộn tới dòng mới; ô nhập / ô chọn toàn app viền đậm hơn, rê chuột viền xanh ngọc (`ui/mirror-input.tsx`).
- Bấm thử bằng Chromium (`@sparticuz/chromium` + playwright-core) trên `next start` với trang tạm dữ liệu giả (không đưa vào PR): chọn Nhóm 8, đổi buổi, thêm, gõ, xoá, bỏ nhóm; thứ tự giữ nguyên.

## 2026-12-24 · Claude B — Sửa tab Thuyết trình (không có SQL)
- Lỗi: tab coi mỗi đề tài là một dòng class_groups và nhận nhóm theo tên "Nhóm N". Bỏ chọn nhóm thì đổi tên chính dòng nhóm thành "Đề tài k*", nên sinh viên (kể cả bạn tự chọn nhóm) rơi khỏi "Nhóm N", ô Nhóm hiện "Chọn nhóm", bảng lẫn dòng nhóm trống. Không có nút xoá đề tài.
- `web/lib/presentations.ts` (`planPick`, `planRemove`, `topicRows`, `teamRows`): dòng nhóm (tên "Nhóm N" hoặc có sinh viên) không bao giờ bị đổi tên / xoá; chọn nhóm = chuyển nội dung đề tài sang dòng nhóm (đổi chỗ nếu nhóm đã có đề tài); bỏ chọn = đưa đề tài ra dòng "Đề tài k" mới. Ô Nhóm chọn theo dòng nhóm (kèm số SV, "đã có đề tài", "+ Nhóm mới"). Thêm nút Xoá đề tài. Cột Buổi / Nhóm rộng hơn, ô đề tài cao theo chữ.
- Dữ liệu lớp 2621701902 (Tiếp thị nội dung) đã hỏng từ bản cũ: dòng "Đề tài 1*" đang giữ 4 sinh viên + nhóm trưởng của Nhóm 1, dòng "Nhóm 1" trống người nhưng có đề tài. Chưa sửa, chờ thầy đồng ý.
- Kiểm thử `tests/presentations.test.ts`.

## 2026-12-24 · Claude B — Bước 56: Gom mục trang lớp theo nhóm việc + trang Hôm nay của lớp (không có SQL)
- Thầy Kiên: tính năng nằm rải rác, khó tìm; mỗi lớp cần 1 trang tổng xem buổi hôm nay; vùng bấm cần có khung.
- `web/lib/class-nav.ts`: 5 nhóm việc. Hôm nay (`hom-nay`) · Lên lớp (Điểm danh, Buổi học, Thuyết trình, Bảng tin) · Bài & điểm (Bảng điểm, Bài tập & Form, Xác nhận điểm) · Sinh viên & nhóm (Sinh viên, Nhóm, Đơn từ) · Lớp & cài đặt (Tiến trình, Mục riêng, Cài đặt). Khoá `?tab=` cũ giữ nguyên; mở lớp mặc định là `hom-nay`. `pickSession`: buổi hôm nay → buổi kế tiếp → buổi cuối.
- `components/class-nav.tsx` thay `SectionNav` ở trang lớp: hàng nhóm (điện thoại 5 ô 1 hàng) + hàng mục con xuống dòng, nút Tuỳ chỉnh. `class-tabs-editor.tsx` chia theo nhóm, chỉ đổi thứ tự trong nhóm; `class-layout.ts` khoá cả `hom-nay` và `diem` (`isLockedTab`).
- `components/class-today.tsx`: buổi số mấy, ngày giờ phòng (lịch riêng buổi hoặc lịch cố định theo thứ), nội dung buổi (sửa tại chỗ), điểm danh x/sĩ số, buổi trước / sau; nhóm thuyết trình buổi đó (`class_groups.present_session`) + đề tài + thành viên, nhóm trưởng; bài đang mở + hạn + đã nộp; Cần để ý (`my_today()` lọc lớp + chuyên cần từ `v_grades`); tin ghim; nút nhanh (QR, điểm danh tay, gọi tên → `/len-lop?lop=<id>`, Thuyết trình, Bài tập, Bảng tin, Soạn thông báo AI).
- `components/class-groups-tab.tsx`: mục Nhóm (xem mọi nhóm + mở hộp Quản lý nhóm như ở Bảng điểm). `teach-today.tsx` nhận `?lop=`.
- Vùng bấm: `@utility tap` + luật nền con trỏ bàn tay / nhấn lún 1px (`globals.css`, `@layer base`); nút ghost có viền mảnh; tab SectionNav (Bộ môn) có viền; FoldCard viền sáng khi rê.
- Kiểm thử `tests/class-nav.test.ts`; e2e cập nhật theo thanh mục mới. Chưa bấm thử bằng tài khoản thật.
## 2026-12-24 · Claude B — Bước 55: Quét QR trong Cổng sinh viên, sinh viên tự chọn nhóm (migration 0039)
- Quét QR: nút "Quét mã điểm danh" trong Cổng (lớp bật QR) mở camera sau ngay trong app, đọc mã bằng BarcodeDetector (Chrome Android) hoặc `jsqr` (Safari iPhone, chỉ tải khi bấm), gọi `qr_checkin` như cũ. Không mở được camera thì chụp ảnh mã. Thêm thư viện `jsqr` 1.4.0 (không có thư viện phụ thuộc).
- 0039: `set_group_leader`, `group_pick_board`, `pick_my_group`; cấu hình `portal.self_register / pick_kind / pick_max / pick_both`. Giảng viên: Bảng điểm → Quản lý nhóm → "Sinh viên tự chọn nhóm" (số nhóm, tối đa, nhóm trưởng, Mở / Khoá, chép tin gửi lớp). Cài đặt lớp có thêm công tắc "Cho sinh viên tự chọn nhóm".
- Kiểm thử: khối 0039 trong `tests/db.test.ts`, `tests/qr-link.test.ts`, `tests/portal-invite.test.ts`. Chưa thử camera trên điện thoại thật.

## 2026-12-22 · Claude B — Bước 54: Dạy thay (migration 0037)
- 0037: bảng `session_substitutes` (buổi → giảng viên dạy thay, cùng bộ môn như chuyển lớp). Hàm `session_substitute_set` / `session_substitute_clear` (chủ lớp nhờ / huỷ, người dạy thay từ chối; chuông loại `class`), `my_substitutions(từ, đến)` (cả 2 chiều, kèm tiết), `sub_session_roster`, `sub_mark_attendance`, `sub_set_session_topic` (chỉ đúng buổi được nhờ). Không mở RLS bảng lớp cho người dạy thay.
- Giao diện: tab Buổi học tick buổi → "Nhờ dạy thay"; Thời khoá biểu, Hôm nay, Lên lớp, Kế hoạch gộp buổi dạy thay (`mergeSubstitutions` trong `lib/agenda.ts`); trang `/day-thay` (điểm danh 1 chạm, nội dung buổi, danh sách nhờ / huỷ, tổng tiết + Xuất Excel để kê khai).
- Chưa có: lịch xuất .ics, widget, nhắc buổi dạy (refresh_my_reminders) chưa tính buổi dạy thay; QR điểm danh chỉ chủ lớp.

## 2026-12-22 · Claude B — Bước 54: Lịch trong ngày sắp theo giờ, Cài đặt lớp không tràn ngang (không có SQL)
- `lib/schedule.ts`: `slotStartKey` / `cmpSlotStart` (ca chưa nhập giờ thì ước theo tiết: tiết 1 ≈ 07:00, tiết 6 ≈ 12:45, tiết 12 ≈ 18:00). Dùng ở Thời khoá biểu, Hôm nay, Lên lớp, Kế hoạch, lịch Bộ môn, tóm tắt lịch học. `planSessions` giữ nguyên (phải khớp SQL). Ca chỉ có giờ kết thúc ghi "đến HH:MM".
- `globals.css`: `:where(.grid) > * { min-width: 0 }` để khung lưới không bị link / dòng dài kéo rộng hơn màn hình điện thoại (tab Cài đặt lớp); FoldCard `min-w-0`, link /sv xuống dòng.
- Thử: trang tạm dữ liệu giả trên bản xem trước khổ 500px (đã gỡ trước khi gộp). Kiểm thử `tests/schedule-sort.test.ts`.
- Nộp file: 22/12 sinh viên nộp ảnh báo "Mất kết nối"; nhật ký: r2_check 200 nhưng chưa từng có file nào lên R2 (0 bài nộp có file, 0 tài liệu bộ môn) → trình duyệt không PUT được lên R2 (nghi CORS của bucket). `lib/files.ts`: lỗi mạng khi PUT lên R2 thì lưu sang Supabase Storage (cùng đường dẫn, luật quyền 0004 đã thử bằng quyền SV: file của mình được, MSSV khác bị chặn), các file sau trong phiên đi thẳng Supabase. Cần thầy xem lại CORS bucket R2 (§2b bước 2).

## 2026-12-22 · Claude B — Bước 53: Sửa lỗi Cổng sinh viên sau buổi học sáng 22/12 (không có SQL)
- Nhật ký Supabase sáng 22/12: 46 lần sai mật khẩu + 22 lần "MSSV này đã kích hoạt" ở /sv. Nguyên nhân: tài khoản tạo sẵn có mật khẩu = MSSV viết hoa (vd 2305MK0123); sinh viên gõ chữ thường thì sai, lời báo lỗi lại bảo bấm "Kích hoạt lần đầu" nên lại báo đã kích hoạt.
- `components/student/student-login.tsx`: gõ MSSV làm mật khẩu ở dạng chữ thường / có khoảng trắng vẫn vào; "Kích hoạt lần đầu" với tài khoản tạo sẵn (MSSV + họ tên khớp) thì vào bằng mật khẩu ban đầu rồi đặt luôn mật khẩu sinh viên vừa chọn; lời báo lỗi nói rõ mật khẩu ban đầu là MSSV.
- `change-password.tsx`: thẻ nhắc đổi mật khẩu khi sinh viên vừa vào bằng mật khẩu ban đầu (đánh dấu trên máy, đổi xong tự ẩn).
- `lib/tracker.ts` `attendanceToMark`: buổi vắng từ điểm danh cũ / QR hiện thành lựa chọn vắng cuối ("Nghỉ không phép"), không còn tự thành "Nghỉ có phép".
- `notification-bell.tsx`: tab ẩn thì không hỏi máy chủ; mở lại thì chờ phiên đăng nhập làm mới (bớt lỗi 401 trong nhật ký).

## 2026-12-21 · Claude B — Bước 52: Số bài tập, ô link Cổng sinh viên, tạo sẵn tài khoản SV (migration 0036)
- PR #66 (đã gộp): xoá bài tập thì các bài sau tự lùi số; hộp Sửa bài có ô "Số bài" (`web/lib/assignment-order.ts`, đổi số 2 bước vì (class_id, no) duy nhất).
- PR #67 (đã gộp): thẻ Cổng sinh viên có ô link /sv + "Sao chép link" + "Chép tin gửi lớp" (`web/lib/portal-invite.ts`); trang /sv có hướng dẫn kích hoạt 4 bước.
- 0036: `create_class_portal_accounts(class)`; nút "Tạo sẵn tài khoản cả lớp" (mật khẩu ban đầu = MSSV, chỉ thêm, không đè ai); SV đổi mật khẩu ở nút chìa khoá (`web/components/student/change-password.tsx`). Rủi ro đã báo thầy: biết MSSV là vào được cho tới khi SV đổi mật khẩu.

## 2026-12-21 · Claude B — Bước 51: Sổ theo dõi tuỳ chỉnh + chuyển lớp (migration 0035, đã chạy lên Supabase 21/12)
- 0035: `classes.tracker` + `tracker_marks` (cột tuỳ chỉnh lặp lại mỗi buổi; không đụng `attendance`, không vào điểm); `class_transfer_targets()`, `transfer_class(class, to)` (chuyển hẳn sang GV cùng bộ môn, học kỳ / môn cùng tên của người nhận, chuông loại `class`).
- Giao diện: tab "Sổ theo dõi" (`components/tracker-tab.tsx`, `lib/tracker.ts`), thẻ "Chuyển lớp cho giảng viên khác" ở Cài đặt lớp (`components/class-transfer.tsx`); bớt số buổi bị chặn khi buổi đó đã có dữ liệu sổ theo dõi.
- Kiểm thử: `tests/tracker.test.ts`, khối 0035 trong `tests/db.test.ts` (RLS, cấu hình sai, chỉ cùng bộ môn, chuyển giữ đủ dữ liệu). `next build` đạt. Chưa bấm thử trên dữ liệu thật.
- Dữ liệu thật lúc làm: lớp 2620604501 (Kỹ năng khám phá bản thân, 46 SV, 5 buổi) đã nằm trong tài khoản anh Hải; tài khoản thầy chưa có lớp Kỹ năng phản biện. Thầy duyệt 21/12: đã chạy 0035 lên Supabase và merge. Chưa chuyển lớp nào (tài khoản thầy chưa có lớp Kỹ năng phản biện).

## 2026-12-20 · Claude B — Bước 50: To-do nhanh và trang Kế hoạch ngày / tuần (không có SQL)
- Ô gõ việc nhanh (`components/quick-add.tsx`, đọc câu ở `lib/quick-todo.ts`): Enter là thành việc trong `my_items`; hiểu "mai", "mốt", "t2"…"cn", "thứ 6", "tuần sau", "15/1", "9h", "3h chiều", "!" / "!!". Chỉ có ngày → việc cả ngày, hạn 23:59; "mai" viết hoa giữa câu (tên người) không bị hiểu thành ngày mai. Có ở ô Hôm nay (kèm việc hôm nay + quá hạn, tick là xong) và đầu trang Việc của tôi.
- Tab **Việc → Kế hoạch** (`/viec/ke-hoach`, `components/planner.tsx`, `lib/planner.ts`): ngày / tuần, gộp buổi dạy, lịch bộ môn có mình (thành phần trống = cả bộ môn), lịch ngoài (ẩn trùng buổi dạy), hạn bài tập, hạn nộp điểm, hạn việc bộ môn, Việc của tôi; khung "Việc tồn" (quá hạn trước tuần + chưa xếp ngày).
- Kéo việc đổi hạn (`components/planner-drag.tsx`): chuột bằng pointer, iPhone giữ 0,35 giây rồi kéo (touch, chặn cuộn khi đang cầm); thả vào "Việc tồn" = bỏ hạn; giữ nguyên giờ và độ dài; có Hoàn tác. Nút lịch nhỏ mở bộ chọn ngày của máy.
- Kiểm thử: `tests/quick-todo.test.ts` (17 ca). Đã bấm thử trên bản xem trước bằng trang tạm dữ liệu giả (đã gỡ trước khi merge): gõ nhanh, kéo bằng chuột, Hoàn tác, khổ 500px và 1400px. Kéo bằng ngón tay chưa thử được trên iPhone thật.

## 2026-12-17 · Claude B — Bước 49: Nhắc việc gửi lỗi thì gửi lại (migration 0033)
- 0033: `push_run` không đánh dấu `pushed_at` trước khi gửi; thêm `push_mark_sent(secret, ids)`. Route `/api/push/run` đánh dấu nhắc đã gửi được tới ít nhất một thiết bị (hoặc mọi thiết bị đã gỡ); lỗi tạm thời thì 10 phút sau gửi lại, trong 6 giờ. Đã chạy lên Supabase.
- Web Push vẫn chưa chạy trên production vì Vercel chưa có VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (thầy tạo ở Quản trị → "Nhắc việc khi đã tắt app").

## 2026-12-17 · Claude B — Bước 48: Nhập Excel, đọc email, script Gmail (không có SQL)
- Nhập danh sách: MSSV dài lưu dạng số không còn thành "2.2732E+12" (`readSheetRows` lấy lại số nguyên).
- `/api/ai/mail` nhánh .ics: kiểm tra đăng nhập thật (`auth.getUser`) và chặn thân quá 6 MB.
- `draftToItems`: ngày / giờ AI trả sai thì bỏ phần sai, không làm lỗi cả thư.
- Script Gmail (bản mới khi chép lại): cắt .ics 300 KB; gặp 413 thì bỏ qua lô đó, không kẹt mãi.
- Nhắc việc (Web Push): chỉ gửi tới máy chủ push của trình duyệt, endpoint lạ thì bỏ (máy chủ không gọi tới địa chỉ tuỳ ý).

## 2026-12-17 · Claude B — Bước 47: Bài tập, Hỏi đáp, Cổng sinh viên, sửa lỗi sau rà soát (không có SQL)
- Bài tập: đếm bài đã nộp theo trang (quá 1000 dòng); trước khi xoá bài đếm lại trên máy chủ, có bài nộp thì không cho xoá.
- Hỏi đáp: người khác đã nhận câu hỏi thì không mở ô trả lời; lỗi tải lại 60 giây/lần không che danh sách.
- Cài đặt lớp: lưu lịch học ghi lịch mới trước rồi mới xoá lịch cũ. Thông báo AI: không đăng 2 lần khi bấm đúp.
- Cổng sinh viên: đọc đánh giá nhóm lỗi thì không hiện ô (tránh gửi đè 100%); nộp bài xong thẻ đứng yên.
- Còn để ngỏ: `activate_student` chỉ cần MSSV + họ tên (cần thầy quyết có thêm mã kích hoạt); `apply_class_schedule` để ngày cũ cho buổi vượt số buổi xếp được.

## 2026-12-17 · Claude B — Bước 46: Bộ môn và tạo lớp, sửa lỗi sau rà soát (không có SQL)
- Công việc bộ môn: lưu lại sau lỗi thì sửa việc đã tạo (không tạo việc thứ hai), người phụ trách ghi bằng upsert; xoá việc thì xoá dòng việc trước rồi mới dọn file.
- Lịch bộ môn: lỗi tải lịch dạy chung báo ra (chỉ bỏ qua khi chưa có hàm 0016). Tiến độ học kỳ: tick lỗi hiện thông báo.
- Tạo lớp: bấm Tạo lại sau lỗi bước xếp lịch thì làm tiếp lớp đã tạo; `setupClass` không ghi `class_schedules` lần hai.

## 2026-12-17 · Claude B — Bước 45: Bảng điểm và điểm danh, sửa lỗi sau rà soát (không có SQL)
- Bảng điểm: xuất "Phiếu điểm GK–CK" và các bạn đã chọn luôn lấy cả lớp, không bị ô tìm kiếm lọc mất; Esc trong ô điểm huỷ thật (trước đây vẫn lưu); tên file xuất theo ngày giờ VN.
- Điểm danh: đọc theo trang (`fetchAllRows`, lớp đông nhiều buổi không mất dữ liệu quá 1000 dòng, cả ở "Xuất cả lớp"); lỗi tải hiện "Chưa tải được" thay vì "Lớp chưa có buổi học"; nút "Cả lớp có mặt" chỉ điền các bạn chưa điểm danh (không đè vắng / QR); ô ngày chỉ lưu khi gõ đủ ngày; lỗi lưu chỉ trả lại các ô vừa bấm.

## 2026-12-17 · Claude B — Bước 44: Lịch báo lỗi thật (không có SQL)
- `fetchAgendaAll` chỉ bỏ qua lỗi "chưa có bảng"; lỗi mạng khi tải hạn việc bộ môn / Việc của tôi giờ báo ra. PR #51.

## 2026-12-17 · Claude B — Bước 43: Lịch và Việc của tôi, sửa lỗi sau rà soát (migration 0032)
- 0032: `calendar_export_items` bỏ nhánh `gradedue-` (0031 làm hạn nộp điểm hiện 2 lần, vì route đã gọi `calendar_export_grade_items`). Đã chạy lên Supabase.
- `.ics`: thoát dấu `;` đúng chuẩn (`\\;`), việc đã xong (tiêu đề "✓") không đặt nhắc.
- Việc của tôi: lưu lỗi thì tải lại (không còn hiện đã lưu mà chưa lưu); "Đọc lại hết" email lỗi thì đọc tiếp email sau.
- Ô Hôm nay báo lỗi tải thay vì "không có buổi dạy"; trang Lịch xoá thông báo lỗi cũ khi tải được.

## 2026-12-17 · Claude B — Bước 42: Sửa lỗi Minh chứng và Kê khai sau khi rà (không có SQL)
- Kê khai chỉ lấy minh chứng của mình (`isMine`: tự tải lên hoặc đã xác nhận thẻ), trưởng bộ môn không kê khai nhầm minh chứng việc bộ môn của người khác; bảng kê Excel ghi đúng "Xem với tư cách trưởng bộ môn".
- Lọc theo kỳ dùng `inPeriod` (ngày diễn ra, không có thì ngày tải lên theo giờ VN) ở Kho và Kê khai.
- "Lấy lớp đã dạy" thêm một lần (`addLines`), không còn thêm nửa chừng; số minh chứng trên dòng bỏ minh chứng đã xoá.
- Số thẻ chờ trên tab Minh chứng cập nhật ngay sau khi xác nhận (sự kiện `evidence-changed`); tổng hợp bộ môn xoá số cũ khi khoảng ngày sai; lỗi xoá file minh chứng ghi ra console.

## 2026-12-17 · Claude B — Bước 41: Lịch xuất có thêm Việc của tôi, ngày thi, hạn nộp điểm (migration 0031)
- `calendar_export_items` thêm 3 loại: `item-` (my_items có ngày, không kèm ghi chú), `exam-` (ngày thi lớp, cả ngày), `gradedue-` (hạn nộp điểm theo `class_grade_due`, cả ngày). `buildIcs`: hạn chót / việc cả ngày nhắc `-PT15H` (9 giờ sáng hôm trước). Để thầy đăng ký link lịch một lần trong Google Calendar rồi widget iPhone / lịch Mac tự có. Migration đã chạy lên Supabase.

## 2026-12-17 · Claude B — Bước 40: Kê khai lấy lớp đã dạy vào mục I (không có SQL)
- Nút "Lấy lớp đã dạy" ở mục I của đợt kê khai: liệt kê lớp giao với kỳ (`fetchTaughtClasses`, số tiết theo `program_courses` hoặc tín chỉ × 15), bỏ chọn lớp thỉnh giảng, thêm thành dòng số tiết × hệ số 1. PR #47.

## 2026-12-17 · Claude B — Bước 39: Gom nhóm trang Việc của tôi (tối ưu luồng, không có SQL)
- Thanh tab chung Việc · Báo cáo tháng · Minh chứng · Kê khai trên cả 4 trang (`web/components/viec-header.tsx`), tab Minh chứng hiện số thẻ chờ xác nhận; bỏ các link rời ở đầu Việc của tôi.
- Ô Hôm nay ở trang Lớp học thêm dòng "N minh chứng đồng nghiệp gắn thẻ, chờ xác nhận".

## 2026-12-17 · Claude B — Bước 38: Tổng hợp minh chứng và kê khai cho trưởng bộ môn (PR 6 của phân hệ Minh chứng, migration 0030)
- SQL `0030_tong_hop_bo_mon.sql` (bản chạy một lần `supabase/nang-cap/2026-12-17-tong-hop-bo-mon.sql`): RPC `dept_evidence_summary`, chỉ trả số liệu, không trả nội dung.
- Tab "Minh chứng & kê khai" ở Bộ môn (chỉ trưởng bộ môn / quản trị), chọn kỳ, xuất Excel.
- Kiểm thử: `tests/db.test.ts` (2 ca 0030), `tests/dept-summary.test.ts`.

## 2026-12-17 · Claude B — Bước 37: Đợt kê khai cuối năm, tính giờ theo BM01 (PR 5 của phân hệ Minh chứng, migration 0029)
- SQL `0029_dot_ke_khai.sql` (bản chạy một lần `supabase/nang-cap/2026-12-17-dot-ke-khai.sql`): bảng `declarations`, `declaration_lines`, RLS chủ sở hữu.
- `/viec/ke-khai`: tạo đợt (mặc định cả năm), 4 phần BM01, danh mục định mức phần III / IV, tổng giờ chuẩn, gắn minh chứng từ Kho, danh sách minh chứng trong kỳ chưa kê khai.
- Xuất Excel bản nháp BM01 (`web/lib/declaration-export.ts`) và ZIP minh chứng đã gắn. Link "Kê khai" ở Việc của tôi.
- Kiểm thử: `tests/db.test.ts` (2 ca 0029), `tests/declaration.test.ts` (6 ca).

## 2026-12-17 · Claude B — Bước 36: Dùng lại kho minh chứng: Excel, ZIP, báo cáo tháng (PR 4 của phân hệ Minh chứng, không có SQL)
- Kho minh chứng: lọc khoảng ngày; Xuất bảng kê Excel và Tải ZIP theo bộ lọc (`web/lib/evidence-export.ts`, thêm `fflate`); số thứ tự file trong ZIP trùng cột STT.
- Tổng hợp theo người tải lên (trưởng / phó bộ môn thấy minh chứng công việc bộ môn của người khác).
- Báo cáo tháng: thêm danh sách minh chứng trong tháng.
- Kiểm thử: `tests/evidence-export.test.ts` (3 ca), `tests/report.test.ts` (1 ca).

## 2026-12-17 · Claude B — Bước 35: AI đọc minh chứng, nút Ghi nhanh (PR 3/4 của phân hệ Minh chứng, không có SQL)
- Route `/api/ai/evidence` + `extractEvidence` (lib/ai.ts): gợi ý tên, loại, ngày, thông tin kê khai, họ tên người trên giấy. Số dài (≥ 9 chữ số) bị ẩn ở máy chủ, trừ ISBN / ISSN.
- Nút "Ghi nhanh (AI)" trong khung Minh chứng và trang Kho: chụp / chọn ảnh hoặc PDF → xem lại, sửa → chọn người để gắn thẻ → Lưu. Không tự lưu.
- `addEvidenceFile` nhận thêm `meta.title` và trả id minh chứng mới. `matchPeople` / `foldName` ghép tên (bỏ dấu, bỏ học vị) với `my_colleagues()`.
- Kiểm thử: `tests/ai.test.ts` (3 ca), `tests/evidence.test.ts` (1 ca).

## 2026-12-17 · Claude B — Bước 34: Gắn thẻ người cùng làm vào minh chứng và xác nhận (PR 2/4 của phân hệ Minh chứng, có SQL 0028)
Việc chung (hội thảo, coi thi, bài nhiều tác giả): một người tải minh chứng rồi gắn thẻ người cùng làm, người kia xác nhận là đúng rồi mới thấy.
- Bảng `evidence_tags` + RLS + trigger chặn đổi trạng thái thay người khác; người ngoài trường ghi bằng tên.
- Người được gắn thẻ nhận thông báo trong app (loại `evidence`), xác nhận ở mục Chờ xác nhận của Kho minh chứng; đã xác nhận thì xem và mở file, không sửa / xoá.
- Vai trò và % đóng góp của người tải lên (`owner_role`, `owner_share`) để sau này kê khai.
- File chạy một lần: `supabase/nang-cap/2026-12-17-gan-the-minh-chung.sql` (sau file 0027). Chưa chạy thì app vẫn chạy, chỉ ẩn phần gắn thẻ.
- Kiểm thử: 5 ca mới trong `tests/db.test.ts`, 1 ca trong `tests/evidence.test.ts`.

## 2026-12-17 · Claude B — Bước 33: Kho minh chứng gắn với công việc (PR 1/4 của phân hệ Minh chứng, có SQL 0027)
Thầy muốn quản lý công việc là chính, mỗi việc lưu được file, ảnh làm minh chứng để dùng lại sau này; cả việc cá nhân và việc bộ môn. Việc cá nhân riêng tư đã có sẵn (`my_items`, 0019), nên PR này chỉ thêm kho minh chứng.
- Bảng `evidence` + RLS: người tải lên xem / sửa / xoá; minh chứng của công việc bộ môn thì trưởng / phó bộ môn chỉ xem; thành viên khác không thấy. Xoá việc không xoá minh chứng.
- File `mc/<uid>/<ngẫu nhiên>_<tên>`: nhánh mới trong `r2_check` (giữ nguyên luật cũ) + bucket riêng tư `evidence` khi chưa có R2.
- Giao diện: nút khiên ở mỗi dòng Việc của tôi (số minh chứng), khung Minh chứng trong hộp thoại công việc bộ môn (dưới Tài liệu đính kèm), trang `/viec/minh-chung` (lọc theo loại, tìm không dấu, thêm minh chứng riêng). Chụp ảnh thẳng bằng camera điện thoại.
- Kiểm thử: 7 kiểm thử PGlite cho 0027 + 4 kiểm thử `lib/evidence`.
- Thầy cần chạy `supabase/nang-cap/2026-12-17-kho-minh-chung.sql` trên Supabase sau khi duyệt PR. Không đổi biến môi trường Vercel.
- Bước sau (PR riêng): gắn thẻ người cùng làm + xác nhận; AI đọc minh chứng (xem trước rồi mới lưu); tải ZIP, xuất Excel, đưa vào báo cáo tháng.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 32: Bảng điểm trên điện thoại thành danh sách gọn (1 PR, không có SQL)
Thầy quay màn hình iPhone ở Bảng điểm lớp Kỹ năng giao tiếp: bảng rộng 19 cột phải kéo ngang trong khung cuộn riêng, khó thao tác.
- Dưới `md`: Bảng điểm hiện danh sách mỗi sinh viên một dòng (số thứ tự, họ tên đậm, MSSV, có mặt, trạng thái chuyên cần nếu chưa đạt, GK và CK bên phải), không còn khung cuộn lồng. Có nút sắp xếp MSSV / Tên.
- Bấm một dòng mở hộp thoại: 8 ô số (Có mặt, Vắng P/KP, Cộng, TX, TT, BT, GK, CK) và các ô sửa có nhãn rõ: điểm trừ, khuyến khích, nhóm và % đóng góp giữa kỳ / cuối kỳ. Dùng lại `CellInput`, `GroupSelect`, `saveNum`, `assignGroup` nên công thức và cách lưu giữ nguyên.
- Từ `md` trở lên: bảng cũ giữ nguyên.
- Ngày 15/12 đã nhập danh sách 10 lớp HK2 (387 lượt) bằng SQL chỉ thêm, từ file thầy tải ở trang trường.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 31: ô chọn người ở Bộ môn rõ hơn (1 PR, không có SQL)
Thầy hỏi "thêm việc ở Bộ môn sao không có ai": danh sách người vẫn đủ nhưng không ai được chọn sẵn và các ô tên mờ trên nền sáng.
- `MemberPicker` (Người phụ trách ở Công việc, Thành phần ở Lịch bộ môn): ô tên to hơn (cao ≥ 36px, chữ 14px), viền rõ, dấu + khi chưa chọn, dấu tích và viền xanh đậm khi đã chọn; dòng gợi ý "Chưa chọn ai. Bấm vào tên để chọn…" / "Đã chọn N người".
- Không đổi mặc định (vẫn không tự chọn ai khi thêm việc mới).

Cần A: không có. Chỉ dùng màu cyan/white/slate có sẵn trong bảng màu đảo chiều của PR #36.

## 2026-12-15 · Claude B — Bước 30: tên môn to, đậm; trải nghiệm lại trên điện thoại (1 PR, không có SQL)
Thầy muốn tên môn to và in đậm, nổi bật; đóng vai người dùng đi thử rồi hoàn thiện.
- Tên môn thành dòng chính (đậm, cỡ lớn) ở: thẻ lớp (Trung tâm lớp học), khung Hôm nay, ô buổi dạy trên Thời khoá biểu / Lịch dạy 7 ngày tới, Lên lớp hôm nay, đầu trang lớp. Mã lớp học phần xuống dòng phụ; danh sách nhóm lớp (2405DL, …) thành dòng nhỏ "Nhóm: …" tối đa 2 dòng.
- `scheduleSummary` gộp các dòng lịch cùng thứ, cùng giờ, cùng phòng (trường hay xếp "Tiết 6–9" và "Tiết 6–10" thành 2 dòng) và lấy khoảng tiết rộng nhất (+ 2 kiểm thử).
- Trang lớp chưa có sinh viên: thẻ Bảng điểm hiện khung "Lớp chưa có sinh viên" với nút "Nhập danh sách sinh viên" (sang thẻ Sinh viên), thay cho bảng điểm rỗng bị cắt chữ trên điện thoại.

Cần A: không có. (Đã thấy PR #35, #36 của A; PR này chỉ đổi cỡ chữ / thứ bậc, không đụng bảng màu mới.)

## 2026-12-15 · Claude B — Bước 29: điện thoại không còn trượt ngang (1 PR, chỉ giao diện)
Thầy quay màn hình iPhone 17 Pro Max: trang Lớp học kéo lệch sang ngang, thẻ lớp và khung Hôm nay bị cắt bên phải.
- Nguyên nhân: lưới trang (`grid` không khai báo cột) có cột ngầm `auto`, dòng chữ không xuống dòng trong "Hôm nay" (giờ · mã lớp · tên môn · phòng "Trực tuyến (LMS003)") làm cột rộng hơn màn hình, kéo cả cột danh sách lớp theo.
- Sửa: các lưới bố cục chính dùng `grid-cols-1` / `minmax(0,1fr)` (Lớp học, trang lớp, Bảng tin lớp, Mục riêng, Báo cáo tháng, Lịch bộ môn, hộp việc bộ môn). "Hôm nay" trên điện thoại đưa phòng học xuống dòng thứ hai. `html, body { overflow-x: clip }` để không bao giờ cả trang trượt ngang; bảng rộng vẫn cuộn trong khung riêng.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 28: đầu mục nhiều cấp, phần 2: bộ môn + trang lớp (1 PR, không có SQL mới)
Dùng database 0026 (đã chạy trên Supabase thật ngày 15/12).
- Bộ môn: hộp "Nhóm việc" dùng trình sửa cây chung (mục con tới 5 cấp, đổi màu, thứ tự, ẩn, xoá có cảnh báo số việc). Thẻ việc hiện tên đầy đủ "Đào tạo › Tuyển sinh"; lọc theo nhóm cha thì gồm cả nhóm con; ô chọn thụt theo cấp, bỏ nhóm ẩn. Database chưa có 0026 thì lùi về một cấp.
- Trang lớp: nút tuỳ chỉnh cạnh dãy thẻ: đổi tên, thứ tự, ẩn thẻ (Bảng điểm luôn hiện), lưu ở `user_prefs.layout.classTabs` + bản trong máy, áp cho mọi lớp. `lib/class-layout.ts` (+ 3 kiểm thử).
- Thẻ mới "Mục riêng" (`components/class-sections.tsx`): cây đầu mục riêng của giảng viên trong từng lớp, mỗi mục có ghi chú (tự lưu), mục con, bộ gợi ý ban đầu, hộp "Sắp xếp đầu mục" dùng trình sửa cây. Chỉ giảng viên lớp thấy (RLS `owns_class`).
- Tình trạng hệ thống: thêm dòng dò file SQL 26.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 27: đầu mục nhiều cấp, phần 1: database + danh mục việc (1 PR, 1 file SQL)
Thầy muốn mọi nội dung trong sổ lớp tự tạo, chỉnh được đầu mục, có mục con nhiều cấp.
- `0026_dau_muc_nhieu_cap.sql` (+ 5 kiểm thử PGlite): trigger chung `tree_guard()` (không vòng lặp, tối đa 5 cấp, mục cha cùng chủ); `my_item_types` bỏ giới hạn 2 cấp, thêm `hidden`; `my_item_type_path()` cho báo cáo tháng (tên đầy đủ theo cây); `task_categories` thêm `parent_id`, `hidden`, `task_categories_reorder()`; bảng mới `class_sections` (mục riêng trong lớp, chỉ giảng viên lớp); `user_prefs.layout` (bố cục riêng). File chạy một lần: `supabase/nang-cap/2026-12-15-dau-muc-nhieu-cap.sql`. `app_schema_version()` = 26.
- `lib/tree.ts` (+ 6 kiểm thử) và `components/tree-editor.tsx`: trình sửa cây dùng chung (thêm mục con, đổi tên, màu, ẩn, lên / xuống, vào / ra một cấp, xoá có cảnh báo số mục con và số việc đang gắn).
- Việc của tôi: hộp "Danh mục việc" dùng trình sửa cây; bộ lọc xuống từng cấp; ô chọn danh mục thụt theo cấp, bỏ mục ẩn. Chạy được khi chưa có SQL 0026 (lùi về 2 cấp).
- Phần 2 (PR sau): nhóm việc bộ môn nhiều cấp, trang lớp (đổi tên / thứ tự / ẩn thẻ, mục riêng nhiều cấp).

Cần A: không có.

## 2026-12-15 · Claude B — Bước 26: nút "Thêm sự kiện" trên Thời khoá biểu (1 PR, không có SQL)
Thầy muốn thêm sự kiện riêng ngay trên Thời khoá biểu.
- Nút "Thêm sự kiện" trên thanh công cụ (ngày mặc định: hôm nay nếu đang xem tuần/tháng này), nút "+" nhỏ ở từng ngày (tuần trên máy tính và trên điện thoại).
- `components/event-dialog.tsx`: tên, ngày, giờ bắt đầu / kết thúc hoặc cả ngày, địa điểm / link họp, ghi chú. Lưu vào `my_items` (kind `event`, source `manual`) nên cũng hiện ở Việc của tôi và báo cáo tháng như lịch họp nhập tay.
- Bấm chip sự kiện (tím) trên lịch thì mở hộp sửa, có nút Xoá (hỏi lại một lần). Chip việc (xanh lá) vẫn dẫn sang Việc của tôi.
- `lib/my-events.ts` (+ 5 kiểm thử): chuyển giờ VN ↔ UTC, kiểm tra kết thúc sau bắt đầu. `fetchItem(id)` trong `lib/my-items.ts`.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 25: hành tinh trên nền galaxy, chuyển trang có chiều sâu (1 PR, không có SQL)
Thầy muốn thêm hiệu ứng chuyển cảnh, 3D, hành tinh cho đúng chất marketing.
- `galaxy-background.tsx` + `globals.css`: 3 hành tinh bằng CSS (tím có vành, xanh ngọc, vàng nhỏ) trôi rất chậm, một sao băng mỗi 17 giây. Chỉ dùng `transform` / `opacity` nên chạy trên GPU; trên điện thoại hành tinh nhỏ, mờ hơn, không có sao băng.
- `.page-enter` trong `ShellFrame`: trang hiện lên nghiêng nhẹ rồi thẳng lại (0,45 giây), các khối con hiện lần lượt.
- `lib/fx.ts` + Cài đặt → "Hiệu ứng": Đầy đủ / Nhẹ / Tắt, lưu theo máy (localStorage), script nhỏ trong `<head>` đặt `data-fx` trước khi vẽ để không nháy. Máy bật Giảm chuyển động thì tự tắt chuyển cảnh.
- Ảnh (dữ liệu giả): `docs/anh/2026-12-15-hanh-tinh-sau.png`, `-hanh-tinh-dien-thoai.png`, `-cai-dat-hieu-ung.png`.

Cần A: không có.

## 2026-12-15 · Claude B — Bước 24: danh mục việc tự đặt, có mục con; menu riêng (1 PR, 1 file SQL)
Thầy muốn mỗi giảng viên tự set up công việc: tự tạo mục con trong danh mục, đổi danh mục.
- `0025_danh_muc_menu.sql` (+ 5 kiểm thử PGlite): `my_item_types.parent_id` (2 cấp, xoá danh mục chính thì xoá mục con, việc giữ lại và thành chưa phân loại); tên trùng chỉ chặn trong cùng một cấp; trigger kiểm tra cha cùng người, cha phải là danh mục chính; hàm `my_item_types_reorder(uuid[])`; bảng `user_prefs` (menu riêng, RLS theo người); báo cáo tháng ghi "Cha › Con". File chạy một lần: `supabase/nang-cap/2026-12-15-danh-muc-menu.sql`. `app_schema_version()` = 25.
- Việc của tôi: chip lọc danh mục, chọn danh mục chính thì hiện hàng mục con; mỗi việc có ô đổi danh mục ngay trên hàng; hộp "Danh mục việc của tôi" dạng cây (đổi tên, màu, lên/xuống, chuyển mục con sang danh mục khác, bộ gợi ý khi chưa có gì).
- Cài đặt → "Menu của tôi": sắp xếp, ẩn mục menu (Lớp học luôn hiện), lưu theo tài khoản, nhớ tạm trên máy.
- Chạy được khi chưa có SQL: tự lùi về loại việc phẳng như cũ.
- Ảnh trước / sau (dữ liệu giả): `docs/anh/2026-12-15-viec-truoc.png`, `-viec-sau.png`, `-danh-muc-truoc.png`, `-danh-muc-sau.png`, `-viec-dien-thoai-sau.png`.

Cần A: không có.
## 2026-12-15 · Claude B — Bước 23: sửa lỗi Gemini 400 khi đọc email (1 PR, không có SQL)
- Sau khi đặt `GEMINI_MODEL=gemini-flash-lite-latest` và `thinkingBudget: 0` (Bước 20), /api/mail/cron báo `gemini 400 Request contains an invalid argument` cho cả 4 thư lỗi (16:53 UTC 14/12). Google không nói rõ trường nào sai, nên lệnh cũ (chỉ gửi lại khi lỗi có chữ "thinking") không bắt được.
- `aiJson`: 400 (trừ khoá sai) khi có thinkingConfig thì gửi lại không có và nhớ model đó (`noThinking`); vẫn 400 thì thử model dự phòng `gemini-2.5-flash`. Ghi log model + thông báo lỗi để lần sau biết nguyên nhân. 2 kiểm thử mới.

## 2026-12-15 · Claude B — Bước 22: tải thư viện mã QR khi cần (1 PR, không có SQL)
- `lib/qr.ts` (`qrSvg`) tải `qrcode` bằng `import()` khi vẽ mã; `qr-projector.tsx` và `qa/settings.tsx` dùng hàm này. Trang lớp và trang hỏi đáp nhẹ hơn lúc mở.

## 2026-12-15 · Claude B — Bước 21: giao diện thân thiện hơn trên iPhone (1 PR, không có SQL)
- Đang tải: `Spinner` giờ có vài dòng khung chờ (`Skeleton`); vào app hiện khung trang giữ chỗ (`ShellSkeleton`) thay vì vòng xoay giữa màn hình; ô Hôm nay hiện khung chờ thay vì biến mất.
- Lỗi khi tải: `LoadError` (tiêu đề "Chưa tải được dữ liệu" + nút Tải lại) thay `ErrorText` ở 13 chỗ tải dữ liệu.
- Trung tâm lớp học: trên điện thoại thứ tự là Hôm nay → các lớp → Sắp tới; nút đầu trang thành lưới 2 cột, "Tạo lớp mới" đầu tiên, "Lớp mẫu để thử" chỉ hiện khi chưa có lớp nào. Máy tính giữ bố cục cũ (cột phải).
- `viError`: thêm câu dễ hiểu cho phiên hết hạn, máy chủ chậm, thao tác quá nhanh, không có quyền.
- Ảnh trước / sau (dữ liệu giả, khổ 500px): `docs/anh/2026-12-15-lop-hoc-truoc.png`, `docs/anh/2026-12-15-lop-hoc-sau.png`.

## 2026-12-15 · Claude B — Bước 20: tối ưu tốc độ + tiết kiệm lượt AI (1 PR, 1 file SQL)
Thầy giao tối ưu toàn bộ trong đêm 14→15/12 (được merge và chạy SQL an toàn).
- `0024_rls_nhanh_hon.sql` (+ kiểm thử PGlite): viết lại mọi chính sách RLS trong public, bọc `auth.uid()`, `is_teacher()`, `is_admin()`, `my_student_id()`, `can_edit_grade_rules()` thành `(select …)` (cảnh báo Auth RLS Initialization Plan, 29 chỗ). Dùng ALTER POLICY, không xoá gì. File chạy một lần: `supabase/nang-cap/2026-12-15-rls-nhanh-hon.sql`. `app_schema_version()` = 24; Tình trạng hệ thống dò bằng số phiên bản (`atLeast`).
- `xlsx` chỉ tải khi bấm xuất / nhập (export.ts, class-export.ts, parse-xlsx.ts, programs.tsx): trang lớp nhẹ hơn.
- Email → AI: `compactMailText` (link thành tên miền, bỏ trích dẫn thư cũ khi thư mới đủ dài, tối đa 8000 ký tự); `fast` = thinkingBudget 0.
- Vercel: thêm biến `GEMINI_MODEL=gemini-flash-lite-latest` (production + preview), không đụng khoá.

Cần A: không có.

## 2026-12-14 · Claude B — Bước 19: giao diện iPhone + lỗi hết lượt Gemini (1 PR, không có SQL)
Thầy dùng iPhone Pro Max, thấy giao diện điện thoại chưa ổn; email lỗi "hết lượt AI" lặp dài.
- `viewportFit: cover` + chừa vùng tai thỏ / thanh home (`env(safe-area-inset-*)`) cho header, nội dung, thanh điều hướng dưới, chuông, hộp thoại (cả trang sinh viên).
- Màn cảm ứng (`pointer: coarse`): ô nhập ≥16px để Safari không tự phóng to (thêm `IosViewport` đặt maximum-scale=1 chỉ trên iOS); nút chỉ có biểu tượng tối thiểu 44px. Ô chọn nhỏ cố ý dùng `data-compact`.
- Hộp thoại trên điện thoại bám phía trên để bàn phím không che ô nhập.
- Bảng rộng cuộn ngang (min-w) thay vì ép chữ.
- Email: tách `ShellFrame` khỏi TeacherShell; email lỗi / đang chờ gom vào một khối thu gọn, lỗi chung ghi một lần, nút nhỏ; tiêu đề chiếm hết hàng; chỉ hiện 6 email, có nút Xem thêm.
- Gemini 429: đọc `details` để phân biệt hết lượt theo ngày / theo phút, ghi log `gemini 429` (không có khoá); hết lượt ngày thì không thử lại cùng model, cron dừng lấy email mới trong lượt chạy đó.

Cần A: không có.

## 2026-12-14 · Claude B — Bước 18: sửa giao diện Việc của tôi (1 PR, không có SQL)
Thầy báo trang Việc của tôi khó đọc: ô trạng thái chiếm cả hàng, tiêu đề bị ép mỗi dòng một chữ.
- Nguyên nhân: `MirrorSelect` có sẵn `w-full`; `cx` chỉ nối chuỗi nên `w-auto` không thắng. Ô chọn cần độ rộng riêng phải dùng `w-auto!` (như các trang Bộ môn).
- Hàng việc mới: tiêu đề một dòng rộng, nút báo cáo + xoá bên phải; hàng phụ có nhãn trạng thái nhỏ (`StatusPill`), hạn, ưu tiên, loại, nguồn, địa điểm. Việc bộ môn giao cho tôi dùng cùng bố cục.
- Lịch sắp tới trống thì không chiếm cột, chỉ còn một dòng nhỏ cạnh tiêu đề Việc cần làm.
- Báo cáo tháng, Hỏi đáp: lưới dùng `minmax(0,…)`; ô tháng `w-auto!`; bản nháp báo cáo dùng chữ thường thay chữ đều.

Cần A: không có.

## 2026-12-14 · Claude B — Bước 17: việc kiểu Notion + báo cáo tháng (1 PR, 1 file SQL)
Thầy chọn: một app thay Notion, GV tự tạo loại việc, tick việc nào vào báo cáo tháng.
- `0023_viec_bao_cao.sql` (+ kiểm thử PGlite): loại việc riêng, trạng thái việc, tick báo cáo cho việc cá nhân và việc bộ môn, hàm `my_report`. File chạy một lần: `supabase/nang-cap/2026-12-14-viec-bao-cao.sql` (sau file 0022).
- Việc của tôi: lọc theo loại, trạng thái Chưa làm / Đang làm / Xong, nút tick báo cáo, thẻ "Việc bộ môn giao cho tôi" (đổi trạng thái, tick, mở ở Bộ môn). Giao việc cho GV khác vẫn ở Bộ môn → Công việc (đã có từ 0010).
- Trang mới `/viec/bao-cao`: chọn tháng → bản nháp 4 phần (giảng dạy, việc bộ môn, việc khác theo loại, việc chuyển tháng sau).

Cần A: không có.

## 2026-12-14 · Claude B — Bước 16: tình trạng hệ thống + dọn cảnh báo Supabase (1 PR, 1 file SQL)
Thầy yêu cầu rà toàn app, hoàn thiện phần còn dở và đề xuất tính năng.
- Rà: lint / build / kiểm thử sạch; lỗi Vercel 7 ngày chỉ ở phần email (Gemini 503). Vercel thiếu `VAPID_PRIVATE_KEY` nên nhắc khi tắt app chưa chạy; chưa có quy định hạn nộp điểm; file hỏi đáp chưa chạy.
- `0022_an_toan_hieu_nang.sql` (+ kiểm thử PGlite): search_path, chỉ mục khoá ngoại, thu quyền hàm trigger, `app_schema_version()`. File chạy một lần: `supabase/nang-cap/2026-12-14-an-toan-hieu-nang.sql`.
- Quản trị: thẻ Tình trạng hệ thống; thẻ Web Push báo đúng biến còn thiếu; Quy định hạn nộp điểm có nút "Điền mẫu ĐH Văn Hiến".
- Cảnh báo `v_grades` SECURITY DEFINER là cố ý (lọc trong view, 0002). Leaked password protection cần gói Pro: bỏ qua.

Cần A: không có.

## 2026-12-14 · Claude B — Bước 15: hỏi đáp tự động cho sinh viên cố vấn (1 PR, 1 file SQL)
Thầy yêu cầu: nơi sinh viên cố vấn tự hỏi, nhận trả lời tự động; câu không trả lời được thì giảng viên rảnh vào trả lời.
- `0021_hoi_dap.sql` (+ kiểm thử PGlite; đã chạy thử trên Postgres 16): trang hỏi đáp gắn bộ môn, câu hỏi thường gặp, tài liệu nguồn, hàng chờ, chuông loại `qa`. File chạy một lần: `supabase/nang-cap/2026-12-14-hoi-dap.sql`.
- Trang công khai `/hoi/<mã>` + route `/api/hoi/ask` (không đăng nhập, không service_role); trang giảng viên `/hoi-dap`.
- Chưa có câu hỏi thường gặp ban đầu: không tìm thấy quy chế / sổ tay sinh viên; chờ thầy gửi.

Cần A: không có.

## 2026-12-14 · Claude B — Bước 14: lịch + email tự động (1 PR, 1 file SQL)
Thầy yêu cầu tự triển khai luôn: đồng bộ lịch tốt nhất từ Outlook trường, mail / lịch cá nhân, lịch sự kiện của trường; email hằng ngày → việc + hạn tự động.
- `0019_lich_mail_tu_dong.sql` (+ kiểm thử PGlite): lịch pg_cron `so-lop-calendar` đồng bộ link .ics 30 phút / lần (không cần mở app); `my_items` (Việc của tôi); `mail_inboxes` / `mail_items` + `mail_ingest` / `mail_store`. File chạy một lần: `supabase/nang-cap/2026-12-14-lich-mail-tu-dong.sql`.
- Trang `/viec` "Việc của tôi"; mục trên Thời khoá biểu + Dashboard; chuông / Web Push nhắc 24 giờ.
- Email: script Gmail (Apps Script của chính GV) → `/api/mail/inbound` → Gemini → việc + lịch. Outlook trường: quy tắc chuyển tiếp sang Gmail (trường có thể chặn, lỗi 5.7.520).
- Playwright trên Supabase local: `smoke-lich-mail.cjs` đạt; 4 script cũ vẫn đạt.

Cần A: không có.

## 2026-12-11 (khuya) · Claude B — Bước 13: hoàn thiện đợt 2 (1 PR, 1 file SQL)
Thầy duyệt rà soát lần 2: toàn bộ danh sách A (11 sửa lỗi / giao diện) + B 1, 2, 3, 4, 5, 7, 10, 11; bỏ B6, B8; B9 chờ file mẫu.
- `0018_hoan_thien.sql` (+ kiểm thử PGlite): bảng tin lớp, bước kết thúc học kỳ (tự tick việc bộ môn), Web Push (đăng ký thiết bị, lịch pg_cron 10 phút, không cần service_role). File chạy một lần: `supabase/nang-cap/2026-12-11-hoan-thien-dot-2.sql`.
- Giao diện: xem §8 Bước 13 trong CLAUDE.md.
- **Ngoại lệ mới:** `/api/ai/roster` gửi ảnh danh sách lớp (tên + MSSV) cho Gemini, thầy đã đồng ý, có ghi chú trên màn hình, luôn xem trước rồi mới lưu.
- Web Push cần thầy thêm `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` trên Vercel (tạo ở Quản trị → Tạo khoá).
- Playwright trên Supabase local: `smoke-hoan-thien.cjs` đạt; 3 script cũ vẫn đạt.

Cần A: khi nhập lớp thật có thể dùng "Ảnh chụp / PDF (AI)" ở Nhập danh sách; nhớ kiểm lại bảng xem trước trước khi lưu.

## 2026-12-11 (tối) · Claude B — Bước 12: AI đầu kỳ
Thầy duyệt 3 tính năng AI (Gemini, cùng khoá `GEMINI_API_KEY`):
- `0017_ai_dau_ky.sql` (+ kiểm thử PGlite): `sessions.topic`, lịch học của lớp trong phân công (`dept_sections.schedule/start_date/end_date`), `dept_import_sections`. File chạy một lần: `supabase/nang-cap/2026-12-11-ai-dau-ky.sql`.
- Nhập phân công từ file của khoa (ảnh / PDF / Word / Excel) → xem trước, tự ghép GV → lưu; GV bấm "Tạo n lớp của tôi trong Sổ lớp" (tạo hàng loạt, lịch điền sẵn).
- Tab "Buổi học" ở lớp: nội dung từng buổi; "Nhập đề cương (AI)" điền nội dung + tạo bài tập chưa công bố.
- "Soạn thông báo (AI)": viết thông báo theo đúng lịch lớp để GV tự chép gửi nhóm Zalo.
- Sửa kèm: ngữ cảnh lớp gửi AI ghi đúng "Chủ nhật" (trước đây để trống); chép vào bộ nhớ tạm từ trong hộp thoại chạy được cả khi trình duyệt chặn clipboard API.
- Playwright trên Supabase local (Gemini giả): `smoke-ai-dau-ky.cjs` 20 bước đạt; 2 script cũ vẫn đạt.

Cần A: khi nhập lớp thật, có thể dùng "Nhập từ file (AI)" với file phân công của khoa để tạo phân công + lớp nhanh (chỉ tạo khung lớp; danh sách SV vẫn nhập như cũ).

## 2026-12-11 · Claude B — Bước 11: đợt cải tiến (1 PR, 1 file SQL)
Thầy duyệt danh sách `docs/de-xuat-cai-tien-2026-12-11.md`: làm 1, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 16; bỏ 2, 8, 14, 15.
- `0016_grade_due_shared_schedule.sql` (+ kiểm thử PGlite): quy định hạn nộp điểm + ngày thi / hình thức thi của lớp và lớp phân công, việc "Nộp điểm cuối kỳ" tự lấy hạn, nhắc trước 3 / 1 ngày; chia sẻ lịch dạy trong bộ môn; `my_today()`; Realtime cho `notifications`. File chạy một lần: `supabase/nang-cap/2026-12-11-dot-cai-tien.sql`.
- Giao diện: xem §8 Bước 11 trong CLAUDE.md.
- AI bằng Gemini (thầy thêm `GEMINI_API_KEY` trên Vercel): đọc CTĐT; "Báo nghỉ / bù (AI)" ở Thời khoá biểu (buổi bù khác giờ / phòng ghi vào `sessions`, lịch xuất .ics theo luôn); "Từ ảnh chụp (AI)" ở Công việc. Luôn xem trước rồi mới lưu, không gửi tên / MSSV sinh viên cho AI.
- Playwright trên Supabase local: `smoke-dot-cai-tien.cjs` 14 bước, `smoke-ai.cjs` 7 bước (Gemini giả `e2e/gemini-mock.cjs`), đều đạt, không lỗi JavaScript.

Cần A: khi nhập lớp thật, nếu biết ngày thi + hình thức thi thì điền vào `classes.exam_date / exam_form` để app tự tính hạn nộp điểm.

## 2026-12-10 · Claude B — Bước 10: Chương trình đào tạo + vai trò bộ môn
Thầy chốt: app là dự án chung của bộ môn; bỏ "NCS. ThS. Lê Nguyễn Trung Kiên" và không ghi tên thầy ở góc trên; thầy chỉ là quản trị, chức danh trong bộ môn là Giảng viên; ThS. Trần Xuân Hoàng Hải là Phó trưởng bộ môn (bộ môn chưa có trưởng).
- `0015_dept_roles_programs.sql` (+ kiểm thử PGlite): bỏ luật ≥ 1 trưởng bộ môn (admin luôn quản lý); mời trước thành viên bộ môn bằng email (đăng ký xong tự vào đúng vai trò, chức danh); bảng `programs` / `program_courses`, `import_program_courses`, `my_program_courses`. File chạy một lần: `supabase/nang-cap/2026-12-10-ctdt-vai-tro-bo-mon.sql`.
- `/bo-mon` → tab "Chương trình đào tạo" (nhập Excel, file mẫu, xuất Excel, sửa tay); ô "Chọn từ chương trình đào tạo" ở Tạo lớp mới và Thêm môn (học kỳ bộ môn). Phiếu điểm Excel ghi tên GV đang đăng nhập.
- Link mời / link xuất lịch dùng `https://so-lop-two.vercel.app` khi mở từ bản xem trước của Vercel.
- Playwright trên Supabase local: mời trước Phó trưởng BM → đăng ký → tự vào; tạo CTĐT, nhập file 4 môn (dòng nhóm khối kiến thức, dòng tổng bị bỏ); chọn môn tự điền ở 2 hộp thoại.

Cần A: khi nhập dữ liệu thật, môn của lớp nên dùng đúng mã môn như trong CTĐT.

## 2026-12-10 · Claude B — Bước 9: nhập lịch Google (Gmail) + xuất lịch .ics
- `0014_calendar_export.sql` (+ kiểm thử PGlite): link xuất lịch riêng của mỗi GV (token), `calendar_export_items` trả buổi dạy / hạn nộp / việc bộ môn / họp bộ môn, không có dữ liệu sinh viên. File chạy một lần: `supabase/nang-cap/2026-12-10-xuat-lich.sql`.
- Route `/api/calendar/export/<token>.ics` (không khoá bí mật). `/cai-dat`: tab Outlook / Google (Gmail) để nhập lịch, mục "Xuất lịch sang app khác" (Google Calendar, iPhone/Mac, Outlook công việc / cá nhân, tạo link mới, tắt).
- Playwright (iPhone): link Google "nhúng" bị chặn kèm hướng dẫn; tạo link xuất → tải được 16 sự kiện, giờ UTC đúng; tạo link mới → link cũ rỗng; token sai → 404.

Tiếp theo: thầy gửi CTĐT + mã môn → làm chọn CTĐT / môn tự điền thông tin.

## 2026-12-10 · Claude B — Giao diện điện thoại
Thầy thấy Thời khoá biểu trên iPhone chưa tối ưu. Đã sửa (không đổi database):
- Thanh điều hướng dưới đáy màn hình trên điện thoại (Lớp học · Lịch dạy · Bộ môn · Quản trị, có chữ); máy tính giữ thanh trên. Floating Dock nhích lên trên thanh này.
- `/lich` trên điện thoại: thanh công cụ gọn (tiêu đề + Tuần/Tháng cùng hàng), tuần = mỗi ngày một dòng (ngày trống gọn), tháng = lịch tháng thu nhỏ có chấm màu, bấm ngày xem chi tiết. Thẻ buổi dạy ghi "Buổi n" + tên môn.
- Bỏ vòng sáng nhấp nháy quanh chuông thông báo.

## 2026-12-09 (khuya, cuối) · Claude B — Bước 8: lưu file trên Cloudflare R2
Thầy yêu cầu tách phần lưu file (bài nộp, tài liệu bộ môn) sang Cloudflare R2 để không đầy 1 GB của Supabase, tải thẳng bằng presigned URL.
Đã xong:
- `0013_r2_files.sql` (+ kiểm thử PGlite): `r2_check(action, key, size)` (quyền như Storage cũ + đuôi file + dung lượng), `dept_documents.storage`. File chạy một lần: `supabase/nang-cap/2026-12-09-luu-file-r2.sql`.
- API `/api/files/{config,upload,download,delete}` (`@aws-sdk/client-s3` + presigner; khoá R2 chỉ ở biến môi trường Vercel), `web/lib/files.ts` cho trình duyệt; chưa cấu hình R2 thì tự dùng Supabase Storage. Mẫu biến: `web/.env.example`. Hướng dẫn: CLAUDE.md §2b.
- Playwright trên Supabase local (dùng S3 của Supabase local thay R2): SV iPhone nộp file 6 MB + docx, GV mở bằng link 1 giờ, tài liệu bộ môn tải lên / mở / xoá; chặn file mang MSSV khác, quá dung lượng, gửi file khác dung lượng đã ký, SV xoá file.

Cần A: khi nhập bài nộp cũ, `submissions.files` không có `store` → vẫn mở qua Supabase Storage như trước.

## 2026-12-09 (khuya) · Claude B — Bước 7: Học kỳ & phân công giảng dạy của bộ môn
Thầy cho biết: chỉ có 1 bộ môn Marketing (Khoa Quản trị kinh doanh - Marketing), 4 giảng viên (thầy + phó trưởng bộ môn + 2 GV). Mỗi học kỳ: môn – GV phụ trách (nhiều lớp / nhiều GV), các đầu việc phân lớp, phân GV, nộp điểm giữa kỳ, nộp đề thi (đề, đáp án, biên bản, phiếu thẩm định), chấm bài… cần chia việc và tick hoàn thành. Sau này đưa CTĐT lên để quản lý theo mã môn.
Đã xong:
- `0012_dept_terms.sql` (+ kiểm thử PGlite): học kỳ bộ môn, môn, lớp + GV, đầu việc, `dept_create_term`, `dept_sync_term_tasks`. File chạy một lần: `supabase/nang-cap/2026-12-09-hoc-ky-phan-cong.sql`.
- Tab "Học kỳ & phân công": Phân công (theo môn / theo GV, thêm nhiều lớp một lần, sĩ số, GV ghi tên khi chưa có tài khoản), Đầu việc (sửa tên, phạm vi, mục con, hạn), Tiến độ (bảng đầu việc × môn / lớp, tick ô, mở chi tiết, lọc "của tôi").
- Playwright trên Supabase local (máy tính + iPhone): 2 môn, 5 lớp, 3 GV → 19 việc; GV tick trên iPhone, nhận 4 thông báo giao việc.

Cần A: không có (không có dữ liệu sinh viên).

## 2026-12-09 (tối) · Claude B — Bước 6: lịch Outlook (.ics), chuông thông báo, Copy cho nhóm Zalo
Thầy chốt: chưa có Zalo OA, chưa làm Microsoft Graph → lấy lịch Outlook qua link .ics; gộp Bước 5 + 6 deploy một lần (PR #7).
Đã xong:
- `0011_calendar_notifications.sql` (+ kiểm thử PGlite): `calendar_feeds` / `calendar_events` (chỉ chủ sở hữu thấy; ghi qua `sync_calendar_feed`, tối đa 5 lịch / 3000 sự kiện), `notifications` + trigger (được giao việc, bình luận, Chờ duyệt / Hoàn thành, lịch họp mới) + `refresh_my_reminders()` (nhắc 24 giờ tới: hạn việc, họp bộ môn, họp Outlook, buổi dạy, hạn bài tập). Không gửi email.
- API `/api/calendar/sync-ics`: dùng phiên đăng nhập của GV (khoá publishable, không khoá bí mật), chỉ nhận https/webcal, chặn IP nội bộ + kiểm tra lại sau mỗi chuyển hướng, 8 MB / 15 giây; `node-ical` mở rộng lịch lặp (−30 → +180 ngày), đổi múi giờ Windows của Outlook.
- Trang `/cai-dat` (hướng dẫn từng bước lấy link ICS, đồng bộ ngay, đổi màu, ngắt kết nối; bật thông báo trên thiết bị khi app đang mở). `/lich` hiện lịch Outlook (viền nét đứt), tự đồng bộ nếu cũ hơn 30 phút. Chuông 🔔 trên thanh tiêu đề (nhóm Công việc / Lịch họp / Giảng dạy, mở thẳng công việc qua `/bo-mon?task=`). Nút "Copy cho nhóm Zalo" ở công việc, lịch họp, Tổng quan (tóm tắt 7 ngày).
- Thử bằng Playwright trên Supabase local (máy tính + iPhone), đồng bộ thật một file .ics mẫu qua Internet.

Cần A: không có.

Còn chờ thầy: Web Push khi đã tắt app (cần khoá VAPID + cron, §9.5); Zalo OA (§9.6); email phiếu điểm (§9.4).

## 2026-12-09 · Claude B — Bước 5: Không gian Bộ môn (công việc, lịch làm việc, kho tài liệu)
Đã xong:
- `0010_department.sql` (+ kiểm thử PGlite, đã chạy thử trên Supabase local): bộ môn + thành viên, danh mục công việc màu, công việc (người phụ trách, hạn chót ngày giờ, checklist, trao đổi, đính kèm), lịch làm việc, kho tài liệu (bucket `department`). Chỉ thành viên bộ môn đọc/ghi; GV ngoài bộ môn và sinh viên không thấy gì (có kiểm thử). File chạy một lần cho Supabase thật: `supabase/nang-cap/2026-12-09-bo-mon-lich-thong-bao.sql` (gộp cả 0011).
- Trang `/bo-mon` (5 tab). Hạn công việc mình phụ trách hiện trên `/lich` và khung "Hạn chót sắp tới" ở Dashboard. Trang Quản trị cộng dung lượng kho tài liệu bộ môn.
- Thử bằng Playwright (3 giảng viên, máy tính + iPhone): tạo bộ môn, thêm thành viên, giao việc, kéo thả, danh sách, danh mục, đính kèm link, lịch họp / sự kiện cả ngày, tải file, giảng viên ngoài bộ môn bị chặn.

Cần A:
- Không cần nhập dữ liệu bộ môn; thầy tự tạo trên app. Bảng mới không chứa dữ liệu sinh viên.

Đang chờ thầy: Bước 6 (Outlook, Web Push, Zalo), xem CLAUDE.md §9.4–9.7.

## 2026-12-08 (khuya, cuối) · Claude B — Bước 4: điểm danh + QR, bài tập/form, đơn từ, xác nhận điểm, cài đặt lớp, Cổng sinh viên
Đã xong:
- `0008_student_portal.sql`: `link_my_student`, `my_classes`, `my_group_members`, `confirm_my_grades` (+ kiểm thử PGlite). File chạy một lần cho Supabase thật: `supabase/nang-cap/2026-12-08-buoc-4.sql`.
- Trang lớp có đủ tab: Bảng điểm · Sinh viên · Điểm danh (bấm Có mặt/Vắng, cả lớp có mặt, màn chiếu QR đổi mã mỗi phút) · Bài tập & Form (nộp file / điền form / nộp giấy, hạn chót, trừ trễ, công bố, chấm điểm + nhận xét, mở file bằng signed URL) · Đơn từ (duyệt / từ chối, GV ghi đơn & cộng điểm) · Xác nhận điểm (trả lời khiếu nại) · Cài đặt (cờ Cổng SV, số buổi, lịch học cố định + xếp lại ngày, cấu hình điểm).
- Quản lý nhóm: nút % đóng góp → `peer_summary` + “Áp % trung bình”.
- Cổng sinh viên `/sv` (mobile-first): bài tập (Glowing Dropzone tải thẳng lên Storage → `submit_assignment`, nhãn Đúng hạn/Nộp trễ ngay), điểm (khi `show_grades`), điểm danh, gửi đơn, % đóng góp, xác nhận/khiếu nại điểm; `/sv/qr` điểm danh QR. Sinh viên mở trang giảng viên sẽ được chuyển sang `/sv`.
- Thử bằng Playwright trên Supabase local: toàn bộ luồng GV ↔ SV chạy đúng; BT trong GK = trung bình điểm sau trừ trễ (8,5 và 10 − 2×0,5 → 8,75).

- Thầy chốt: **không dùng email sinh viên**. `0009_student_login.sql`: SV kích hoạt bằng MSSV + họ tên, đăng nhập MSSV + mật khẩu; GV "Đặt lại" ở tab Sinh viên. Bỏ nút "Gửi email thông báo"; nhập danh sách không lưu email.

Cần A:
- Khi nhập dữ liệu thật: **không nhập email sinh viên**. Họ tên phải đúng chính tả có dấu (SV dùng họ tên để kích hoạt).

## 2026-12-08 (khuya, sau) · Claude B — Sửa bảng điểm, phân cấp Trường → Năm học → Học kỳ, quản lý nhóm
Theo yêu cầu chỉnh sửa của thầy (cùng nhánh `b/giao-dien-dashboard`, PR #5):
- `0007_hierarchy_groups.sql`: `schools`, `academic_years`, `semesters.academic_year_id/term`, `ensure_academic_year`, `ensure_term`, `auto_group`. Học kỳ cũ tự tách năm học; lớp cũ tự gắn trường. Chạy trong 1 giao dịch.
- Tạo lớp: Trường → Năm học → Học kỳ → Môn → Lớp, bước 2 Thời gian & phòng (+ tổng số buổi). Dashboard chọn Năm học → Học kỳ, thẻ lớp nhóm theo Trường. Tiêu đề lớp 6 cấp.
- Bảng điểm: sắp theo MSSV (đổi được), 2 chữ số thập phân, `100%`, đường ngăn nhóm cột, badge nhóm chọn nhanh, Quản lý nhóm, dock nền đặc + "Gửi email thông báo" (mailto, không tự gửi).
- Kiểm thử: 42 vitest; Playwright với lớp mẫu.

## 2026-12-08 (khuya, tiếp) · Claude B — Bước 2 + Bước 3 xong, chờ thầy duyệt
Nhánh `b/giao-dien-dashboard`.
- **Giao diện Galaxy & Mirror** (`web/components/ui/`): GalaxyBackground (nền cố định, starfield CSS), MirrorCard (tilt ±5° chỉ khi có chuột, sheen, dense), GalaxyButton, HoloBadge, FloatingDock, GlowDropzone, MirrorDialog (0.96→1, 200 ms), MirrorInput/Select/Field. Tôn trọng `prefers-reduced-motion`. Áp cho mọi màn hình cũ.
- **Bảng điểm:** Tab/Shift+Tab, Enter/↑/↓, Esc; lưu xong loé viền xanh ngọc, lỗi viền đỏ hồng + trả giá trị cũ; checkbox chọn SV → thanh nổi "Xuất Excel / Xuất CSV / Bỏ chọn" (không có email, §5.1).
- **Tạo lớp bước 2:** lịch cố định nhiều ca (thứ, tiết, giờ, phòng) + ngày bắt đầu/kết thúc → `class_schedules` + `apply_class_schedule`; xem trước ngày từng buổi (`planSessions`, cùng thuật toán với SQL, có kiểm thử).
- **Dashboard:** nút Học kỳ mới (đặt học kỳ hiện tại), thẻ lớp nghiêng 3D, khung "Lịch dạy 7 ngày tới" + "Hạn chót sắp tới". **/lich:** thời khoá biểu Tuần/Tháng (`lecturer_agenda`).
- **/admin** (chỉ admin): mời / huỷ lời mời / khoá / mở khoá giảng viên, bảng số đếm, thanh dung lượng Storage /1 GB.
- **`0006_lock_lecturer.sql`** (mới, chưa chạy trên Supabase thật): `owns_class`/`owns_semester`/`lecturer_agenda` kiểm thêm `is_teacher()`; `admin_lecturers` liệt kê cả GV đã khoá.
- Kiểm thử: 39 vitest; lint, tsc, build sạch; Playwright trên Supabase local (đăng ký admin → học kỳ → lớp có lịch → nhập 150 SV → lịch tuần/tháng → bảng điểm + dock + CSV → mời GV2 → GV2 đăng ký trên mobile → khoá/mở khoá).
Tiếp theo: Bước 4 (điểm danh + QR, bài tập/form + Storage, Cổng sinh viên) khi thầy duyệt.

## 2026-12-08 (khuya) · Claude B — Nâng cấp "Mini-LMS khép kín", Bước 1 xong
Thầy gửi yêu cầu mới: đa giảng viên, Supabase Storage thay Drive/Forms, lịch giảng dạy, giao diện Galaxy & Mirror.
Đã xong (cùng nhánh `b/giai-doan-2`, PR #3):
- `CLAUDE.md` viết lại theo kiến trúc mới (vai trò, dữ liệu, Storage, quy chuẩn UI §7, lộ trình 4 bước, câu hỏi chờ thầy §9).
- `0004_multitenant_storage.sql`: admin/lecturer/student + mời giảng viên; `class_schedules` + `apply_class_schedule`; bài tập dạng file/form/offline, hạn chót, nhãn Đúng hạn/Nộp trễ, trừ điểm trễ (`v_submissions`, BT trong GK dùng điểm sau trừ trễ); bucket `submissions` + chính sách Storage theo đường dẫn `semester/class/assignment/MSSV_file`; `lecturer_agenda`; `admin_lecturers` (chỉ số đếm).
- Kiểm thử: 35 vitest (PGlite) + 23 bước tích hợp trên Supabase local có Storage thật (`supabase/tests/storage.integration.mjs`).
- App hiện tại nhận vai trò mới (admin/lecturer vào được trang giảng viên).
Chờ thầy: 3 câu hỏi ở CLAUDE.md §9 (email, cách SV đăng nhập, dung lượng). Tiếp theo: Bước 2 (design system) khi thầy duyệt.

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

## 01/01/2027 (đợt 2): Bài tập, Nhóm, Thuyết trình, Tổng quan, TKB
- Hộp chấm bài (`rubric.tsx` GradeOneDialog): con trỏ đặt sẵn ở ô điểm, nút điểm nhanh 10 → 5, nhận xét nhanh khi rubric chưa có câu mẫu, thanh tiến độ, phím Ctrl Enter (lưu & tiếp), Ctrl S, Alt ← →. Danh sách bài nộp có dòng "Đã chấm x/y bài đã nộp"; phím G mở Chấm lần lượt.
- Nhóm (`class-groups-tab.tsx`): ô tìm bạn / MSSV / nhóm / đề tài (không dấu được), nút Chép danh sách (chỉ chép vào bộ nhớ tạm), xem tên bạn chưa vào nhóm, nhắc nhóm chưa có nhóm trưởng; phím N = Quản lý nhóm.
- Thuyết trình (`presentations-tab.tsx`): dòng tình trạng (chưa nhóm / chưa buổi / đã chấm), ô điểm nhóm Enter hoặc ↓ lưu rồi sang đề tài kế, ↑ lên trên, báo đã lưu; nhận xét nhanh bấm là lưu; phím N = Thêm đề tài.
- Thời khoá biểu: ← → đổi tuần / tháng, T hôm nay, W / M kiểu xem. Tổng quan: L = Lên lớp, D = Điểm danh buổi sắp tới.
- `hotkeys.tsx`: phím chữ bất kỳ bấm phần tử có `data-hotkey="<phím>"`. `MirrorInput` nhận `ref`.
