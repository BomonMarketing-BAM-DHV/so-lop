// Lịch dạy + hạn chót của giảng viên đang đăng nhập (hàm SQL lecturer_agenda).
import { sb } from "./supabase/client";

export type AgendaItem = {
  kind: "session" | "deadline";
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
