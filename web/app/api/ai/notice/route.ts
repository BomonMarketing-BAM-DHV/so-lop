// POST /api/ai/notice { class_id, text, file? } → { message }: AI soạn thông báo cho lớp để giảng viên tự chép gửi nhóm lớp.
// App không tự gửi. Gửi kèm cho AI: mã lớp, môn, lịch, các buổi + nội dung buổi (KHÔNG có sinh viên).
import { writeNotice } from "@/lib/ai";
import { describeClass, loadClasses } from "@/lib/ai-context";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const id = typeof r.body.class_id === "string" ? r.body.class_id : "";
  const [c] = id ? await loadClasses(r.sb, id).catch(() => []) : [];
  if (!c) return json({ error: "Chọn lớp trước." }, 404);
  try {
    return json({ message: await writeNotice(r.parts, describeClass(c, { topics: true }), todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/notice");
  }
}
