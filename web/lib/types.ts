import type { GradingConfig } from "./grading/config";

export type Profile = { id: string; role: "admin" | "lecturer" | "student"; full_name: string | null; student_code: string | null };
export type AcademicYear = { id: string; name: string; start_date: string | null; end_date: string | null };
export type Semester = {
  id: string;
  code: string;
  is_current: boolean;
  start_date: string | null;
  end_date?: string | null;
  academic_year_id?: string | null;
  term?: string | null;
};
export type School = { id: string; name: string };
export type ScheduleRow = {
  id: string;
  weekday: number;
  period_from: number | null;
  period_to: number | null;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
};
export type Course = { id: string; code: string; name: string };
export type ClassRow = {
  id: string;
  semester_id: string;
  section_code: string;
  label: string | null;
  school: string | null;
  school_id?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  session_total: number;
  /** Ngày thi + hình thức thi → hạn nộp điểm (0016) */
  exam_date?: string | null;
  exam_form?: string | null;
  grade_due_override?: string | null;
  dept_section_id?: string | null;
  grading: Partial<GradingConfig>;
  portal: Record<string, unknown>;
  courses: Course | null;
  /** Thư mục học liệu lớp đã tích chọn (0046). */
  library_id?: string | null;
};
export type GroupKind = "TT" | "CK";
export type Group = { id: string; kind: GroupKind; name: string; topic: string | null; score: number | null; leader_id: string | null };
export type Enrollment = {
  id: string;
  student_id: string;
  tt_group_id: string | null;
  ck_group_id: string | null;
  tt_pct: number | null;
  ck_pct: number | null;
  bonus_kk: number;
  minus_pts: number;
  note: string | null;
  students: { student_code: string; full_name: string; email: string | null; school_email?: string | null; phone: string | null };
};
export type GradeRow = {
  enrollment_id: string;
  sessions_held: number;
  present_n: number;
  late_n: number;
  early_n: number;
  absent_n: number;
  absent_ok: number;
  absent_ko: number;
  bonus_pts: number;
  tx: number | null;
  tt: number | null;
  bt: number | null;
  gk: number | null;
  ck: number | null;
  attendance_status: string | null;
};

/** PostgREST trả numeric dưới dạng chuỗi hoặc số; đổi về số. */
export const n = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
