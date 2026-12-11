// POST /api/ai/assignment { term_id, text?, file? } → { rows }: AI đọc bảng phân công giảng dạy của khoa (chưa lưu).
// Chỉ trưởng / phó bộ môn hoặc quản trị. Gửi kèm cho AI: tên học kỳ, trường, ngày bắt đầu – kết thúc (không có sinh viên).
import { extractAssignment } from "@/lib/ai";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 300;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const termId = typeof r.body.term_id === "string" ? r.body.term_id : "";
  const { data: t } = await r.sb.from("dept_terms").select("department_id, name, school, start_date, end_date").eq("id", termId).maybeSingle();
  if (!t) return json({ error: "Không tìm thấy học kỳ của bộ môn." }, 404);
  const { data: ok } = await r.sb.rpc("can_manage_dept", { p_dept: t.department_id });
  if (ok !== true) return json({ error: "Chỉ trưởng / phó bộ môn hoặc quản trị nhập được phân công." }, 403);
  const ctx = `Học kỳ: ${t.name}${t.school ? ` · ${t.school}` : ""}${t.start_date ? ` · từ ${t.start_date}` : ""}${t.end_date ? ` đến ${t.end_date}` : ""}`;
  try {
    return json({ rows: await extractAssignment(r.parts, ctx, todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/assignment");
  }
}
