// Tạo lớp trong Sổ lớp của tôi từ phân công bộ môn (1 lớp hoặc hàng loạt), dùng chung với hộp "Tạo lớp mới".
import type { ScheduleSlot } from "./schedule";
import { sb } from "./supabase/client";

/** Điền sẵn từ phân công của bộ môn ("Tạo lớp này trong Sổ lớp của tôi"). */
export type ClassPrefill = {
  deptSectionId: string; school: string; yearName: string; term: string; courseCode: string; courseName: string;
  section: string; start: string; end: string; examDate: string | null; examForm: string | null; slots: ScheduleSlot[];
};

/** "2026-2027 HK1" → { year: "2026-2027", term: "HK1" } */
export function termParts(name: string) {
  return {
    year: name.match(/\d{4}\s*-\s*\d{4}/)?.[0].replace(/\s/g, "") ?? "",
    term: name.match(/HK\s*\w+|Hè|He/i)?.[0].replace(/\s/g, "").toUpperCase() ?? "",
  };
}

type SlotJson = { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null };
type Row = {
  id: string; section_code: string; exam_date: string | null; exam_form: string | null;
  schedule?: SlotJson[] | null; start_date?: string | null; end_date?: string | null;
  dept_offerings: { course_code: string | null; course_name: string; dept_terms: { name: string; school: string | null; start_date: string | null; end_date: string | null } };
};

export const slotsFromJson = (xs: SlotJson[] | null | undefined): ScheduleSlot[] =>
  (xs ?? []).map((s) => ({ weekday: s.weekday, period_from: s.period_from, period_to: s.period_to, start_time: s.start_time ?? "", end_time: s.end_time ?? "", room: s.room ?? "" }));

function toPrefill(r: Row): ClassPrefill {
  const t = r.dept_offerings.dept_terms;
  const { year, term } = termParts(t.name);
  return {
    deptSectionId: r.id, school: t.school ?? "", yearName: year, term, courseCode: r.dept_offerings.course_code ?? "",
    courseName: r.dept_offerings.course_name, section: r.section_code, start: r.start_date ?? t.start_date ?? "", end: r.end_date ?? t.end_date ?? "",
    examDate: r.exam_date, examForm: r.exam_form, slots: slotsFromJson(r.schedule),
  };
}

const SEL = "id, section_code, exam_date, exam_form, schedule, start_date, end_date, dept_offerings!inner(course_code, course_name, dept_terms!inner(name, school, start_date, end_date))";
const SEL_OLD = "id, section_code, exam_date, exam_form, dept_offerings!inner(course_code, course_name, dept_terms!inner(name, school, start_date, end_date))";

/** Đọc lớp trong phân công bộ môn → dữ liệu điền sẵn. Chưa chạy nâng cấp 0017 thì đọc không kèm lịch. */
export async function fetchPrefills(ids: string[]): Promise<ClassPrefill[]> {
  if (!ids.length) return [];
  let r: { data: unknown; error: unknown } = await sb().from("dept_sections").select(SEL).in("id", ids);
  if (r.error) r = await sb().from("dept_sections").select(SEL_OLD).in("id", ids);
  if (r.error) throw r.error;
  return ((r.data ?? []) as Row[]).map(toPrefill);
}

/** Sau khi có lớp: nối phân công, ngày thi, lịch học cố định → xếp ngày cho các buổi. */
export async function setupClass(id: string, o: { deptSectionId?: string | null; examDate?: string | null; examForm?: string | null; start: string; end: string; slots: ScheduleSlot[] }) {
  const c = sb();
  if (o.deptSectionId) {
    // Lỗi (chưa chạy nâng cấp 0016) thì bỏ qua
    await c.from("classes").update({ dept_section_id: o.deptSectionId, exam_date: o.examDate ?? null, exam_form: o.examForm ?? null }).eq("id", id);
  }
  if (!o.start || !o.slots.length) return;
  const { error: e2 } = await c.from("classes").update({ start_date: o.start, end_date: o.end || null }).eq("id", id);
  if (e2) throw e2;
  const rows = o.slots.map((s) => ({
    class_id: id, weekday: s.weekday, period_from: s.period_from || null, period_to: s.period_to || s.period_from || null,
    start_time: s.start_time || null, end_time: s.end_time || null, room: s.room.trim() || null,
  }));
  // Bấm "Tạo" lại sau khi bước này lỗi: lịch đã ghi rồi thì không ghi thêm lần nữa.
  const { count, error: ec } = await c.from("class_schedules").select("id", { count: "exact", head: true }).eq("class_id", id);
  if (ec) throw ec;
  if (!count) {
    const { error: e3 } = await c.from("class_schedules").insert(rows);
    if (e3) throw e3;
  }
  const { error: e4 } = await c.rpc("apply_class_schedule", { p_class: id });
  if (e4) throw e4;
}

/** Tạo lớp mới (15 buổi) từ phân công; trả về id lớp. */
export async function createFromPrefill(p: ClassPrefill, fallback: { school: string; yearName: string; term: string }): Promise<string> {
  const c = sb();
  const yearName = p.yearName || fallback.yearName;
  const term = p.term || fallback.term;
  if (!p.courseCode) throw new Error("thiếu mã môn");
  if (!/^\d{4}-\d{4}$/.test(yearName)) throw new Error("tên học kỳ bộ môn chưa có năm học (vd 2026-2027 HK2)");
  const { data: yearId, error: ey } = await c.rpc("ensure_academic_year", { p_name: yearName });
  if (ey) throw ey;
  const { data: semId, error: e1 } = await c.rpc("ensure_term", { p_year: yearId, p_term: term || "HK1" });
  if (e1) throw e1;
  const { data, error } = await c.rpc("create_class", {
    p_semester: semId, p_course_code: p.courseCode, p_course_name: p.courseName, p_section_code: p.section,
    p_label: null, p_school: p.school || fallback.school || null, p_session_total: 15,
  });
  if (error) throw error;
  const id = data as string;
  await setupClass(id, { deptSectionId: p.deptSectionId, examDate: p.examDate, examForm: p.examForm, start: p.start, end: p.end, slots: p.slots });
  return id;
}
