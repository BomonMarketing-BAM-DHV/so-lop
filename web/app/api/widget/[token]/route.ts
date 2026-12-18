// GET /api/widget/<khoá> — dữ liệu gọn cho widget màn hình chính (app Scriptable trên iPhone / iPad).
// Không cần đăng nhập: khoá 64 ký tự (Cài đặt → Widget màn hình chính) là chìa khoá, thu hồi được.
// Gọi widget_feed (0034) bằng khoá publishable, không dùng khoá bí mật. Khoá sai / đã tắt → 404, không lộ gì.
// Không có tên / MSSV sinh viên, không có ghi chú việc.
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { publicOrigin } from "@/lib/brand";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" },
  });

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  await connection();
  const token = (await ctx.params).token.replace(/\.json$/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: "Khoá widget không đúng" }, 404);
  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("widget_feed", { p_token: token });
  if (error) return json({ error: "Lỗi máy chủ, thử lại sau" }, 503);
  if (!data) return json({ error: "Khoá widget đã tắt hoặc đã đổi. Tạo khoá mới ở Cài đặt." }, 404);
  return json({ ...data, app: publicOrigin() });
}
