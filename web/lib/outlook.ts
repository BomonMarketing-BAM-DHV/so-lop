// Lịch ngoài (.ics) của giảng viên: danh sách link, đồng bộ qua /api/calendar/sync-ics, đọc sự kiện.
import { sb } from "./supabase/client";
import { fromVNInput } from "./datetime";
import type { CatColor } from "./dept";

export type CalendarFeed = {
  id: string;
  name: string;
  url: string;
  color: CatColor;
  last_synced_at: string | null;
  last_error: string | null;
  event_count: number;
  created_at: string;
};

export type OutlookEvent = {
  id: string;
  feed_id: string;
  uid: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  location: string | null;
  description: string | null;
};

export async function fetchFeeds(): Promise<CalendarFeed[]> {
  const { data, error } = await sb().from("calendar_feeds").select("*").order("created_at");
  if (error) throw error;
  return (data ?? []) as CalendarFeed[];
}

/** Đồng bộ 1 lịch ngay. Trả số sự kiện; lỗi thì ném Error với câu tiếng Việt. */
export async function syncFeed(id: string): Promise<number> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Phiên đăng nhập đã hết hạn. Đăng nhập lại.");
  let res: Response;
  try {
    res = await fetch("/api/calendar/sync-ics", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ feed_id: id }),
    });
  } catch {
    throw new Error("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  }
  const body = (await res.json().catch(() => ({}))) as { count?: number; error?: string };
  if (!res.ok) throw new Error(body.error || `Lỗi ${res.status}`);
  return body.count ?? 0;
}

/** Đồng bộ các lịch chưa cập nhật trong `maxAgeMin` phút (mở Thời khoá biểu là tự chạy). Không ném lỗi. */
export async function syncStaleFeeds(maxAgeMin = 30): Promise<boolean> {
  let feeds: CalendarFeed[];
  try {
    feeds = await fetchFeeds();
  } catch {
    return false;
  }
  const limit = Date.now() - maxAgeMin * 60e3;
  const stale = feeds.filter((f) => !f.last_synced_at || new Date(f.last_synced_at).getTime() < limit);
  if (stale.length === 0) return false;
  await Promise.allSettled(stale.map((f) => syncFeed(f.id)));
  return true;
}

/** Sự kiện Outlook giao với khoảng ngày [from, to] (yyyy-mm-dd, giờ Việt Nam). Chưa có bảng thì trả []. */
export async function fetchOutlookEvents(from: string, to: string): Promise<OutlookEvent[]> {
  const lo = fromVNInput(`${from}T00:00`);
  const hi = fromVNInput(`${to}T23:59`);
  if (!lo || !hi) return [];
  const { data, error } = await sb()
    .from("calendar_events")
    .select("id, feed_id, uid, title, starts_at, ends_at, all_day, location, description")
    .lte("starts_at", hi)
    .gte("ends_at", lo)
    .order("starts_at")
    .limit(2000);
  if (error) return [];
  return (data ?? []) as OutlookEvent[];
}

/** Ngày (giờ VN) mà sự kiện chiếm: sự kiện nhiều ngày trải ra từng ngày (tối đa 14). Cả ngày: ngày kết thúc là mốc mở. */
export function outlookDays(e: Pick<OutlookEvent, "starts_at" | "ends_at" | "all_day">): string[] {
  const vnDay = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  const first = vnDay(e.starts_at);
  const endTs = e.all_day ? new Date(new Date(e.ends_at).getTime() - 1).toISOString() : e.ends_at;
  const last = e.ends_at > e.starts_at ? vnDay(endTs) : first;
  const out = [first];
  let d = first;
  while (d < last && out.length < 14) {
    const x = new Date(d + "T00:00:00Z");
    x.setUTCDate(x.getUTCDate() + 1);
    d = x.toISOString().slice(0, 10);
    out.push(d);
  }
  return out;
}
