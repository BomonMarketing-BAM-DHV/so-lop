// POST /api/ctdt/extract { program, file: {mime, base64} | text }  + Authorization: Bearer <phiên đăng nhập>
// → { rows } để xem trước; app chỉ ghi vào database khi người dùng bấm "Nhập" (import_program_courses).
// Chỉ người quản lý bộ môn sở hữu CTĐT mới gọi được (kiểm bằng phiên của chính người đó).
import { extractProgram } from "@/lib/ai";
import { aiFail, aiRequest } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 300;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const program = typeof r.body.program === "string" ? r.body.program : "";
  const { data: prog } = await r.sb.from("programs").select("department_id").eq("id", program).maybeSingle();
  if (!prog) return json({ error: "Không tìm thấy chương trình đào tạo." }, 404);
  const { data: ok } = await r.sb.rpc("can_manage_dept", { p_dept: prog.department_id });
  if (ok !== true) return json({ error: "Chỉ người quản lý bộ môn mới dùng được." }, 403);
  try {
    const rows = await extractProgram(r.parts[r.parts.length - 1]);
    if (!rows.length) return json({ error: "AI không tìm thấy học phần nào trong file." }, 422);
    return json({ rows });
  } catch (e) {
    return aiFail(e, "ctdt/extract");
  }
}
