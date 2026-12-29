// POST /api/zalo/digest — lịch pg_cron 'so-lop-zalo-digest' gọi lúc 8:00 giờ VN mỗi ngày (0056), header x-push-secret.
// zalo_digest trả mỗi giảng viên đã liên kết Zalo + bật tóm tắt (chưa gửi hôm nay) danh sách việc; bot nhắn cho từng người.
import { connection } from "next/server";
import { PRODUCTION_URL } from "@/lib/brand";
import { json } from "@/lib/r2";
import { anonClient, sendText, zaloConfigured } from "@/lib/zalo-bot";
import { digestText, type Digest } from "@/lib/zalo-bot-text";

export const maxDuration = 120;

export async function POST(req: Request) {
  await connection();
  const secret = (req.headers.get("x-push-secret") ?? "").trim();
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "Sai mã" }, 401);
  if (!zaloConfigured()) return json({ sent: 0, skipped: "chưa có ZALO_BOT_TOKEN" });
  const { data, error } = await anonClient().rpc("zalo_digest", { p_secret: secret });
  if (error) return json({ error: /Sai mã/.test(error.message) ? "Sai mã" : "Lỗi database" }, /Sai mã/.test(error.message) ? 401 : 503);
  const rows = (data ?? []) as (Digest & { chat_id: string })[];
  const now = new Date();
  let sent = 0;
  for (const r of rows) if (await sendText(r.chat_id, digestText(r, now, `${PRODUCTION_URL}/viec`))) sent++;
  return json({ people: rows.length, sent });
}
