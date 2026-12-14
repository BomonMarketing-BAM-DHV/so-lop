// POST /api/mail/inbound — nhận email mới từ script trong Gmail của chính giảng viên (0019).
// Header x-solop-token: mã nhận email riêng (Việc của tôi → Tự động). Không cần đăng nhập, không khoá service_role:
// hàm mail_ingest / mail_store tự kiểm mã. Thân: { source: "gmail" | "outlook" | "other", messages: [{ id, from, subject,
// date, text, ics?: string[] }] } (tối đa 10 email / lần). Email mới → Gemini đọc → việc + hạn + lịch (hoặc chờ duyệt).
// Chưa có khoá Gemini / Gemini quá tải: email nằm ở "chờ đọc" / "lỗi", lịch 'so-lop-mail' (0020) tự đọc lại sau.
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { AiError, aiConfigured } from "@/lib/ai";
import { readMail, type MailInput } from "@/lib/mail";
import { json } from "@/lib/r2";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export const maxDuration = 300;

type Msg = MailInput & { id?: unknown };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);

export async function POST(req: Request) {
  await connection();
  const token = (req.headers.get("x-solop-token") ?? new URL(req.url).searchParams.get("token") ?? "").trim();
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: "Sai mã" }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > 4_000_000) return json({ error: "Quá lớn (tối đa ~4 MB mỗi lần)" }, 413);
  const body = (await req.json().catch(() => null)) as { source?: unknown; messages?: unknown } | null;
  if (!body || !Array.isArray(body.messages)) return json({ error: "Thiếu messages" }, 400);
  const source = typeof body.source === "string" ? body.source : "gmail";
  const msgs = (body.messages as Msg[]).slice(0, 10).map((m) => ({
    id: str(m?.id, 300),
    from: str(m?.from, 300),
    subject: str(m?.subject, 500),
    date: str(m?.date, 40),
    text: str(m?.text, 20000),
    ics: Array.isArray(m?.ics) ? m.ics.filter((x): x is string => typeof x === "string").slice(0, 3).map((x) => x.slice(0, 300_000)) : [],
  })).filter((m) => m.id);

  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("mail_ingest", {
    p_token: token,
    p_source: source,
    p_messages: msgs.map(({ id, from, subject, date, text }) => ({ id, from, subject, date: date && !isNaN(Date.parse(date)) ? date : null, text })),
  });
  if (error) return json({ error: /Sai mã/.test(error.message) ? "Sai mã" : "Lỗi database" }, /Sai mã/.test(error.message) ? 401 : 503);
  const fresh = (data ?? []) as { mail_id: string; message_id: string }[];

  // 3 email song song (đọc tuần tự hay bị hết giờ khi Gemini chậm). Email chưa kịp đọc / đọc lỗi nằm lại
  // "chờ đọc" / "lỗi": lịch pg_cron 'so-lop-mail' (0020) tự đọc lại sau, không cần bấm "Đọc lại".
  const deadline = Date.now() + 200_000;
  let created = 0;
  let queued = 0;
  const queue = [...fresh];
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const m = msgs.find((x) => x.id === f.message_id)!;
        const hasIcs = (m.ics?.length ?? 0) > 0;
        if ((!aiConfigured() && !hasIcs) || Date.now() > deadline) {
          queued++;
          continue;
        }
        try {
          const r = await readMail(m, { timeoutMs: 90_000 });
          const { data: n } = await sb.rpc("mail_store", { p_mail: f.mail_id, p_summary: r.summary, p_items: r.items, p_token: token });
          created += Number(n ?? 0);
        } catch (e) {
          const msg = e instanceof AiError ? e.message : "Không đọc được email này.";
          await sb.rpc("mail_store", { p_mail: f.mail_id, p_summary: null, p_items: null, p_error: msg, p_token: token });
        }
      }
    }),
  );
  return json({ received: msgs.length, new: fresh.length, created, queued });
}
