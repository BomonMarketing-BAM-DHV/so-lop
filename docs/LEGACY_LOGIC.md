# LEGACY_LOGIC — Logic hệ thống cũ (chép chính xác từ mã Apps Script)

Nguồn: dự án Apps Script lớp MAR42107, gồm 11 file. Các file chính:
- `SoLop.gs`: web app giảng viên.
- `SoLopExt.gs`: cấu hình điểm và công thức.
- `SoLopCong.gs`: quản lý Cổng sinh viên.
- `SoLopApi.gs`: cache và API.
- 4 script cũ: kiểm tra bài cá nhân, kiểm tra bài nhóm, email kết quả, lưu trữ.

Đã kiểm chứng trên dữ liệu thật học kỳ HK1 2026–2027.

## 1. Bố cục sheet cũ (để viết script chuyển dữ liệu)

Tab **Danh sách sinh viên**: dòng 2 là tiêu đề, sinh viên bắt đầu từ dòng 3. Code tìm cột theo tên tiêu đề, không tìm theo vị trí.

| Cột | Tiêu đề | Bảng mới |
| --- | --- | --- |
| B | MSV / MSSV | `students.student_code` |
| C | Họ và Tên | `students.full_name` |
| D | Email | `students.email` |
| E | Nhóm Thuyết Trình | `enrollments.tt_group_id` |
| F | Nhóm tiểu luận CK | `enrollments.ck_group_id` |
| G | % đóng góp CK (0–1, trống = 100%) | `enrollments.ck_pct` (×100) |
| H | % đóng góp TT (0–1, trống = 100%) | `enrollments.tt_pct` (×100) |
| I…AB | Buổi 1…Buổi 20 (checkbox) | `attendance` |
| AC…AH | Số buổi đi học, Trễ, Về sớm, Số buổi vắng, Vắng có phép, Vắng không phép | tính trong `v_grades` |
| AI | Điểm trừ (nhập tay) | `enrollments.minus_pts` |
| AJ | Điểm cộng (tổng từ Form) | `requests` type bonus |
| AK…AO | Điểm thường xuyên, Điểm thuyết trình, Điểm khuyến khích, Điểm giữa kỳ, Điểm cuối kỳ | `v_grades`; khuyến khích → `enrollments.bonus_kk` |
| AP | Cấm thi | `v_grades.attendance_status` |

Lưu ý: thứ tự cột G/H ở mỗi lớp có thể khác nhau, nên phải đọc theo tên tiêu đề.

Các tab khác:
- **Dashboard**: ô C6 là "Số ngày học". Bảng lịch bắt đầu từ dòng 20 (Buổi 1): cột C là ngày, cột E là "Tính điểm danh".
- **Tiểu luận cuối kỳ**: B Nhóm, C Đề tài, H Điểm, I Nhận xét. Dòng đầu của nhận xét là "Xếp loại – lời phê".
- **Danh sách đề tài**: B buổi, C nhóm, D đề tài.
- **Nhóm trưởng**: Loại (TT/CK), Nhóm, MSSV, Họ tên.
- **Sinh viên gửi**: thời gian, loại ("Đăng ký nhóm" / "Đánh giá TT" / "Đánh giá CK"), MSSV, họ tên, nhóm TT, nhóm CK, JSON ratings, trạng thái.
- **Bài tập giao**: Bài, Tên bài, Loại, Đề bài, Link Drive, Hạn nộp, Kiểm tra lần cuối.
- **Form Responses 1**: QUERY(IMPORTRANGE) từ file chung "Lưu Trữ Thông Tin", lọc theo cột Lớp. Các cột:
  - A Timestamp, B Họ tên, D MSSV, E Lớp, G Loại Yêu Cầu ("Nghỉ Phép" / "Đi Trễ" / "Về Sớm" / "Điểm Cộng").
  - H ngày về sớm, I ngày đi trễ, J ngày nghỉ phép, K điểm cộng.
- **Đơn đã bỏ**: khoá `yyyy-mm-dd hh:mm:ss|MSSV` của những đơn bị huỷ (trùng hoặc sai).

## 2. Chuẩn hoá

- MSSV: `upper(bỏ mọi khoảng trắng)`.
- Tên dùng để so khớp file: chữ thường → NFD → bỏ dấu → `đ`→`d` → bỏ mọi ký tự không phải `[a-z0-9]`.
- Điểm cộng trong Form có thể là chuỗi "1,5" hoặc "1.5": đổi dấu phẩy thành dấu chấm rồi chuyển sang số, lỗi thì tính 0.

## 3. Công thức điểm (tab "Cấu hình điểm", mỗi lớp một bộ)

### 3.1 Tham số mặc định

| Khoá | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `dem_buoi` | Số buổi đã học = buổi đã điểm danh (có ≥1 tick, và "Tính điểm danh" bật) hoặc = tổng số buổi | marked |
| `phep_khop_ngay` | Đơn nghỉ phép chỉ tính khi trùng ngày có buổi học | true |
| `tre_tru_vang` | Trễ / về sớm được trừ bớt vào số buổi vắng | false |
| `tx_goc`, `tx_max` | TX gốc, TX tối đa | 7, 10 |
| `tru_kp`, `tru_cp` | Trừ mỗi buổi vắng không phép / có phép | 1, 0.5 |
| `tru_tre`, `tru_som` | Trừ mỗi lần trễ / về sớm | 0.25, 0.25 |
| `hs_cong`, `hs_tru` | 1 điểm cộng / 1 điểm trừ = bao nhiêu điểm TX | 0.25, 0.25 |
| `gk_tx`, `gk_bt`, `gk_tt` | Hệ số TX, bài tập, thuyết trình trong GK | 1, 1, 2 |
| `gk_max` | GK tối đa | 10 |
| `ck_pct_trong` | % CK để trống thì tính 100% (false: tính 0) | true |
| `mau_so` | Tỉ lệ vắng chia cho tổng số buổi hay số buổi đã điểm danh | total |
| `rot`, `ct` | Ngưỡng Rớt môn / Cải thiện chuyên cần | 0.30, 0.05 |
| `lech_pct` | Ngưỡng cảnh báo lệch % đóng góp | 15 |

### 3.2 Công thức

```
held       = dem_buoi=='total' ? session_total : số buổi (counted) có ≥1 sinh viên được tick
present    = số buổi được tick có mặt
late/early = số đơn "Đi Trễ" / "Về Sớm" (không tính đơn đã bỏ)
absent     = max(0, held − present − (tre_tru_vang ? late+early : 0))
absent_ok  = min(absent, số đơn nghỉ phép [trùng ngày học nếu phep_khop_ngay])
absent_ko  = absent − absent_ok
bonus      = tổng điểm cộng (không tính đơn đã bỏ)
TX = clamp(0, tx_max, tx_goc − late·tru_tre − early·tru_som − absent_ko·tru_kp − absent_ok·tru_cp + bonus·hs_cong − minus·hs_tru)
TT = điểm nhóm thuyết trình × %TT        (%TT trống = 100%)
GK = min(gk_max, KK + (BT có số ? (TX·gk_tx + BT·gk_bt + TT·gk_tt)/(gk_tx+gk_bt+gk_tt)
                                 : (TX·gk_tx + TT·gk_tt)/(gk_tx+gk_tt)))
CK = (chưa có nhóm CK hoặc nhóm chưa có điểm) ? trống : điểm tiểu luận nhóm × %CK
Cấm thi: r = absent / (mau_so=='marked' ? held : session_total)
         r ≥ rot → "Rớt Môn"; r ≥ ct → "Cải thiện chuyên cần"; còn lại "Đạt chuyên cần"
```

### 3.3 Làm tròn và hiển thị

- GK, CK hiển thị 1 chữ số thập phân, làm tròn nửa lên (ROUND_HALF_UP).
- Phiếu điểm có "điểm chữ": chữ số hàng đơn vị viết hoa + chữ số thập phân.
  - Hàng đơn vị: Không/Một/Hai/Ba/Bốn/Năm/Sáu/Bảy/Tám/Chín.
  - Thập phân: không/một/hai/ba/**tư**/năm/sáu/bảy/tám/chín.
  - Ví dụ: 7,8 → "Bảy tám"; 6,4 → "Sáu tư"; 8,0 → "Tám không"; 10 → "Mười".

### 3.4 Ca kiểm thử bắt buộc (dữ liệu thật, đã khớp với `v_grades`)

Lớp MAR42109, 15 buổi, 11 buổi đã điểm danh. Một sinh viên:
- Đi học 10 buổi, vắng 1 buổi có đơn phép trùng ngày.
- Điểm cộng 4 + 2 = 6.
- Nhóm TT 7,8 (100%), khuyến khích 0,3, chưa có điểm bài tập.
- Nhóm CK 8,6 (100%).

Kết quả:
- TX = 7 − 0,5 + 6×0,25 = **8,0**
- GK = 0,3 + (8,0 + 7,8×2)/3 = **8,2**
- CK = **8,6**
- 1/15 = 6,7% → "Cải thiện chuyên cần"

Thêm ca: %CK 95% với điểm nhóm 6,6 → CK 6,3; %CK trống với nhóm 5,6 → 5,6.

## 4. Điểm danh QR

Hệ thống cũ (`SL_qrTick`):

```
slot = floor(now_ms / 60000)
sig  = base64url(HMAC_SHA256(key = QR_KEY của lớp, msg = spreadsheetId + '|' + buổi + '|' + slot)), bỏ '=', lấy 16 ký tự đầu
```

Bản mới giữ nguyên thuật toán nhưng thay `spreadsheetId` bằng `classes.id` và khoá bằng `classes.qr_secret`. Đề xuất URL dạng `/sv/<classId>/qr?b=<buổi>&t=<slot>&s=<sig>`. Server nên nhận cả chữ ký của `slot` hiện tại lẫn `slot − 1`, để sinh viên quét sát lúc đổi mã vẫn được. Sinh viên phải đăng nhập, rồi ghi `attendance(present=true, source='qr')`. Màn chiếu tự đổi mã mỗi 60 giây và hiện số bạn có mặt.

## 5. Kiểm tra nộp bài qua Drive

- Đọc tất cả file trong thư mục, kể cả thư mục con, tối đa 3.000 file. Chuẩn hoá tên file theo §2.
- Bài cá nhân: đã nộp khi tên file chứa MSSV (chuẩn hoá) **hoặc** họ tên (chuẩn hoá).
- Bài nhóm: đã nộp khi tên file chứa `nhom<số>` (vd. "Báo cáo Nhóm 1.pdf" → `baocaonhom1pdf` chứa `nhom1`). Cẩn thận: `nhom1` cũng khớp với `nhom10`…`nhom16`, nên bản mới so khớp có ranh giới số. Cả nhóm cùng được tick. Bài "Nhóm giữa kỳ" dùng nhóm TT, "Nhóm cuối kỳ" dùng nhóm CK.
- Chỉ **thêm** tick (`source='drive_scan'`), không bao giờ bỏ tick giảng viên đã đánh tay. Ghi `last_scanned_at`.

## 6. % đóng góp nhóm

- Mỗi sinh viên gửi ratings `{mssv: 0..100}` cho mọi thành viên trong nhóm (TT hoặc CK), kể cả chính mình. Gửi lại thì ghi đè.
- Với mỗi thành viên X:
  - `avg` = trung bình điểm **các bạn khác** chấm cho X (không tính tự chấm), làm tròn.
  - `self` = X tự chấm; `lead` = nhóm trưởng chấm X.
- Cảnh báo lệch khi |self − avg| > lech_pct hoặc |lead − avg| > lech_pct. Bạn bị cảnh báo thì không tự áp %; giảng viên chốt tay.
- "Áp %" cho cả nhóm: ghi `avg` vào `tt_pct`/`ck_pct` cho các bạn không bị cảnh báo.
- Quyết định thực tế của thầy ở HK1 2026–2027: khi thành viên và nhóm trưởng lệch nhau thì **theo nhóm trưởng**.
- Sinh viên đổi nhóm sau khi đã mở đánh giá: bản mới phải chờ giảng viên duyệt. Hệ thống cũ cho duyệt tự động, từng gây tranh chấp.

## 7. Đơn từ & xác nhận điểm

- Loại đơn: nghỉ phép (kèm ngày), đi trễ (ngày), về sớm (ngày), điểm cộng (số điểm, ngày).
- Lỗi thực tế ở hệ thống cũ:
  - Sinh viên gõ sai MSSV hoặc chọn nhầm lớp: 9 ca trong một học kỳ.
  - Nộp trùng đơn điểm cộng, bị tính 2 lần.
- Bản mới xử lý:
  - Sinh viên đăng nhập nên không gõ MSSV.
  - Unique index `(enrollment_id, type, for_date)` cho đơn còn hiệu lực.
  - Giảng viên vẫn có nút "Bỏ đơn" (status `rejected`/`duplicate`) và "Khôi phục".
- Xác nhận điểm:
  - Sinh viên bấm "Xác nhận" hoặc gửi ý kiến; hệ thống lưu ảnh chụp GK/CK lúc đó.
  - Giảng viên trả lời, có thể "mời xác nhận lại".
  - Điểm đổi sau khi đã xác nhận → trạng thái tự chuyển `updated`.
  - Có hạn chót; quá hạn thì khoá và mặc định là đồng ý.

## 8. Phiếu điểm GK–CK (mẫu đã dùng)

- Tiêu đề trường/khoa; tên học phần; mã lớp; lớp; học kỳ; hình thức thi; ngày chấm; giảng viên.
- Cột: STT, MSSV, Họ tên, Nhóm tiểu luận, % GK, % CK, GK (số, chữ), CK (số, chữ), Ghi chú.
- Cuối phiếu: ngày tháng, "GIẢNG VIÊN", tên giảng viên.
- Bảng phụ "Bảng điểm chi tiết" của nhóm CK gồm 9 tiêu chí:
  - TC1 Nghiên cứu 2,0
  - TC2 Mục tiêu & KPI 1,0
  - TC3 Insight–Big Idea–Thông điệp 1,5
  - TC4 IMC Mix 1,5
  - TC5 Content Plan 1,5
  - TC6 Ngân sách 1,0
  - TC7 Timeline 0,5
  - TC8 Báo cáo KPI 0,5
  - TC9 Nhất quán & trình bày 0,5
  - Tổng 10, kèm Xếp loại, Lời phê, Điểm mạnh, Cần cải thiện.
- Lưu ở `class_groups.detail` (jsonb), `verdict`, `remark`, `comment`.

## 9. Cổng sinh viên — cờ bật/tắt theo lớp (`classes.portal`)

`open` (bật Cổng), `show_grades` (xem TX/TT/GK/CK), `self_register` (tự đăng ký nhóm), `groups_ck` (số nhóm CK, mặc định 16), `peer_tt`, `peer_ck` (mở đánh giá %), `show_topics` (xem đề tài và lịch thuyết trình), `monitor` (lớp trưởng điểm danh), `qr` (điểm danh QR), `confirm` (mở xác nhận điểm).
