// POST /api/hoi/ask — sinh viên gửi câu hỏi ở trang /hoi/<mã> (0021). Không cần đăng nhập, không khoá service_role:
// qa_ask kiểm mã trang + giới hạn số câu hỏi; qa_kb / qa_store_ai chỉ nhận mã riêng của câu hỏi vừa gửi.
// Gemini chỉ nhận câu hỏi (đã che MSSV / email / số điện thoại) + câu hỏi thường gặp + tài liệu giảng viên đã đăng.
// Chưa có khoá Gemini / Gemini lỗi → câu hỏi vào hàng chờ giảng viên, trả kèm vài câu hỏi thường gặp gần giống.
// Thân: { code, question, contact? } → { id, token, status, answer?, suggestions }
import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { AiError, aiConfigured } from "@/lib/ai";
import { rankFaqs, type QaFaq, type QaSource } from "@/lib/qa";
import { answerStudent } from "@/lib/qa-ai";
import { json } from "@/lib/r2";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";

export const maxDuration = 60;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  await connection();
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return json({ error: "Câu hỏi quá dài." }, 413);
  const body = (await req.json().catch(() => null)) as { code?: unknown; question?: unknown; contact?: unknown } | null;
  const code = str(body?.code, 32).toLowerCase();
  const question = str(body?.question, 1000);
  if (!/^[a-z0-9]{6,16}$/.test(code)) return json({ error: "Đường link không đúng." }, 400);
  if (question.length < 5) return json({ error: "Câu hỏi quá ngắn." }, 400);

  const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc("qa_ask", { p_code: code, p_question: question, p_contact: str(body?.contact, 120) || null });
  if (error) {
    const known = /Không tìm thấy|quá ngắn|quá dài|nhiều câu hỏi/.test(error.message);
    return json({ error: known ? error.message : "Chưa gửi được câu hỏi. Thử lại sau ít phút." }, known ? 400 : 503);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string; status: string };
  const out = { id: row.id, token: row.token, status: row.status, answer: null as string | null, suggestions: [] as QaFaq[] };

  const { data: kbRaw } = await sb.rpc("qa_kb", { p_token: row.token });
  const kb = kbRaw as { channel: string; faqs: QaFaq[]; sources: QaSource[] } | null;
  if (row.status !== "ai_wait") {
    // Trang tắt trả lời tự động: chỉ gợi ý câu hỏi thường gặp (lấy từ trang công khai)
    const { data: pub } = await sb.rpc("qa_channel_public", { p_code: code });
    out.suggestions = rankFaqs(question, ((pub as { faqs?: QaFaq[] } | null)?.faqs ?? []));
    return json(out);
  }
  if (!kb) return json(out); // đã quá hạn: lần xem sau tự chuyển hàng chờ

  const fallback = async (note: string) => {
    const { data: st } = await sb.rpc("qa_store_ai", { p_token: row.token, p_answerable: false, p_note: note });
    out.status = String(st ?? "pending");
    out.suggestions = rankFaqs(question, kb.faqs);
    return json(out);
  };
  if (!aiConfigured()) return fallback("chưa bật trả lời tự động");
  if (!kb.faqs.length && !kb.sources.length) return fallback("trang chưa có câu hỏi thường gặp / tài liệu");

  try {
    const r = await answerStudent(question, kb);
    if (!r.answerable) return fallback(r.reason ?? "tài liệu chưa có câu trả lời");
    const ids = r.faq_ids.filter((id) => kb.faqs.some((f) => f.id === id));
    const { data: st, error: e2 } = await sb.rpc("qa_store_ai", { p_token: row.token, p_answerable: true, p_answer: r.answer, p_faq_ids: ids });
    if (e2) return json(out);
    out.status = String(st);
    out.answer = out.status === "auto" ? r.answer : null;
    out.suggestions = kb.faqs.filter((f) => ids.includes(f.id));
    return json(out);
  } catch (e) {
    if (!(e instanceof AiError)) console.error("hoi/ask", e);
    return fallback("không trả lời tự động được (AI lỗi)");
  }
}
