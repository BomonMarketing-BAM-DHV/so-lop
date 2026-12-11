// Phía MÁY CHỦ: mô tả lớp của giảng viên để gửi kèm cho AI (mã lớp, môn, lịch, các buổi). KHÔNG có sinh viên.
import "server-only";
import type { userClient } from "@/lib/r2";

type Sb = NonNullable<ReturnType<typeof userClient>>;
// class_schedules.weekday: 0 = Chủ nhật, 1 = Thứ 2 … 6 = Thứ 7
export const WD = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

export type CtxClass = {
  id: string; section_code: string; school: string | null; session_total: number; courses: { code: string; name: string } | null;
  class_schedules: { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }[];
  sessions: { no: number; date: string | null; room: string | null; start_time: string | null; end_time: string | null; topic: string | null; note: string | null }[];
};

/** Lớp của người gọi (RLS + lọc theo chủ học kỳ). classId: chỉ 1 lớp; không thì các lớp chưa kết thúc quá 60 ngày. */
export async function loadClasses(sb: Sb, classId?: string): Promise<CtxClass[]> {
  const uid = (await sb.auth.getUser()).data.user?.id ?? "";
  let q = sb.from("classes")
    .select("id, section_code, school, session_total, courses(code, name), class_schedules(weekday, period_from, period_to, start_time, end_time, room), sessions(no, date, room, start_time, end_time, topic, note), semesters!inner(teacher_id)")
    .eq("semesters.teacher_id", uid);
  if (classId) q = q.eq("id", classId);
  else q = q.or(`end_date.is.null,end_date.gte.${new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10)}`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as CtxClass[];
}

const hm = (t: string | null) => t?.slice(0, 5) ?? "";

export function slotsText(c: CtxClass) {
  return c.class_schedules.map((s) => [WD[s.weekday], s.period_from ? `tiết ${s.period_from}–${s.period_to ?? s.period_from}` : null,
    s.start_time ? `${hm(s.start_time)}–${hm(s.end_time)}` : null, s.room].filter(Boolean).join(" ")).join("; ") || "chưa có";
}

/** "- MK01 · MAR101 Marketing căn bản · Trường · lịch: … · buổi: B1 2027-02-15 P.301, …" */
export function describeClass(c: CtxClass, opts: { topics?: boolean } = {}) {
  const ss = [...c.sessions].sort((a, b) => a.no - b.no).map((s) => {
    const extra = [s.start_time ? `${hm(s.start_time)}–${hm(s.end_time)}` : null, s.room, s.note ? `(${s.note})` : null,
      opts.topics && s.topic ? `“${s.topic}”` : null].filter(Boolean).join(" ");
    return `B${s.no} ${s.date ?? "chưa có ngày"}${extra ? ` ${extra}` : ""}`;
  }).join(", ");
  return `- ${c.section_code} · ${c.courses?.code ?? ""} ${c.courses?.name ?? ""}${c.school ? ` · ${c.school}` : ""} · ${c.session_total} buổi · lịch: ${slotsText(c)} · buổi: ${ss}`;
}
