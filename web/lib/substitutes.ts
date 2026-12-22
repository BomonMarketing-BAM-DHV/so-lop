// Dạy thay (0037): buổi tôi dạy thay ('in') và buổi tôi nhờ người khác ('out').
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type Substitution = {
  role: "in" | "out";
  session_id: string;
  class_id: string;
  section_code: string;
  course_name: string | null;
  session_no: number;
  at_date: string | null;
  start_time: string | null;
  end_time: string | null;
  period_from: number | null;
  period_to: number | null;
  room: string | null;
  other_id: string;
  other_name: string;
  note: string | null;
  topic: string | null;
  session_note: string | null;
  marked: number;
  total: number;
  created_at: string;
};

export type SubTarget = { user_id: string; full_name: string | null; email: string };
export type RosterRow = { enrollment_id: string; student_code: string; full_name: string; present: boolean | null };

/** Chưa chạy nâng cấp 0037 thì trả rỗng (lịch vẫn hiện như cũ). */
export async function fetchSubstitutions(from: string | null, to: string | null): Promise<Substitution[]> {
  const { data, error } = await sb().rpc("my_substitutions", { p_from: from, p_to: to });
  if (error) {
    if (isMissingObject(error)) return [];
    throw error;
  }
  return (data ?? []) as Substitution[];
}

export const personName = (t: SubTarget) => t.full_name?.trim() || t.email;

/** Số tiết của buổi (tiết đến − tiết từ + 1); không có tiết thì null. */
export function periodsOf(s: { period_from: number | null; period_to: number | null }) {
  if (!s.period_from) return null;
  return (s.period_to ?? s.period_from) - s.period_from + 1;
}

export async function setSubstitute(sessions: string[], to: string, note: string) {
  const { data, error } = await sb().rpc("session_substitute_set", { p_sessions: sessions, p_to: to, p_note: note.trim() || null });
  if (error) throw error;
  return data as number;
}

export async function clearSubstitute(sessions: string[]) {
  const { data, error } = await sb().rpc("session_substitute_clear", { p_sessions: sessions });
  if (error) throw error;
  return data as number;
}

export async function fetchRoster(session: string): Promise<RosterRow[]> {
  const { data, error } = await sb().rpc("sub_session_roster", { p_session: session });
  if (error) throw error;
  return ((data ?? []) as RosterRow[]).sort((a, b) => a.student_code.localeCompare(b.student_code, "vi", { numeric: true }));
}

export async function markAttendance(session: string, rows: { e: string; p: boolean | null }[]) {
  const { error } = await sb().rpc("sub_mark_attendance", { p_session: session, p_rows: rows });
  if (error) throw error;
}

export async function saveTopic(session: string, topic: string) {
  const { error } = await sb().rpc("sub_set_session_topic", { p_session: session, p_topic: topic });
  if (error) throw error;
}
