// Đọc link điểm danh trong mã QR của màn chiếu (qr-projector.tsx): …/sv/qr?c=<lớp>&n=<buổi>&s=<phút>&g=<chữ ký>.
// Cổng sinh viên quét mã ngay trong app nên không mở link: lấy 4 tham số rồi gọi qr_checkin.
// Không xét tên miền (bản chính và bản xem trước đều được), chỉ cần đúng đường dẫn /sv/qr và đủ tham số.
export type QrParams = { c: string; n: number; s: number; g: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseQrLink(text: string): QrParams | null {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.pathname.replace(/\/+$/, "") !== "/sv/qr") return null;
  const c = u.searchParams.get("c") ?? "";
  const n = Number(u.searchParams.get("n"));
  const s = Number(u.searchParams.get("s"));
  const g = u.searchParams.get("g") ?? "";
  if (!UUID.test(c) || !Number.isInteger(n) || n < 1 || !Number.isInteger(s) || s < 1 || !g) return null;
  return { c, n, s, g };
}
