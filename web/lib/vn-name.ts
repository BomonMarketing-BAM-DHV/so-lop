// Xếp sinh viên ABC theo tên kiểu Việt Nam (28/12/2026, thầy Kiên): so tên (chữ cuối của họ tên) trước,
// trùng tên thì so họ + đệm, trùng cả họ tên thì theo MSSV. So sánh tiếng Việt có dấu (Intl.Collator "vi").
const coll = new Intl.Collator("vi", { numeric: true });

/** Tên (chữ cuối) và phần họ + đệm của một họ tên. */
export function splitVnName(full: string): { given: string; rest: string } {
  const w = full.trim().split(/\s+/).filter(Boolean);
  return { given: w.at(-1) ?? "", rest: w.slice(0, -1).join(" ") };
}

/** So 2 họ tên theo thứ tự ABC kiểu Việt Nam; `codeA` / `codeB` (MSSV) để phân định khi trùng hẳn. */
export function compareVnName(a: string, b: string, codeA = "", codeB = ""): number {
  const x = splitVnName(a), y = splitVnName(b);
  return coll.compare(x.given, y.given) || coll.compare(x.rest, y.rest) || coll.compare(codeA, codeB);
}

type HasStudent = { students: { full_name: string; student_code: string } };
/** Dùng cho Array.sort trên danh sách ghi danh (enrollments). */
export const byVnName = (a: HasStudent, b: HasStudent) =>
  compareVnName(a.students.full_name, b.students.full_name, a.students.student_code, b.students.student_code);
