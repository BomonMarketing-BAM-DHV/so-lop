// GET /api/calendar/export/<token>.ics — lịch của một giảng viên cho app lịch khác (Google, iPhone, Outlook) đăng ký.
// Không cần đăng nhập: token 64 ký tự là chìa khoá. Gọi hàm calendar_export_items bằng khoá publishable
// (không dùng khoá bí mật); token sai / đã tắt / GV bị khoá → lịch rỗng (không lộ gì).
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { buildIcs, type ExportItem } from "@/lib/ics-export";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export async function GET(req: Request, ctx: { params: Promise<{ file: string }> }) {
  await connection();
  const token = (await ctx.params).file.replace(/\.ics$/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Không tìm thấy lịch", { status: 404 });
  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const [{ data, error }, grades] = await Promise.all([
    sb.rpc("calendar_export_items", { p_token: token }),
    sb.rpc("calendar_export_grade_items", { p_token: token }), // hạn nộp điểm (0016); chưa nâng cấp thì bỏ qua
  ]);
  if (error) return new Response("Lỗi máy chủ, thử lại sau", { status: 503 });
  const items = [...(data ?? []), ...(grades.error ? [] : (grades.data ?? []))] as ExportItem[];
  const body = buildIcs(items, { name: "Sổ lớp · Lịch dạy & công việc", host: new URL(req.url).host });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="so-lop.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
