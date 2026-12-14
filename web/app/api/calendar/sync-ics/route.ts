// POST /api/calendar/sync-ics  { feed_id }  + header Authorization: Bearer <phiên đăng nhập của giảng viên>
// Tải link lịch .ics của chính giảng viên đó, đọc bằng node-ical rồi lưu qua hàm sync_calendar_feed.
// Dùng khoá publishable + phiên của người gọi → RLS vẫn áp dụng; KHÔNG dùng khoá bí mật.
import { createClient } from "@supabase/supabase-js";
import { FeedError } from "@/lib/feed-url";
import { fetchIcs } from "@/lib/ics-fetch";
import { parseIcs } from "@/lib/ics";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return json({ error: "Chưa đăng nhập." }, 401);
  const input = (await req.json().catch(() => ({}))) as { feed_id?: unknown };
  const feedId = typeof input.feed_id === "string" && /^[0-9a-f-]{36}$/i.test(input.feed_id) ? input.feed_id : null;
  if (!feedId) return json({ error: "Thiếu lịch cần đồng bộ." }, 400);

  const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: feed, error } = await db.from("calendar_feeds").select("id, url").eq("id", feedId).maybeSingle();
  if (error || !feed) return json({ error: "Không tìm thấy lịch này (hoặc phiên đăng nhập đã hết hạn)." }, 404);

  try {
    const events = parseIcs(await fetchIcs(feed.url));
    const { data: count, error: e2 } = await db.rpc("sync_calendar_feed", { p_feed: feed.id, p_events: events });
    if (e2) throw new FeedError(e2.message);
    return json({ count });
  } catch (e) {
    const msg = e instanceof FeedError ? e.message : "Không đọc được lịch. Kiểm tra lại link .ics rồi thử lại.";
    await db.rpc("sync_calendar_feed", { p_feed: feed.id, p_error: msg });
    return json({ error: msg }, 422);
  }
}
