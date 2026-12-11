// POST /api/ai/schedule { text?, file? } → { changes }: AI đọc thông báo nghỉ / bù / đổi phòng (chưa lưu).
// Gửi kèm cho AI: mã lớp, tên môn, lịch cố định, ngày các buổi của lớp mình (KHÔNG có sinh viên).
import { extractSchedule } from "@/lib/ai";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 120;
const WD = ["", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

type Cls = {
  id: string; section_code: string; school: string | null; courses: { code: string; name: string } | null;
  class_schedules: { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }[];
  sessions: { no: number; date: string | null; room: string | null }[];
};

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  const from = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  const { data, error } = await r.sb.from("classes")
    .select("id, section_code, school, courses(code, name), class_schedules(weekday, period_from, period_to, start_time, end_time, room), sessions(no, date, room), semesters!inner(teacher_id)")
    .eq("semesters.teacher_id", (await r.sb.auth.getUser()).data.user?.id ?? "")
    .or(`end_date.is.null,end_date.gte.${from}`);
  if (error) return json({ error: "Không đọc được danh sách lớp." }, 500);
  const classes = (data ?? []) as unknown as Cls[];
  if (!classes.length) return json({ error: "Thầy cô chưa có lớp nào đang dạy." }, 422);
  const context = classes.map((c) => {
    const slots = c.class_schedules.map((s) => [WD[s.weekday], s.period_from ? `tiết ${s.period_from}–${s.period_to ?? s.period_from}` : null,
      s.start_time ? `${s.start_time.slice(0, 5)}–${s.end_time?.slice(0, 5) ?? ""}` : null, s.room].filter(Boolean).join(" ")).join("; ");
    const ss = [...c.sessions].sort((a, b) => a.no - b.no).map((s) => `B${s.no} ${s.date ?? "chưa có ngày"}${s.room ? ` ${s.room}` : ""}`).join(", ");
    return `- ${c.section_code} · ${c.courses?.code ?? ""} ${c.courses?.name ?? ""}${c.school ? ` · ${c.school}` : ""} · lịch: ${slots || "chưa có"} · buổi: ${ss}`;
  }).join("\n");
  try {
    return json({ changes: await extractSchedule(r.parts, context, todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/schedule");
  }
}
