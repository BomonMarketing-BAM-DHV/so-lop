// POST /api/mail/process { mail_id } + phiên của giảng viên — đọc lại 1 email đang "chờ đọc" / lỗi (0019).
import { AiError, aiConfigured } from "@/lib/ai";
import { readMail } from "@/lib/mail";
import { json, userClient } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  if (!aiConfigured()) return json({ error: "Chưa cấu hình khoá Gemini (GEMINI_API_KEY) trên máy chủ." }, 503);
  const sb = userClient(req);
  if (!sb) return json({ error: "Chưa đăng nhập." }, 401);
  const input = (await req.json().catch(() => ({}))) as { mail_id?: unknown };
  const id = typeof input.mail_id === "string" && /^[0-9a-f-]{36}$/i.test(input.mail_id) ? input.mail_id : null;
  if (!id) return json({ error: "Thiếu email cần đọc." }, 400);
  const { data: m } = await sb.from("mail_items").select("id, sender, subject, received_at, body").eq("id", id).maybeSingle();
  if (!m) return json({ error: "Không tìm thấy email." }, 404);
  if (!m.body) return json({ error: "Email này đã đọc xong, không còn nội dung để đọc lại." }, 409);
  try {
    const r = await readMail({ from: m.sender, subject: m.subject, date: m.received_at, text: m.body });
    const { data: n, error } = await sb.rpc("mail_store", { p_mail: id, p_summary: r.summary, p_items: r.items });
    if (error) return json({ error: error.message }, 400);
    return json({ created: n ?? 0 });
  } catch (e) {
    const msg = e instanceof AiError ? e.message : "Không đọc được email này.";
    await sb.rpc("mail_store", { p_mail: id, p_summary: null, p_items: null, p_error: msg });
    return json({ error: msg }, 422);
  }
}
