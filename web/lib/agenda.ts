// Lịch dạy + hạn chót của giảng viên đang đăng nhập (hàm SQL lecturer_agenda).
import { fetchGradeDeadlines } from "./grade-due";
import { fetchMyItemsRange } from "./my-items";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type AgendaItem = {
  kind: "session" | "deadline" | "task" | "grade" | "mine";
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
};

export async function fetchAgenda(from: string, to: string): Promise<AgendaItem[]> {
  const { data, error } = await sb().rpc("lecturer_agenda", { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as AgendaItem[];
}

/** "23:59" theo giờ Việt Nam. */
export function vnTime(ts: string | null) {
  if (!ts) return "";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));
}

/** Lịch dạy + hạn bài tập + hạn nộp điểm + hạn công việc bộ môn tôi phụ trách (chưa có bảng bộ môn thì bỏ qua). */
export async function fetchAgendaAll(from: string, to: string): Promise<AgendaItem[]> {
  const [agenda, tasks, grades, mine] = await Promise.all([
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
    kind: "mine", at_date: vnDay(m.starts_at!), start_time: null, end_time: null, period_from: null, period_to: null, room: null,
    class_id: "", section_code: "", course_name: "", session_no: null, assignment_id: m.id, title: m.title, due_at: m.starts_at,
    submitted: null, total: null, status: m.done_at ? "done" : "todo", mine_kind: m.kind, all_day: m.all_day, location: m.location,
  }));
  return [...agenda, ...taskItems, ...gradeItems, ...mineItems].sort((a, b) => a.at_date.localeCompare(b.at_date));
}
