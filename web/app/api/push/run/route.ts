// POST /api/push/run — gọi mỗi 10 phút bởi lịch pg_cron trong Supabase (0018), header x-push-secret.
// Mã bí mật nằm trong database (bảng push_config), máy chủ này không giữ: hàm push_run tự kiểm mã,
// tạo nhắc 24 giờ tới cho giảng viên có thiết bị, trả các thông báo chưa đẩy. Không dùng khoá service_role.
// Gửi bằng Web Push, ký bằng VAPID_PRIVATE_KEY (biến môi trường Vercel). Thiết bị đã gỡ (404 / 410) thì bỏ.
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import webpush from "web-push";
import { json } from "@/lib/r2";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export const maxDuration = 60;

// Chỉ gửi tới máy chủ push của trình duyệt (Chrome/Edge, Firefox, Safari, Windows): endpoint lưu trong database
// do người dùng gửi lên, không cho máy chủ này gọi tới địa chỉ khác.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/i;
function pushHostOk(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

type Row = { notification_id: string; endpoint: string; p256dh: string; auth: string; title: string; body: string | null; link: string | null };

export async function POST(req: Request) {
  await connection();
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "Sai mã" }, 401);
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return json({ skipped: "Chưa cấu hình VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY" });

  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("push_run", { p_secret: secret });
  if (error) return json({ error: /Sai mã/.test(error.message) ? "Sai mã" : "Lỗi database" }, /Sai mã/.test(error.message) ? 401 : 503);

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://so-lop-two.vercel.app", pub, priv);
  const gone: string[] = [];
  const ok = new Set<string>();
  let sent = 0;
  await Promise.all(
    ((data ?? []) as Row[]).map(async (r) => {
      if (!pushHostOk(r.endpoint)) {
        gone.push(r.endpoint);
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          JSON.stringify({ title: r.title, body: r.body ?? "", link: r.link ?? "/", tag: r.notification_id }),
          { TTL: 6 * 3600, urgency: "normal" },
        );
        sent++;
        ok.add(r.notification_id);
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(r.endpoint);
      }
    }),
  );
  if (gone.length) await sb.rpc("push_drop", { p_secret: secret, p_endpoints: [...new Set(gone)] });
  // 0033: chỉ đánh dấu đã đẩy khi gửi được tới ít nhất một thiết bị; còn lại lần chạy sau (10 phút) gửi lại.
  // Thông báo mà mọi thiết bị đều đã gỡ (404/410) cũng đánh dấu, để không lặp.
  const all = new Set(((data ?? []) as Row[]).map((r) => r.notification_id));
  const live = new Set(((data ?? []) as Row[]).filter((r) => !gone.includes(r.endpoint)).map((r) => r.notification_id));
  const done = [...all].filter((id) => ok.has(id) || !live.has(id));
  if (done.length) await sb.rpc("push_mark_sent", { p_secret: secret, p_ids: done });
  return json({ sent, dropped: gone.length });
}
