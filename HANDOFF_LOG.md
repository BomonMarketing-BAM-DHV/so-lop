# HANDOFF_LOG — nhật ký bàn giao giữa Claude A và Claude B

Mỗi bên đọc file này khi bắt đầu phiên làm việc, và thêm một mục **ở đầu danh sách** khi kết thúc. Mẫu ghi ở `COLLAB.md`.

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
