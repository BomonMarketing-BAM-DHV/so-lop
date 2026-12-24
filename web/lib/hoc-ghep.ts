// Sinh viên học ghép (0041): đăng ký ở lớp gốc, học thực tế ở lớp khác của cùng giảng viên.
// Lớp gốc lấy điểm danh, nhóm, bài nộp, điểm từ lớp học ghép (v_grades đã tự lấy, xem migration 0041).
import type { GradeResult, AttendanceStatus } from "./grading/compute";
import { sb } from "./supabase/client";
import { n, type GradeRow } from "./types";

export type HocGhep = {
  /** home: bạn của lớp này đang học ở lớp khác · host: bạn từ lớp khác sang học ở lớp này */
  role: "home" | "host";
  otherEnrollmentId: string;
  otherClassId: string;
  otherCode: string;
  otherLabel: string | null;
};

type Row = { enrollment_id: string; role: "home" | "host"; other_enrollment_id: string; other_class_id: string; other_section_code: string; other_label: string | null };

/** Học ghép của một lớp, theo id ghi danh. Database chưa chạy 0041 → rỗng (không báo lỗi). */
export async function loadHocGhep(classId: string): Promise<Map<string, HocGhep>> {
  const { data, error } = await sb().rpc("hoc_ghep_list", { p_class: classId });
  const m = new Map<string, HocGhep>();
  if (error || !data) return m;
  for (const r of data as Row[]) {
    m.set(r.enrollment_id, { role: r.role, otherEnrollmentId: r.other_enrollment_id, otherClassId: r.other_class_id, otherCode: r.other_section_code, otherLabel: r.other_label });
  }
  return m;
}

export async function setHocGhep(enrollmentId: string, hostClassId: string | null) {
  return sb().rpc("set_hoc_ghep", { p_enrollment: enrollmentId, p_host_class: hostClassId });
}

/** Dòng học ghép ở lớp gốc: hiện đúng số liệu database lấy từ lớp học ghép, không tính lại theo lớp gốc. */
export function gradeFromRow(db: GradeRow): GradeResult {
  const tx = n(db.tx) ?? 0;
  return {
    held: db.sessions_held,
    absent: Number(db.absent_n),
    absentOk: Number(db.absent_ok),
    absentKo: Number(db.absent_ko),
    txRaw: tx,
    tx,
    tt: n(db.tt),
    bt: n(db.bt),
    gk: n(db.gk) ?? 0,
    ck: n(db.ck),
    status: (db.attendance_status as AttendanceStatus | null) ?? null,
  };
}

/** Ghi danh không điểm danh ở lớp này (đang học ghép ở lớp khác). */
export const studiesElsewhere = (hg: Map<string, HocGhep>, enrollmentId: string) => hg.get(enrollmentId)?.role === "home";
