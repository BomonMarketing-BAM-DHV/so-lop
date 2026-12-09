// GET /api/files/config → { r2: true } khi đã cấu hình Cloudflare R2 trên Vercel.
// Chưa cấu hình thì app tiếp tục lưu file trên Supabase Storage như cũ.
import { connection } from "next/server";
import { json, r2Configured } from "@/lib/r2";

export async function GET() {
  await connection(); // đọc biến môi trường lúc chạy, không đóng băng lúc build
  return json({ r2: r2Configured() });
}
