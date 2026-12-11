# Đề xuất cải tiến Sổ lớp (rà toàn app, 11/12/2026)

Thầy đánh dấu mục duyệt (vd "duyệt 1–9, 12, bỏ AI"), em làm hết trong một đợt, một PR, một file SQL.
"SQL: có" = thầy phải chạy 1 file nâng cấp trên Supabase trước khi merge (cả đợt gộp chung 1 file).

## A. Ưu tiên cao: việc thầy đang vướng tuần này

1. **Tự tính + nhắc hạn nộp điểm** (SQL: có)
   - Làm gì: mỗi lớp học phần (ở "Học kỳ & phân công" và ở lớp riêng của GV) có thêm *ngày thi* và *hình thức thi* (tự luận / trắc nghiệm / tiểu luận / vấn đáp / thực hành / đồ án). Bảng *quy định hạn nộp điểm* theo trường + hình thức, vd "Văn Hiến, tự luận: 7 ngày sau ngày thi". App tự tính hạn nộp điểm giữa kỳ / cuối kỳ của từng lớp, gắn vào đầu việc "Nộp điểm cuối kỳ" sẵn có, hiện trên Thời khoá biểu và Dashboard, đổ vào link lịch xuất sang Google / iPhone, chuông nhắc trước 3 ngày và 1 ngày.
   - Vì sao: lớp 261MAR42106 tới hạn hôm nay mà phải dò tay trong thư văn phòng.
   - Cần thầy: gửi quy định số ngày của từng trường theo hình thức thi.

2. **Báo cáo sinh viên vắng** (SQL: không)
   - Làm gì: tab Điểm danh có nút "Xuất SV vắng" với ngưỡng chỉnh được (mặc định vắng > 3 buổi). File Excel gồm MSSV, họ tên, số buổi vắng có phép / không phép, các ngày vắng, ghi chú "Cấm thi" nếu đã quá ngưỡng. Thêm nút xuất gộp nhiều lớp của cùng học kỳ / cùng trường thành 1 file (mỗi lớp 1 sheet) để gửi văn phòng khoa.
   - Vì sao: văn phòng khoa Văn Hiến vừa xin đúng danh sách này.

3. **Lịch chung bộ môn** (SQL: có)
   - Làm gì: ở Cài đặt, mỗi giảng viên tự bật "Chia sẻ lịch dạy với bộ môn". Chỉ chia sẻ giờ, phòng, mã lớp, tên môn, không có dữ liệu sinh viên. Tab "Lịch làm việc" của bộ môn có lớp "Lịch dạy cả bộ môn" (mỗi người một màu, lọc theo người) và gợi ý giờ trống chung khi tạo lịch họp.
   - Vì sao: xếp họp, dạy thay, coi thi phải hỏi từng người.

## B. Tiện ích giảng dạy hằng ngày

4. **"Hôm nay" trên Dashboard** (SQL: không)
   - Một khung gom việc trong ngày: buổi dạy hôm nay (bấm để điểm danh ngay), buổi đã qua mà chưa điểm danh, đơn xin phép chờ duyệt, bài nộp chưa chấm, khiếu nại điểm mới, hạn nộp điểm / việc bộ môn sắp tới.

5. **Điểm danh và bảng điểm trên điện thoại** (SQL: không)
   - Điểm danh dạng thẻ to, bấm 1 chạm Có / Vắng P / Vắng KP / Trễ, có lọc "chưa điểm".
   - Bảng điểm trên điện thoại: cột họ tên cố định khi cuộn ngang, hoặc chế độ xem từng sinh viên.
   - Vì sao: bảng 150 dòng hiện vẫn là bảng của máy tính.

6. **Tạo lớp từ phân công bộ môn** (SQL: không)
   - Ở "Học kỳ & phân công", GV bấm "Tạo lớp này trong Sổ lớp của tôi": tự điền trường, học kỳ, mã môn (theo CTĐT), mã lớp, sĩ số. Không phải gõ lại.

7. **Xuất / sao lưu toàn bộ lớp cuối kỳ** (SQL: không)
   - Một nút xuất 1 file Excel nhiều sheet: danh sách, điểm danh, bài nộp, điểm, nhóm, đơn từ. Để lưu hồ sơ và phòng sự cố, vì gói Supabase miễn phí không có sao lưu khôi phục theo thời điểm.

8. **Nhật ký sửa điểm** (SQL: có)
   - Ghi lại ai sửa điểm nào, lúc nào, từ bao nhiêu thành bao nhiêu. Xem được ở từng sinh viên. Phục vụ khi sinh viên khiếu nại hoặc nhiều người cùng chấm.

9. **Kiểm tra lớp khớp CTĐT** (SQL: không)
   - Khi tạo lớp hoặc thêm môn mà mã môn không có trong CTĐT, hoặc tên / tín chỉ lệch, app cảnh báo nhẹ.
   - Tab CTĐT thêm cột "Học kỳ này đang mở mấy lớp".

## C. Chất lượng, an toàn, độ ổn định

10. **Trang lỗi thân thiện** (SQL: không)
    - App chưa có trang báo lỗi / "không tìm thấy" riêng. Khi lỗi mạng hoặc link sai sẽ thấy trang trắng. Thêm trang tiếng Việt có nút "Thử lại" / "Về trang chính".

11. **Cài app lên điện thoại (PWA) cho đúng** (SQL: không)
    - File cài đặt của app mới vẫn dùng màu trắng / xanh cũ và chưa có service worker, nên cài lên màn hình chính iPhone hiển thị lệch màu và không mở được khi mạng chập chờn.
    - Sửa màu theo giao diện Galaxy, thêm service worker tối thiểu (mở được khung app khi mất mạng). Đây cũng là bước chuẩn bị cho thông báo đẩy (Web Push).

12. **Tự động kiểm tra trước khi merge** (SQL: không)
    - GitHub Actions tự chạy lint, kiểm tra kiểu, 90+ kiểm thử và build mỗi khi có PR. Thầy thấy dấu ✓ xanh trước khi bấm Merge.
    - Đưa các kịch bản bấm thử Playwright (hiện em chạy ngoài repo) vào repo.

13. **Dọn nhỏ** (SQL: không)
    - Nhãn Excel "Phiếu điểm" ghi đúng trường của lớp.
    - Các ô số (tín chỉ, số buổi) trên điện thoại hiện bàn phím số.
    - Chuông thông báo hỏi máy chủ mỗi 60 giây chuyển sang nhận đẩy (Realtime) để đỡ tốn pin.

## D. AI (cần thầy quyết, vì cần khoá API bí mật và gửi dữ liệu ra ngoài)

14. **Soạn nhận xét sinh viên**
    - GV bấm "Gợi ý nhận xét", AI viết 2–3 câu từ số liệu: chuyên cần, điểm thành phần, nộp đúng / trễ hạn. GV sửa rồi mới lưu.
    - Chỉ gửi số liệu, **không gửi tên / MSSV**.

15. **Tóm tắt chuyên cần + cảnh báo sớm**
    - Mỗi tuần, mỗi lớp có 1 đoạn tóm tắt và danh sách sinh viên có nguy cơ cấm thi / rớt.
    - Phần danh sách có thể làm không cần AI (theo ngưỡng). AI chỉ viết lời tóm tắt.

16. **Đọc CTĐT từ PDF / Word**
    - Khi trường gửi CTĐT không phải Excel, AI đọc bảng môn để nhập vào tab CTĐT. Thầy xem trước rồi mới lưu.

- Cần cho cả nhóm D:
  - thầy đồng ý dùng một khoá API AI (Claude của Anthropic; sau đó thầy chọn Gemini, xem CLAUDE.md §2), chỉ đặt trong biến môi trường Vercel;
  - chi phí ước vài chục nghìn đồng / tháng với mức dùng của bộ môn;
  - vẫn giữ nguyên tắc **không chấm bài tự động bằng AI**.
- Đề xuất: làm A, B, C trước. Nhóm D làm ở đợt sau, khi thầy chốt chuyện khoá API.

## Còn chờ thầy từ trước
- Thông báo đẩy khi đã tắt app (cần khoá VAPID / service_role).
- Zalo OA.
- Xác nhận R2 đã chạy (xem thanh dung lượng ở trang Quản trị trên địa chỉ chính).
- Nâng trần 50 MB/file.
