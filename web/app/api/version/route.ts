// GET /api/version → { sha } của bản đang chạy trên Vercel. Trình duyệt so với bản đang mở (NEXT_PUBLIC_BUILD_SHA):
// khác nhau nghĩa là đã có bản mới, hiện nút "Tải lại" (components/update-banner.tsx).
import { connection } from "next/server";

export async function GET() {
  await connection();
  return Response.json({ sha: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" }, { headers: { "cache-control": "no-store" } });
}
