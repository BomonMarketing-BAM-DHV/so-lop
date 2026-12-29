// /api/zalo/setup — chỉ quản trị (phiên đăng nhập, zalo_admin_status tự kiểm). 0056.
// GET: tình trạng (đã có ZALO_BOT_TOKEN chưa, tên bot, webhook đang trỏ đâu, số giảng viên đã liên kết).
// POST: đăng ký webhook https://so-lop-two.vercel.app/api/zalo/webhook với Zalo kèm mã bí mật trong database.
import { connection } from "next/server";
import { PRODUCTION_URL } from "@/lib/brand";
import { json, userClient } from "@/lib/r2";
import { getMe, getWebhookInfo, setWebhook, zaloConfigured, ZaloError } from "@/lib/zalo-bot";

export const maxDuration = 30;
const WEBHOOK = `${PRODUCTION_URL}/api/zalo/webhook`;

type Status = { secret: string; bot_name: string | null; webhook_url: string | null; connected_at: string | null; last_event_at: string | null; events: number; linked: number };

async function admin(req: Request) {
  const sb = userClient(req);
  if (!sb) return { res: json({ error: "Chưa đăng nhập." }, 401) };
  const { data, error } = await sb.rpc("zalo_admin_status");
  if (error) return { res: json({ error: /quản trị/.test(error.message) ? "Chỉ quản trị dùng được." : "Chưa chạy file SQL Zalo Bot (0056)." }, /quản trị/.test(error.message) ? 403 : 503) };
  return { sb, status: (data as Status[])[0] };
}

export async function GET(req: Request) {
  await connection();
  const a = await admin(req);
  if ("res" in a) return a.res;
  const s = a.status;
  const status = { bot_name: s.bot_name, webhook_url: s.webhook_url, connected_at: s.connected_at, last_event_at: s.last_event_at, events: s.events, linked: s.linked };
  if (!zaloConfigured()) return json({ configured: false, status, webhook: WEBHOOK });
  try {
    const [me, info] = await Promise.all([getMe(), getWebhookInfo().catch(() => null)]);
    return json({ configured: true, status, webhook: WEBHOOK, bot: me.account_name ?? null, current: info?.url ?? null });
  } catch (e) {
    return json({ configured: true, status, webhook: WEBHOOK, error: e instanceof ZaloError ? e.message : "Không gọi được Zalo." });
  }
}

export async function POST(req: Request) {
  await connection();
  const a = await admin(req);
  if ("res" in a) return a.res;
  if (!zaloConfigured()) return json({ error: "Chưa có biến ZALO_BOT_TOKEN trên Vercel." }, 503);
  try {
    const me = await getMe();
    await setWebhook(WEBHOOK, a.status.secret);
    await a.sb.rpc("zalo_admin_connected", { p_bot_name: me.account_name ?? null, p_url: WEBHOOK });
    return json({ ok: true, bot: me.account_name ?? null, webhook: WEBHOOK });
  } catch (e) {
    return json({ error: e instanceof ZaloError ? `Zalo báo: ${e.message}` : "Không kết nối được Zalo." }, 502);
  }
}
