// POST /api/ctdt/extract { program, kind: "pdf" | "text", data }  + Authorization: Bearer <phiên đăng nhập>
// → { rows: ProgramRow[] } để xem trước; app chỉ ghi vào database khi người dùng bấm "Nhập" (import_program_courses).
// Chỉ người quản lý bộ môn sở hữu CTĐT mới gọi được (kiểm bằng phiên của chính người đó, qua RLS + can_manage_dept).
import { AI_MAX_BYTES, AiError, aiConfigured, extractProgram } from "@/lib/ai";
import { json, userClient } from "@/lib/r2";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!aiConfigured()) return json({ error: "Chưa cấu hình khoá Claude API trên máy chủ." }, 503);
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > AI_MAX_BYTES * 1.4) return json({ error: "File quá lớn (tối đa khoảng 3 MB). Hãy tách bớt trang." }, 413);
  const sb = userClient(req);
  if (!sb) return json({ error: "Chưa đăng nhập." }, 401);
  const b = (await req.json().catch(() => null)) as { program?: unknown; kind?: unknown; data?: unknown } | null;
  const program = typeof b?.program === "string" ? b.program : "";
  const kind = b?.kind === "pdf" || b?.kind === "text" ? b.kind : null;
  const data = typeof b?.data === "string" ? b.data : "";
  if (!program || !kind || !data) return json({ error: "Thiếu dữ liệu." }, 400);
  if ((kind === "pdf" ? (data.length * 3) / 4 : data.length) > AI_MAX_BYTES) return json({ error: "File quá lớn (tối đa khoảng 3 MB)." }, 413);

  const { data: prog } = await sb.from("programs").select("department_id").eq("id", program).maybeSingle();
  if (!prog) return json({ error: "Không tìm thấy chương trình đào tạo." }, 404);
  const { data: ok } = await sb.rpc("can_manage_dept", { p_dept: prog.department_id });
  if (ok !== true) return json({ error: "Chỉ người quản lý bộ môn mới dùng được." }, 403);

  try {
    const rows = await extractProgram(kind === "pdf" ? { kind, base64: data } : { kind, text: data });
    if (!rows.length) return json({ error: "AI không tìm thấy học phần nào trong file." }, 422);
    return json({ rows });
  } catch (e) {
    if (e instanceof AiError) return json({ error: e.message }, 422);
    console.error("ctdt/extract", e);
    return json({ error: "Gọi Claude API không thành công. Thử lại sau ít phút." }, 502);
  }
}
