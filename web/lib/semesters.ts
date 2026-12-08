// Năm học → Học kỳ của giảng viên đang đăng nhập.
import { sb } from "./supabase/client";
import type { AcademicYear, Semester } from "./types";

export const DEMO_SEMESTER = "Lớp mẫu (thử)";

/** Thứ tự học kỳ trong năm: HK1 < HK2 < HK3 < HK hè; còn lại xếp theo chữ. */
export function termRank(term: string | null | undefined) {
  const t = (term ?? "").toLowerCase();
  const m = t.match(/hk\s*(\d)/);
  if (m) return Number(m[1]);
  if (t.includes("hè") || t.includes("he")) return 8;
  return 9;
}

/** Học kỳ mới nhất lên đầu; học kỳ không thuộc năm học nào (vd. lớp mẫu) xuống cuối. */
export function sortSemesters(list: Semester[], years: AcademicYear[]) {
  const yname = new Map(years.map((y) => [y.id, y.name]));
  const key = (s: Semester) => (s.academic_year_id ? yname.get(s.academic_year_id) ?? "" : "");
  return [...list].sort(
    (a, b) =>
      Number(!!b.academic_year_id) - Number(!!a.academic_year_id) ||
      key(b).localeCompare(key(a)) ||
      termRank(b.term) - termRank(a.term) ||
      a.code.localeCompare(b.code, "vi"),
  );
}

export async function fetchYearsAndSemesters() {
  const c = sb();
  const [y, s] = await Promise.all([
    c.from("academic_years").select("id, name, start_date, end_date").order("name", { ascending: false }),
    c.from("semesters").select("id, code, is_current, start_date, end_date, academic_year_id, term"),
  ]);
  if (y.error) throw y.error;
  if (s.error) throw s.error;
  const years = (y.data ?? []) as AcademicYear[];
  return { years, semesters: sortSemesters((s.data ?? []) as Semester[], years) };
}

/** Năm học hiện tại theo lịch VN: từ tháng 8 trở đi là năm học mới. */
export function guessYearName(now = new Date()) {
  const y = now.getFullYear();
  return now.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}
