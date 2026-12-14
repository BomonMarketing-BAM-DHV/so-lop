// POST /api/mail/cron — gọi 10 phút / lần bởi lịch pg_cron 'so-lop-mail' (0020), header x-push-secret.
// Đọc lại các email còn "chờ đọc" hoặc "lỗi" (thường do Gemini quá tải / hết lượt trong phút) của mọi giảng viên.
// mail_cron_pending chỉ trả email đã tới giờ thử lại (giãn cách 5 → 10 → 20 … tối đa 6 giờ, dừng sau 8 lần, bỏ qua
// email cũ hơn 7 ngày) và giữ chỗ 15 phút để hai lần chạy không đọc trùng. Mã bí mật nằm trong database
// (push_config, 0018), không dùng khoá service_role.
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { AiError, aiConfigured } from "@/lib/ai";
import { readMail } from "@/lib/mail";
import { json } from "@/lib/r2";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export const maxDuration = 300;

type Pending = { id: string; sender: string | null; subject: string | null; received_at: string | null; body: string | null };

export async function POST(req: Request) {
  await connection();
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "Sai mã" }, 401);
  if (!aiConfigured()) return json({ mails: 0, skipped: "chưa có khoá Gemini" });
  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("mail_cron_pending", { p_secret: secret, p_limit: 12 });
  if (error) return json({ error: /Sai mã/.test(error.message) ? "Sai mã" : "Lỗi database" }, /Sai mã/.test(error.message) ? 401 : 503);

  const mails = (data ?? []) as Pending[];
  const deadline = Date.now() + 200_000;
  let ok = 0;
  let failed = 0;
  let created = 0;
  let quotaHit = false;
  // 3 email song song; gần hết giờ thì thôi nhận email mới (giữ chỗ hết hạn sau 15 phút, lần sau đọc tiếp)
  const queue = [...mails];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let m = queue.shift(); m && Date.now() < deadline && !quotaHit; m = queue.shift()) {
        try {
          const r = await readMail({ from: m.sender, subject: m.subject, date: m.received_at, text: m.body }, { timeoutMs: 90_000 });
          const { data: n, error: e2 } = await sb.rpc("mail_cron_store", { p_secret: secret, p_mail: m.id, p_summary: r.summary, p_items: r.items });
          if (e2) throw e2;
          created += Number(n ?? 0);
          ok++;
        } catch (e) {
          failed++;
          // Google báo hết lượt: dừng cả lượt chạy này (đọc tiếp chỉ tốn lượt và thêm lỗi); email còn lại đọc ở lần sau
          if (e instanceof AiError && e.quota) quotaHit = true;
          const msg = e instanceof AiError ? e.message : "Không đọc được email này.";
          await sb.rpc("mail_cron_store", { p_secret: secret, p_mail: m.id, p_summary: null, p_items: null, p_error: msg });
        }
      }
    }),
  );
  return json({ mails: mails.length, ok, failed, created, quotaHit });
}
