// Lịch dạy + hạn chót của giảng viên đang đăng nhập (hàm SQL lecturer_agenda).
import { sb } from "./supabase/client";

export type AgendaItem = {
  kind: "session" | "deadline" | "task";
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

/** Lịch dạy + hạn bài tập + hạn công việc bộ môn tôi phụ trách (chưa có bảng bộ môn thì bỏ qua). */
export async function fetchAgendaAll(from: string, to: string): Promise<AgendaItem[]> {
  const [agenda, tasks] = await Promise.all([
    fetchAgenda(from, to),
    sb().rpc("my_task_deadlines", { p_from: from, p_to: to }).then(({ data, error }) => (error ? [] : (data ?? []))),
  ]);
  const vnDay = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  const taskItems = (tasks as { task_id: string; department: string; title: string; due_at: string; status: string }[]).map((t): AgendaItem => ({
    kind: "task", at_date: vnDay(t.due_at), start_time: null, end_time: null, period_from: null, period_to: null, room: null,
    class_id: "", section_code: "", course_name: "", session_no: null, assignment_id: t.task_id, title: t.title, due_at: t.due_at,
    submitted: null, total: null, department: t.department, status: t.status,
  }));
  return [...agenda, ...taskItems].sort((a, b) => a.at_date.localeCompare(b.at_date));
}
