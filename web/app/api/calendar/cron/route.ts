// POST /api/calendar/cron — gọi 30 phút / lần bởi lịch pg_cron 'so-lop-calendar' (0019), header x-push-secret.
// Đồng bộ các lịch .ics (Outlook trường, Google cá nhân, lịch sự kiện của trường…) đã cũ hơn 25 phút của mọi
// giảng viên, kể cả khi không ai mở app → chuông + Web Push nhắc được lịch Outlook. Mã bí mật nằm trong
// database (push_config, 0018), không dùng khoá service_role.
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { FeedError } from "@/lib/feed-url";
import { parseIcs } from "@/lib/ics";
import { fetchIcs } from "@/lib/ics-fetch";
import { json } from "@/lib/r2";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export const maxDuration = 60;

export async function POST(req: Request) {
  await connection();
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "Sai mã" }, 401);
  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("cal_cron_feeds", { p_secret: secret, p_limit: 30 });
  if (error) return json({ error: /Sai mã/.test(error.message) ? "Sai mã" : "Lỗi database" }, /Sai mã/.test(error.message) ? 401 : 503);

  const feeds = (data ?? []) as { id: string; url: string }[];
  const deadline = Date.now() + 45_000;
  let ok = 0;
  let failed = 0;
  // 4 lịch song song, dừng nhận lịch mới khi gần hết giờ (lần sau làm tiếp)
  const queue = [...feeds];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let f = queue.shift(); f && Date.now() < deadline; f = queue.shift()) {
        try {
          const events = parseIcs(await fetchIcs(f.url));
          const { error: e2 } = await sb.rpc("cal_cron_store", { p_secret: secret, p_feed: f.id, p_events: events });
          if (e2) throw new FeedError(e2.message);
          ok++;
        } catch (e) {
          failed++;
          const msg = e instanceof FeedError ? e.message : "Không đọc được lịch. Kiểm tra lại link .ics rồi thử lại.";
          await sb.rpc("cal_cron_store", { p_secret: secret, p_feed: f.id, p_error: msg });
        }
      }
    }),
  );
  return json({ feeds: feeds.length, ok, failed });
}
