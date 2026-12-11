// POST /api/ai/schedule { text?, file? } → { changes }: AI đọc thông báo nghỉ / bù / đổi phòng (chưa lưu).
// Gửi kèm cho AI: mã lớp, tên môn, lịch cố định, ngày các buổi của lớp mình (KHÔNG có sinh viên).
import { extractSchedule } from "@/lib/ai";
import { describeClass, loadClasses } from "@/lib/ai-context";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const classes = await loadClasses(r.sb).catch(() => null);
  if (!classes) return json({ error: "Không đọc được danh sách lớp." }, 500);
  if (!classes.length) return json({ error: "Thầy cô chưa có lớp nào đang dạy." }, 422);
  try {
    return json({ changes: await extractSchedule(r.parts, classes.map((c) => describeClass(c)).join("\n"), todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/schedule");
  }
}
