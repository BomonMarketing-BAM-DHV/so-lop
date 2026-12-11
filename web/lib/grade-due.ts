// Hạn nộp điểm (0016): hình thức thi, quy định "trường × hình thức → N ngày", hạn của lớp.
import { sb } from "./supabase/client";

export type ExamForm = "tap_trung" | "tieu_luan" | "van_dap" | "thuc_hanh" | "khac";
export const EXAM_FORMS: { k: ExamForm; label: string }[] = [
  { k: "tap_trung", label: "Thi tập trung (tự luận / trắc nghiệm)" },
  { k: "tieu_luan", label: "Tiểu luận / báo cáo / đồ án" },
  { k: "van_dap", label: "Vấn đáp" },
  { k: "thuc_hanh", label: "Thực hành" },
  { k: "khac", label: "Khác" },
];
export const examFormLabel = (k: string | null | undefined) => EXAM_FORMS.find((f) => f.k === k)?.label ?? "";

export type GradeRule = { id: string; school: string; exam_form: ExamForm; days: number; business_days: boolean; note: string | null };

export async function fetchGradeRules(): Promise<GradeRule[]> {
  const { data, error } = await sb().from("grade_rules").select("id, school, exam_form, days, business_days, note").order("school").order("exam_form");
  if (error) throw error;
  return (data ?? []) as GradeRule[];
}

/** Hạn theo quy định (null nếu chưa đủ thông tin / chưa có quy định). */
export async function computeGradeDue(school: string | null, form: string | null, exam: string | null): Promise<string | null> {
  if (!form || !exam) return null;
  const { data, error } = await sb().rpc("grade_due_date", { p_school: school ?? "", p_form: form, p_exam: exam });
  if (error) return null;
  return (data as string | null) ?? null;
}

export type GradeDeadline = {
  class_id: string; section_code: string; course_name: string; school: string | null;
  exam_date: string | null; exam_form: ExamForm | null; due_date: string; overridden: boolean;
};
export async function fetchGradeDeadlines(from: string, to: string): Promise<GradeDeadline[]> {
  const { data, error } = await sb().rpc("my_grade_deadlines", { p_from: from, p_to: to });
  if (error) return []; // chưa chạy nâng cấp 0016
  return (data ?? []) as GradeDeadline[];
}

/** Mô tả quy định: "10 ngày làm việc sau ngày thi" / "nộp ngay khi thi". */
export function ruleText(r: Pick<GradeRule, "days" | "business_days">) {
  if (r.days === 0) return "nộp ngay trong ngày thi";
  return `${r.days} ngày ${r.business_days ? "làm việc" : "(tính cả T7, CN)"} sau ngày thi`;
}
