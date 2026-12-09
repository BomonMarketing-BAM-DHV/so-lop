// POST /api/calendar/sync-ics  { feed_id }  + header Authorization: Bearer <phiên đăng nhập của giảng viên>
// Tải link lịch .ics của chính giảng viên đó, đọc bằng node-ical rồi lưu qua hàm sync_calendar_feed.
// Dùng khoá publishable + phiên của người gọi → RLS vẫn áp dụng; KHÔNG dùng khoá bí mật.
import { createClient } from "@supabase/supabase-js";
import { lookup } from "node:dns/promises";
import { FeedError, isPrivateIp, normalizeFeedUrl } from "@/lib/feed-url";
import { parseIcs } from "@/lib/ics";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function assertPublicHost(url: string) {
  const host = new URL(url).hostname;
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new FeedError("Không tìm thấy máy chủ của link lịch. Kiểm tra lại đường link.");
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new FeedError("Link phải là địa chỉ công khai trên Internet.");
  }
}

/** Tải nội dung .ics: tự theo tối đa 4 lần chuyển hướng (kiểm tra lại từng địa chỉ), giới hạn 8 MB, 15 giây. */
async function fetchIcs(raw: string): Promise<string> {
  let url = normalizeFeedUrl(raw);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicHost(url);
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", signal, headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5", "User-Agent": "SoLop-Calendar/1.0" } });
    } catch {
      throw new FeedError("Không tải được lịch (máy chủ lịch không phản hồi). Thử lại sau ít phút.");
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = normalizeFeedUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (res.status === 404 || res.status === 410) throw new FeedError("Link lịch không còn tồn tại (có thể thầy/cô đã huỷ xuất bản). Hãy xuất bản lại và dán link mới.");
    if (res.status === 401 || res.status === 403) throw new FeedError("Máy chủ lịch từ chối truy cập. Hãy dùng link ICS đã \"Xuất bản\" (Publish), không phải link xem lịch.");
    if (!res.ok || !res.body) throw new FeedError(`Máy chủ lịch báo lỗi ${res.status}. Thử lại sau.`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) throw new FeedError("Lịch quá lớn (trên 8 MB).");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new FeedError("Lịch quá lớn (trên 8 MB).");
      }
      chunks.push(value);
    }
    return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
  }
  throw new FeedError("Link lịch chuyển hướng quá nhiều lần.");
}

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
