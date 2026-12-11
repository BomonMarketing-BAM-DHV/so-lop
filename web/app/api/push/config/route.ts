// GET /api/push/config → { publicKey }: khoá công khai VAPID để trình duyệt đăng ký nhận nhắc việc (Web Push).
// Chưa có VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY trên Vercel → publicKey = null, app ẩn nút bật.
import { connection } from "next/server";
import { json } from "@/lib/r2";

export async function GET() {
  await connection();
  const ok = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  return json({ publicKey: ok ? process.env.VAPID_PUBLIC_KEY : null });
}
