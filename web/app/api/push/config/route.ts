// GET /api/push/config → { publicKey, missing }: khoá công khai VAPID để trình duyệt đăng ký nhận nhắc việc (Web Push).
// Thiếu VAPID_PUBLIC_KEY hoặc VAPID_PRIVATE_KEY trên Vercel → publicKey = null, app ẩn nút bật;
// missing liệt kê đúng tên biến còn thiếu để trang Quản trị chỉ rõ (chỉ tên biến, không bao giờ trả giá trị khoá riêng).
import { connection } from "next/server";
import { json } from "@/lib/r2";

export async function GET() {
  await connection();
  const missing = (["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"] as const).filter((k) => !process.env[k]);
  return json({ publicKey: missing.length ? null : process.env.VAPID_PUBLIC_KEY, missing });
}
