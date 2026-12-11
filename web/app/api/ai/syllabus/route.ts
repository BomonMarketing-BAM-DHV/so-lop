// POST /api/ai/syllabus { class_id, text?, file? } → { course_name, sessions, assignments }: AI đọc đề cương (chưa lưu).
// Gửi kèm cho AI: mã lớp, môn, số buổi, ngày các buổi (KHÔNG có sinh viên).
import { extractSyllabus } from "@/lib/ai";
import { describeClass, loadClasses } from "@/lib/ai-context";
import { aiFail, aiRequest } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 300;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const id = typeof r.body.class_id === "string" ? r.body.class_id : "";
  const [c] = id ? await loadClasses(r.sb, id).catch(() => []) : [];
  if (!c) return json({ error: "Không tìm thấy lớp." }, 404);
  try {
    return json(await extractSyllabus(r.parts, describeClass(c)));
  } catch (e) {
    return aiFail(e, "ai/syllabus");
  }
}
