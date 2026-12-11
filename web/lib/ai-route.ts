// Dùng chung cho các route AI: kiểm đăng nhập (bằng phiên của người gọi), đọc thân yêu cầu, giới hạn dung lượng.
import "server-only";
import { AI_MAX_BYTES, AiError, aiConfigured, type AiPart } from "@/lib/ai";
import { json, userClient } from "@/lib/r2";

type Input = { text?: unknown; file?: { mime?: unknown; base64?: unknown } | null } & Record<string, unknown>;
const MIMES = /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf)$/;

/** Trả về lỗi (Response) hoặc { sb, body, parts }. Chỉ giảng viên / quản trị gọi được. */
export async function aiRequest(req: Request): Promise<Response | { sb: NonNullable<ReturnType<typeof userClient>>; body: Input; parts: AiPart[] }> {
  if (!aiConfigured()) return json({ error: "Chưa cấu hình khoá Gemini (GEMINI_API_KEY) trên máy chủ." }, 503);
  if (Number(req.headers.get("content-length") ?? 0) > AI_MAX_BYTES * 1.4) return json({ error: "File quá lớn (tối đa khoảng 3 MB)." }, 413);
  const sb = userClient(req);
  if (!sb) return json({ error: "Chưa đăng nhập." }, 401);
  const { data: teacher } = await sb.rpc("is_teacher");
  if (teacher !== true) return json({ error: "Chỉ giảng viên dùng được." }, 403);
  const body = (await req.json().catch(() => null)) as Input | null;
  if (!body) return json({ error: "Thiếu dữ liệu." }, 400);
  const parts: AiPart[] = [];
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 60_000) : "";
  if (text) parts.push({ kind: "text", text });
  const f = body.file;
  if (f && typeof f.mime === "string" && typeof f.base64 === "string") {
    if (!MIMES.test(f.mime)) return json({ error: "Chỉ nhận ảnh (PNG, JPG, WEBP, HEIC) hoặc PDF." }, 400);
    if ((f.base64.length * 3) / 4 > AI_MAX_BYTES) return json({ error: "File quá lớn (tối đa khoảng 3 MB)." }, 413);
    parts.push({ kind: "file", mime: f.mime, base64: f.base64 });
  }
  if (!parts.length) return json({ error: "Dán nội dung hoặc chọn ảnh / file trước." }, 400);
  return { sb, body, parts };
}

export function aiFail(e: unknown, where: string) {
  if (e instanceof AiError) return json({ error: e.message }, 422);
  console.error(where, e);
  return json({ error: "Gọi AI không thành công. Thử lại sau ít phút." }, 502);
}

/** "2026-12-11 (Thứ 6)" theo giờ Việt Nam. */
export function todayVNText() {
  const d = new Date(Date.now() + 7 * 3600e3);
  const wd = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"][d.getUTCDay()];
  return `${d.toISOString().slice(0, 10)} (${wd})`;
}
