// Đọc file Excel Chương trình đào tạo (CTĐT): nhận cột theo tiêu đề tiếng Việt (có / không dấu),
// dòng tiêu đề nhóm ("I. Khối kiến thức đại cương", "Học kỳ 3") thành khối kiến thức / học kỳ.
import { normKey, type Cell } from "./normalize";

export type CourseKind = "required" | "elective";
export type ProgramRow = {
  course_code: string | null;
  course_name: string;
  credits: number | null;
  semester_no: number | null;
  kind: CourseKind | null;
  theory_hours: number | null;
  practice_hours: number | null;
  block: string | null;
  note: string | null;
};

type Cols = {
  headerRow: number;
  code?: number;
  name: number;
  credits?: number;
  semester?: number;
  kind?: number;
  required?: number; // cột đánh dấu "Bắt buộc"
  elective?: number; // cột đánh dấu "Tự chọn"
  theory?: number;
  practice?: number;
  block?: number;
  note?: number;
};

const has = (k: string, ...xs: string[]) => xs.some((x) => k.includes(x));
const IS_CODE = (k: string) => ["mahp", "mahocphan", "mamon", "mamonhoc", "mahocphanmonhoc", "ma", "coursecode", "code"].includes(k) || k.startsWith("mahocphan") || k.startsWith("mamon");
const IS_NAME = (k: string) => ["tenhocphan", "tenmon", "tenmonhoc", "hocphan", "monhoc", "tenhp", "coursename", "course", "name", "ten"].includes(k) || k.startsWith("tenhocphan") || k.startsWith("tenmon");
const IS_CREDITS = (k: string) => ["tc", "stc", "sotc", "sotinchi", "tinchi", "credits", "credit", "sotinchitc"].includes(k) || k.startsWith("sotinchi") || k.startsWith("tinchi");
const IS_SEMESTER = (k: string) => ["hk", "hocky", "ky", "hockydukien", "semester", "hockythu", "kyhoc"].includes(k) || k.startsWith("hocky");
const IS_KIND = (k: string) => ["loai", "loaihp", "loaihocphan", "tinhchat", "bbtc", "batbuoctuchon", "kind", "type"].includes(k);
const IS_REQUIRED = (k: string) => ["batbuoc", "bb"].includes(k);
const IS_ELECTIVE = (k: string) => ["tuchon", "tc_tuchon", "tchon"].includes(k);
const IS_THEORY = (k: string) => ["lt", "lythuyet", "sotietlt", "giolythuyet", "tietlythuyet"].includes(k) || (has(k, "lythuyet") && !has(k, "tinchi"));
const IS_PRACTICE = (k: string) => ["th", "thuchanh", "sotietth", "giothuchanh", "tietthuchanh", "bt", "thbt", "thuchanhthinghiem"].includes(k) || (has(k, "thuchanh") && !has(k, "tinchi"));
const IS_BLOCK = (k: string) => ["khoikienthuc", "khoi", "nhom", "nhomkienthuc", "block"].includes(k);
const IS_NOTE = (k: string) => ["ghichu", "note", "notes", "hocphantienquyet", "tienquyet"].includes(k);

/** Tìm dòng tiêu đề (trong 20 dòng đầu) có cột "Tên học phần". */
export function detectProgramColumns(rows: Cell[][]): Cols | null {
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const keys = (rows[r] ?? []).map(normKey);
    const name = keys.findIndex(IS_NAME);
    if (name < 0) continue;
    const used = new Set([name]);
    const find = (p: (k: string) => boolean) => {
      const i = keys.findIndex((k, idx) => !used.has(idx) && k !== "" && p(k));
      if (i < 0) return undefined;
      used.add(i);
      return i;
    };
    const code = find(IS_CODE);
    const credits = find(IS_CREDITS);
    const required = find(IS_REQUIRED);
    const elective = find(IS_ELECTIVE);
    const cols: Cols = {
      headerRow: r, name, code, credits, required, elective,
      semester: find(IS_SEMESTER), kind: find(IS_KIND), theory: find(IS_THEORY), practice: find(IS_PRACTICE),
      block: find(IS_BLOCK), note: find(IS_NOTE),
    };
    if (code == null && credits == null) continue; // chỉ có "Tên" thì chưa chắc là bảng môn
    // Tiêu đề 2 tầng (vd "Số tiết" ở trên, "LT" / "TH" ở dưới): tìm thêm ở dòng ngay dưới
    const sub = (rows[r + 1] ?? []).map(normKey);
    const findSub = (p: (k: string) => boolean) => {
      const i = sub.findIndex((k) => k !== "" && p(k));
      return i < 0 ? undefined : i;
    };
    cols.theory ??= findSub(IS_THEORY);
    cols.practice ??= findSub(IS_PRACTICE);
    cols.required ??= findSub(IS_REQUIRED);
    cols.elective ??= findSub(IS_ELECTIVE);
    return cols;
  }
  return null;
}

const text = (v: Cell) => String(v ?? "").replace(/\s+/g, " ").trim();
function num(v: Cell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = text(v).replace(",", ".");
  const m = s.match(/^\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}
const marked = (v: Cell) => {
  const k = normKey(v);
  return k !== "" && k !== "0" && k !== "khong";
};
function kindOf(v: Cell): CourseKind | null {
  const k = normKey(v);
  if (!k) return null;
  if (k.startsWith("bb") || has(k, "batbuoc", "required", "compulsory")) return "required";
  if (k.startsWith("tc") || has(k, "tuchon", "elective", "optional")) return "elective";
  return null;
}
/** "Học kỳ 3", "HK 3", "Học kỳ III" → 3 */
export function semesterOf(v: Cell): number | null {
  const s = text(v);
  const n = num(s);
  if (n != null) return n >= 1 && n <= 20 ? Math.round(n) : null;
  const m = normKey(s).match(/^(?:hocky|hk|ky|semester)(\d+|[ivx]+)$/);
  if (!m) return null;
  if (/^\d+$/.test(m[1])) return Number(m[1]);
  const R: Record<string, number> = { i: 1, v: 5, x: 10 };
  let t = 0;
  for (let i = 0; i < m[1].length; i++) {
    const a = R[m[1][i]], b = R[m[1][i + 1]] ?? 0;
    t += a < b ? -a : a;
  }
  return t >= 1 && t <= 20 ? t : null;
}
const normCourseCode = (v: Cell) => text(v).replace(/\s+/g, "").toUpperCase();
const looksLikeCode = (s: string) => /^[A-Z0-9][A-Z0-9._-]{1,19}$/.test(s) && /\d/.test(s);
const isSumRow = (s: string) => /^(tong|cong|total)/.test(normKey(s));

/** Đọc bảng môn của 1 sheet. Trả null nếu không thấy tiêu đề. */
export function parseProgramSheet(rows: Cell[][]): { rows: ProgramRow[]; skipped: number } | null {
  const c = detectProgramColumns(rows);
  if (!c) return null;
  const out: ProgramRow[] = [];
  let skipped = 0;
  let block: string | null = null;
  let semester: number | null = null;
  const subHeader = [c.theory, c.practice, c.required, c.elective].some((i) => i != null && !normKey(rows[c.headerRow]?.[i]));
  for (let r = c.headerRow + (subHeader ? 2 : 1); r < rows.length; r++) {
    const row = rows[r] ?? [];
    const name = text(row[c.name]);
    const codeRaw = c.code != null ? normCourseCode(row[c.code]) : "";
    const credits = c.credits != null ? num(row[c.credits]) : null;
    const first = text(row.find((v) => text(v) !== ""));
    if (!name && !codeRaw) {
      // Dòng nhóm: chữ nằm ở cột khác (vd ô gộp ở cột STT)
      const sem = semesterOf(first);
      if (sem != null && /^(h|k|s)/i.test(normKey(first))) semester = sem;
      else if (first && !isSumRow(first)) block = first;
      continue;
    }
    if (isSumRow(name) || isSumRow(first)) continue;
    const code = looksLikeCode(codeRaw) ? codeRaw : null;
    if (!code && credits == null) {
      // "Học kỳ 3" / "I. KHỐI KIẾN THỨC GIÁO DỤC ĐẠI CƯƠNG" / "Tự chọn (chọn 2 trong 4)"
      const sem = semesterOf(name);
      if (sem != null) semester = sem;
      else block = name;
      continue;
    }
    if (!name) {
      skipped++;
      continue;
    }
    let kind: CourseKind | null = c.kind != null ? kindOf(row[c.kind]) : null;
    if (!kind && c.required != null && marked(row[c.required])) kind = "required";
    if (!kind && c.elective != null && marked(row[c.elective])) kind = "elective";
    if (!kind && block && /tuchon/.test(normKey(block))) kind = "elective";
    const sem = c.semester != null ? semesterOf(row[c.semester]) : null;
    out.push({
      course_code: code,
      course_name: name,
      credits,
      semester_no: sem ?? semester,
      kind,
      theory_hours: c.theory != null ? num(row[c.theory]) : null,
      practice_hours: c.practice != null ? num(row[c.practice]) : null,
      block: (c.block != null ? text(row[c.block]) : "") || block,
      note: c.note != null ? text(row[c.note]) || null : null,
    });
  }
  return { rows: out, skipped };
}

export const KIND_LABEL: Record<CourseKind, string> = { required: "Bắt buộc", elective: "Tự chọn" };

/** Dòng mẫu cho file Excel tải về (dữ liệu minh hoạ). */
export const TEMPLATE_HEADER = ["STT", "Mã học phần", "Tên học phần", "Số tín chỉ", "Lý thuyết (tiết)", "Thực hành (tiết)", "Học kỳ", "Bắt buộc / Tự chọn", "Khối kiến thức", "Ghi chú"];
export const TEMPLATE_ROWS: (string | number)[][] = [
  [1, "MAR101", "Marketing căn bản", 3, 30, 30, 2, "Bắt buộc", "Cơ sở ngành", ""],
  [2, "MAR421", "Truyền thông marketing tích hợp", 3, 30, 30, 5, "Bắt buộc", "Chuyên ngành", "Học trước: MAR101"],
  [3, "MAR430", "Marketing số", 3, 30, 30, 6, "Tự chọn", "Chuyên ngành", ""],
];
