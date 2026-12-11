// GET /api/ai/config → { enabled }: có khoá Claude API trên máy chủ hay không (để hiện / ẩn nút "Đọc bằng AI").
import { connection } from "next/server";
import { aiConfigured } from "@/lib/ai";
import { json } from "@/lib/r2";

export async function GET() {
  await connection(); // đọc biến môi trường lúc chạy, không đóng băng lúc build
  return json({ enabled: aiConfigured() });
}
