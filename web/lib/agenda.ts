// Lịch dạy + hạn chót của giảng viên đang đăng nhập (hàm SQL lecturer_agenda).
import { fetchGradeDeadlines } from "./grade-due";
import { fetchMyItemsRange } from "./my-items";
import { sb } from "./supabase/client";
import { fetchSubstitutions, type Substitution } from "./substitutes";
import { fetchMoves, mergeMoves } from "./session-moves";
import { isMissingObject } from "./system-status";

export type AgendaItem = {
  kind: "session" | "deadline" | "task" | "grade" | "mine" | "cancel";
  at_date: string;
  start_time: string | null;
  end_time: string | null;
  period_from: number | null;
  period_to: number | null;
  room: string | null;
  class_id: string;
  section_code: string;
  course_name: string;
  session_no: number | null;
  assignment_id: string | null;
  title: string | null;
  due_at: string | null;
  submitted: number | null;
  total: number | null;
  /** kind = "task": công việc bộ môn tôi phụ trách */
  department?: string;
  status?: string;
  /** kind = "grade": hạn nộp điểm cuối kỳ của lớp (0016) */
  exam_date?: string | null;
  /** kind = "mine": Việc của tôi (0019): việc cá nhân hoặc lịch họp / sự kiện (từ email hoặc tự thêm) */
  mine_kind?: "task" | "event";
  all_day?: boolean;
  location?: string | null;
  /** Dạy thay (0037): "in" = tôi dạy thay cho other_name; "out" = tôi nhờ other_name dạy buổi này */
  sub?: { role: "in" | "out"; name: string; session_id: string };
  /** Lịch nghỉ / bù (0043). kind = "cancel": buổi nghỉ vẽ ở ngày gốc (assignment_id = id dòng nghỉ / bù, title = lý do),
   *  makeup_date = ngày dạy bù (null = chờ bù). Buổi dạy bù: makeup_of = ngày nghỉ gốc. */
  makeup_date?: string | null;
  makeup_of?: string | null;
};

/** Gộp buổi dạy thay vào lịch: buổi mình nhờ thì ghi tên người dạy thay, buổi mình dạy thay thì thêm vào lịch. */
export function mergeSubstitutions(items: AgendaItem[], subs: Substitution[]): AgendaItem[] {
  if (!subs.length) return items;
  const out = new Map(subs.filter((s) => s.role === "out").map((s) => [`${s.class_id}:${s.session_no}`, s]));
  const marked = items.map((it) => {
    const s = it.kind === "session" ? out.get(`${it.class_id}:${it.session_no}`) : undefined;
    return s ? { ...it, sub: { role: "out" as const, name: s.other_name, session_id: s.session_id } } : it;
  });
  const extra = subs.filter((s) => s.role === "in" && s.at_date).map((s): AgendaItem => ({
    kind: "session", at_date: s.at_date!, start_time: s.start_time, end_time: s.end_time, period_from: s.period_from, period_to: s.period_to,
    room: s.room, class_id: s.class_id, section_code: s.section_code, course_name: s.course_name ?? "", session_no: s.session_no,
    assignment_id: null, title: null, due_at: null, submitted: s.marked, total: s.total,
    sub: { role: "in", name: s.other_name, session_id: s.session_id },
  }));
  return [...marked, ...extra];
}

/** Đường dẫn khi bấm vào buổi dạy: buổi dạy thay mở trang Dạy thay (điểm danh), buổi của mình mở lớp. */
export const sessionHref = (it: AgendaItem, tab?: string) =>
  it.sub?.role === "in" ? `/day-thay?buoi=${it.sub.session_id}` : `/lop/${it.class_id}${tab ? `?tab=${tab}` : ""}`;

export async function fetchAgenda(from: string, to: string): Promise<AgendaItem[]> {
  const [{ data, error }, subs] = await Promise.all([
    sb().rpc("lecturer_agenda", { p_from: from, p_to: to }),
    fetchSubstitutions(from, to).catch(() => [] as Substitution[]),
  ]);
  if (error) throw error;
  return mergeSubstitutions((data ?? []) as AgendaItem[], subs);
}

/** "23:59" theo giờ Việt Nam. */
export function vnTime(ts: string | null) {
  if (!ts) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));
}

/** Lịch dạy + hạn bài tập + hạn nộp điểm + hạn công việc bộ môn tôi phụ trách (chưa có bảng bộ môn thì bỏ qua). */
export async function fetchAgendaAll(from: string, to: string): Promise<AgendaItem[]> {
  const [agenda, tasks, grades, mine, moves] = await Promise.all([
    fetchAgenda(from, to),
    sb().rpc("my_task_deadlines", { p_from: from, p_to: to }).then(({ data, error }) => {
      // Chưa có bảng bộ môn (database cũ) thì bỏ qua; lỗi khác báo ra để trang hiện "chưa tải được".
      if (error && !isMissingObject(error)) throw error;
      return error ? [] : (data ?? []);
    }),
    fetchGradeDeadlines(from, to),
    fetchMyItemsRange(from, to).catch((e) => {
      if (isMissingObject(e)) return [];
      throw e;
    }),
    // Lịch nghỉ / bù không đọc được thì lịch vẫn hiện như cũ (không có ô buổi nghỉ).
    fetchMoves(from, to).catch(() => null),
  ]);
  const vnDay = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  const taskItems = (tasks as { task_id: string; department: string; title: string; due_at: string; status: string }[]).map((t): AgendaItem => ({
    kind: "task", at_date: vnDay(t.due_at), start_time: null, end_time: null, period_from: null, period_to: null, room: null,
    class_id: "", section_code: "", course_name: "", session_no: null, assignment_id: t.task_id, title: t.title, due_at: t.due_at,
    submitted: null, total: null, department: t.department, status: t.status,
  }));
  const gradeItems = grades.map((g): AgendaItem => ({
    kind: "grade", at_date: g.due_date, start_time: null, end_time: null, period_from: null, period_to: null, room: null,
    class_id: g.class_id, section_code: g.section_code, course_name: g.course_name, session_no: null, assignment_id: g.class_id,
    title: "Hạn nộp điểm cuối kỳ", due_at: null, submitted: null, total: null, exam_date: g.exam_date,
  }));
  const mineItems = mine.map((m): AgendaItem => ({
    kind: "mine", at_date: vnDay(m.starts_at!), start_time: null,
    // Giờ kết thúc (cùng ngày) để Thời khoá biểu vẽ đủ chiều dài lịch họp.
    end_time: m.ends_at && vnDay(m.ends_at) === vnDay(m.starts_at!) ? vnTime(m.ends_at) : null, period_from: null, period_to: null, room: null,
    class_id: "", section_code: "", course_name: "", session_no: null, assignment_id: m.id, title: m.title, due_at: m.starts_at,
    submitted: null, total: null, status: m.done_at ? "done" : "todo", mine_kind: m.kind, all_day: m.all_day, location: m.location,
  }));
  return [...mergeMoves(agenda, moves ?? [], from, to), ...taskItems, ...gradeItems, ...mineItems].sort((a, b) => a.at_date.localeCompare(b.at_date));
}
