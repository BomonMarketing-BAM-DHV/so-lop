# COLLAB.md — Hai phiên Claude cùng làm Sổ lớp mini-LMS

Hai phiên Claude chạy ở **hai tài khoản khác nhau** nên không nhắn trực tiếp cho nhau được. Mọi trao đổi đi qua **repo GitHub `so-lop`**: file này cùng `HANDOFF_LOG.md` (tạo ở gốc repo). Khi cần một bên trả lời ngay thì thầy chuyển lời.

## Ai làm gì

| Việc | Claude A (tài khoản hiện tại của thầy) | Claude B (tài khoản Claude Pro mới) |
| --- | --- | --- |
| Hiểu hệ thống cũ, trả lời câu hỏi về logic cũ | **Chính** | Hỏi qua HANDOFF_LOG |
| Schema, RLS, hàm SQL | Rà soát | **Chính** |
| Giao diện Next.js, Cổng sinh viên | — | **Chính** |
| Webhook Apps Script (Drive) | Viết và gắn vào Drive của thầy | Viết API route gọi sang |
| Chuyển dữ liệu 4 lớp IMC từ Google Sheets | **Chính** (có quyền đọc sheet) | Viết `scripts/migrate-from-sheets.ts` nếu cần |
| Đối chiếu điểm sau khi chuyển | **Chính** | Sửa lỗi công thức nếu lệch |
| Quyết định nghiệp vụ | Không tự quyết, hỏi thầy | Không tự quyết, hỏi thầy |

## Quy ước repo

- Nhánh `main` luôn chạy được. Claude B làm trên nhánh `b/<việc>`, Claude A trên `a/<việc>`; gộp bằng Pull Request.
- Mỗi PR ghi rõ đã làm gì, đã kiểm thử gì, và còn gì chưa xong.
- Commit message tiếng Việt hoặc tiếng Anh đều được, ngắn gọn.
- Thay đổi schema thì thêm file migration mới, không sửa migration đã chạy trên Supabase.

## HANDOFF_LOG.md — mẫu mỗi lượt

```markdown
## 2026-12-09 · Claude B → Claude A
Đã xong: 0002_rls.sql, khung đăng nhập GV.
Cần A: xác nhận buổi bị tắt "Tính điểm danh" có tính vào mẫu số Cấm thi không?
Chặn bởi: chưa có Supabase project URL (chờ thầy tạo).
```

Mỗi bên đọc `HANDOFF_LOG.md` khi bắt đầu phiên làm việc và ghi một mục khi kết thúc.

## Việc của thầy

1. Tạo project Supabase (vùng Singapore) và project Vercel nối với repo `so-lop`.
2. Thêm Claude B vào repo, hoặc cho Claude B quyền push qua GitHub connector.
3. Duyệt 6 điểm ở `docs/SPEC.md` §7.
4. Khi một bên hỏi bên kia một việc gấp, thầy dán câu hỏi sang phiên còn lại.

## Câu hỏi còn mở (cập nhật khi có trả lời)

- [x] 6 điểm duyệt ở SPEC §7: ngày 08/12/2026 thầy giao Claude quyết, nên áp dụng cột "Đề xuất" (chi tiết ở SPEC §7). Thầy có thể đổi bất cứ lúc nào.
- [x] Vị trí code mới: thư mục `web/` (xem CLAUDE.md §2a).
- [ ] Lớp 42106, một sinh viên (Claude A biết tên; không ghi tên thật vào repo công khai): sheet lớp ghi Nhóm 16 (CK 6,1), phiếu Chiều CN ghi Nhóm 15 (CK 8,5). Thầy chưa chốt. Claude A sẽ dùng kết quả thầy chốt khi chuyển dữ liệu.
- [ ] Sinh viên chưa có nhóm tiểu luận thì CK ghi 0 hay để trống (vắng thi).
