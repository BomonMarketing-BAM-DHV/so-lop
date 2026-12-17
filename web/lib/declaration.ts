// Đợt kê khai (0029): các dòng theo 4 phần của BM01-QTGLV, tính giờ tham khảo, gắn minh chứng trong Kho.
// Định mức lấy từ biểu mẫu BM01 của Trường (Phụ lục I, III, QĐ 721/2024/QĐ-ĐHHV). Giờ NCKH (Phụ lục II) và giờ giảng nhập tay.
// Không có cột Mã CBGD, CCCD, số tài khoản: khi nộp, thầy cô tự điền Mã CBGD vào file của Khoa.
import { sb } from "./supabase/client";
import { inPeriod, type Category, type Evidence } from "./evidence";

export type Section = "giang_day" | "nckh" | "huong_dan" | "hanh_chinh";
export const SECTIONS: { v: Section; roman: string; label: string; unit: "giờ chuẩn" | "giờ NCKH" | "giờ hành chính"; hint: string }[] = [
  { v: "giang_day", roman: "I", label: "Khối lượng giảng dạy", unit: "giờ chuẩn", hint: "Nhập theo bảng chốt khối lượng giảng dạy Phòng Đào tạo gửi (mỗi học kỳ một dòng)." },
  { v: "nckh", roman: "II", label: "Nghiên cứu khoa học", unit: "giờ NCKH", hint: "Nhập số giờ NCKH theo Phụ lục II. 3 giờ NCKH = 1 giờ chuẩn." },
  { v: "huong_dan", roman: "III", label: "Hướng dẫn thực tập, khoá luận, hội đồng, CTĐT", unit: "giờ chuẩn", hint: "Chọn mục trong danh sách: số lượng × định mức (Phụ lục I)." },
  { v: "hanh_chinh", roman: "IV", label: "Hoạt động chuyên môn và nhiệm vụ khác", unit: "giờ hành chính", hint: "Chọn mục trong danh sách: số lượng × định mức giờ hành chính (Phụ lục III). 3 giờ HC = 1 giờ chuẩn." },
];
export const sectionOf = (v: string) => SECTIONS.find((s) => s.v === v) ?? SECTIONS[3];

export type CatalogItem = { section: Section; code: string; label: string; unit: string; rate: number | null };
const c = (section: Section, code: string, label: string, unit: string, rate: number | null): CatalogItem => ({ section, code, label, unit, rate });
/** Danh mục định mức theo biểu mẫu BM01-QTGLV (phần III: giờ chuẩn, phần IV: giờ hành chính). */
export const CATALOG: CatalogItem[] = [
  c("huong_dan", "1.1a", "Thực hành nghề nghiệp 1, 2 (3-5 TC), chương trình chuẩn", "Báo cáo/SV", 2),
  c("huong_dan", "1.1b", "Thực hành nghề nghiệp 1, 2, chương trình tiên tiến, đặc biệt", "Báo cáo/SV", 3.125),
  c("huong_dan", "1.1c", "Thực hành nghề nghiệp 1, 2, chương trình quốc tế", "Báo cáo/SV", 4.7),
  c("huong_dan", "1.2a", "Hướng dẫn thực tập cuối khoá và khoá luận (từ 6 TC), chương trình chuẩn", "Khóa luận", 5),
  c("huong_dan", "1.2b", "Hướng dẫn thực tập cuối khoá và khoá luận, CT tiên tiến / đặc biệt / quốc tế, tiếng Việt", "Khóa luận", 8.75),
  c("huong_dan", "1.2c", "Hướng dẫn thực tập cuối khoá và khoá luận, CT tiên tiến / đặc biệt / quốc tế, tiếng Anh", "Khóa luận", 13.15),
  c("huong_dan", "1.3a", "Hướng dẫn thực tập cuối khoá và báo cáo thực tập (3-5 TC), chương trình chuẩn", "Khóa luận", 3.125),
  c("huong_dan", "1.3b", "Hướng dẫn thực tập và báo cáo thực tập, CT tiên tiến / đặc biệt / quốc tế, tiếng Việt", "Khóa luận", 5),
  c("huong_dan", "1.3c", "Hướng dẫn thực tập và báo cáo thực tập, CT tiên tiến / đặc biệt / quốc tế, tiếng Anh", "Khóa luận", 7.5),
  c("huong_dan", "1.4a", "Chấm phản biện khoá luận (từ 6 TC), chương trình chuẩn", "Khóa luận", 1.875),
  c("huong_dan", "1.4b", "Chấm phản biện khoá luận, CT tiên tiến / đặc biệt / quốc tế, tiếng Việt", "Khóa luận", 3.75),
  c("huong_dan", "1.4c", "Chấm phản biện khoá luận, CT tiên tiến / đặc biệt / quốc tế, tiếng Anh", "Khóa luận", 5.625),
  c("huong_dan", "1.5a", "Chấm phản biện báo cáo thực tập (3-5 TC), chương trình chuẩn", "Khóa luận", 1.25),
  c("huong_dan", "1.5b", "Chấm phản biện báo cáo thực tập, CT tiên tiến / đặc biệt / quốc tế, tiếng Việt", "Khóa luận", 2.5),
  c("huong_dan", "1.5c", "Chấm phản biện báo cáo thực tập, CT tiên tiến / đặc biệt / quốc tế, tiếng Anh", "Khóa luận", 3.75),
  c("huong_dan", "2.1a", "Hội đồng chấm khoá luận CT chuẩn: Chủ tịch", "Khóa luận", 0.75),
  c("huong_dan", "2.1b", "Hội đồng chấm khoá luận CT chuẩn: Phản biện", "Khóa luận", 0.563),
  c("huong_dan", "2.1c", "Hội đồng chấm khoá luận CT chuẩn: Uỷ viên thư ký", "Khóa luận", 0.563),
  c("huong_dan", "2.2a", "Hội đồng chấm khoá luận CT tiên tiến: Chủ tịch", "Khóa luận", 1.5),
  c("huong_dan", "2.2b", "Hội đồng chấm khoá luận CT tiên tiến: Phản biện", "Khóa luận", 1.125),
  c("huong_dan", "2.2c", "Hội đồng chấm khoá luận CT tiên tiến: Uỷ viên thư ký", "Khóa luận", 1.125),
  c("huong_dan", "2.3a", "Hội đồng chấm khoá luận CT quốc tế: Chủ tịch", "Khóa luận", 2.25),
  c("huong_dan", "2.3b", "Hội đồng chấm khoá luận CT quốc tế: Phản biện", "Khóa luận", 1.69),
  c("huong_dan", "2.3c", "Hội đồng chấm khoá luận CT quốc tế: Uỷ viên thư ký", "Khóa luận", 1.69),
  c("huong_dan", "3.1", "Hướng dẫn luận văn thạc sĩ bằng tiếng Việt", "Luận văn", 25),
  c("huong_dan", "3.2a", "Hội đồng bảo vệ đề cương luận văn thạc sĩ: Chủ tịch", "Luận văn", 1.875),
  c("huong_dan", "3.2b", "Hội đồng bảo vệ đề cương luận văn thạc sĩ: Phản biện", "Luận văn", 1.625),
  c("huong_dan", "3.2c", "Hội đồng bảo vệ đề cương luận văn thạc sĩ: Uỷ viên thư ký", "Luận văn", 1.625),
  c("huong_dan", "3.3a", "Hội đồng bảo vệ luận văn thạc sĩ: Chủ tịch", "Luận văn", 6.25),
  c("huong_dan", "3.3b", "Hội đồng bảo vệ luận văn thạc sĩ: Phản biện 1, 2", "Luận văn", 5),
  c("huong_dan", "3.3c", "Hội đồng bảo vệ luận văn thạc sĩ: Uỷ viên", "Luận văn", 4.375),
  c("huong_dan", "3.3d", "Hội đồng bảo vệ luận văn thạc sĩ: Uỷ viên thư ký", "Luận văn", 4.375),
  c("huong_dan", "4.1a", "Biên soạn đề cương học phần mới (tiếng Việt): bậc đại học", "Đề cương", 1.875),
  c("huong_dan", "4.1b", "Biên soạn đề cương học phần mới (tiếng Việt): bậc thạc sĩ", "Đề cương", 3.75),
  c("huong_dan", "4.1c", "Biên soạn đề cương học phần mới (tiếng Việt): bậc tiến sĩ", "Đề cương", 6.25),
  c("huong_dan", "4.2a", "Biên soạn đề cương học phần mới bằng tiếng Anh: bậc đại học", "Đề cương", 3.75),
  c("huong_dan", "4.2b", "Biên soạn đề cương học phần mới bằng tiếng Anh: bậc thạc sĩ", "Đề cương", 7.5),
  c("huong_dan", "4.2c", "Biên soạn đề cương học phần mới bằng tiếng Anh: bậc tiến sĩ", "Đề cương", 12.5),
  c("huong_dan", "4.3a", "Cập nhật đề cương môn học tiếng Việt", "Đề cương", 0.5),
  c("huong_dan", "4.3b", "Cập nhật đề cương môn học tiếng Anh", "Đề cương", 0.75),
  c("hanh_chinh", "1.1", "Soạn tài liệu tuyển sinh", "Tài liệu", 8),
  c("hanh_chinh", "1.2", "Tư vấn tuyển sinh, hướng nghiệp tại TP. Hồ Chí Minh", "Buổi", 4),
  c("hanh_chinh", "1.3", "Tư vấn tuyển sinh, hướng nghiệp ngoài TP. Hồ Chí Minh", "Ngày", 8),
  c("hanh_chinh", "2.1", "Họp chuyên môn, họp khoa", "Buổi", 4),
  c("hanh_chinh", "2.2", "Đi công tác, dự ký kết thoả thuận do Khoa / Trường tổ chức", "Buổi", 4),
  c("hanh_chinh", "2.3", "Tham dự sự kiện theo triệu tập của Trường, điều động của Khoa", "Buổi", 4),
  c("hanh_chinh", "2.4", "Tham dự hội thi (văn nghệ, hội thao)", "Buổi", 4),
  c("hanh_chinh", "3", "Dự giờ, nhận xét chuyên môn", "Buổi", 4),
  c("hanh_chinh", "4.1", "Giới thiệu thành công việc làm cho sinh viên tốt nghiệp", "Sinh viên", 5),
  c("hanh_chinh", "4.2", "Tham dự sự kiện dành cho sinh viên theo điều động của Khoa", "Buổi", 4),
  c("hanh_chinh", "4.3", "Làm việc với đoàn đánh giá ngoài, kiểm định CTĐT", "Buổi", 4),
  c("hanh_chinh", "5.1", "Viết bài, trả lời phỏng vấn báo về hoạt động chuyên môn của Khoa", "Bài (lần)", 20),
  c("hanh_chinh", "5.2", "Đón tiếp đoàn khách quốc tế giao lưu học thuật", "Buổi", 4),
  c("hanh_chinh", "6", "Tham gia kết nối doanh nghiệp", "Doanh nghiệp", 5),
  c("hanh_chinh", "7", "Hướng dẫn “Tuần sinh viên nhập học”", "Buổi", 4),
  c("hanh_chinh", "8", "Hội đồng giảng thử giảng viên mới, dự giờ", "Buổi", 4),
  c("hanh_chinh", "9", "Tổ chức hội nghị, hội thảo khoa học", "Buổi", 4),
  c("hanh_chinh", "10", "Tham vấn tâm lý, pháp luật (giờ thực tế)", "Giờ", null),
  c("hanh_chinh", "11", "Hoạt động cộng đồng (giờ thực tế)", "Giờ", null),
];
export const catalogOf = (section: Section) => CATALOG.filter((x) => x.section === section);

export type Declaration = { id: string; title: string; from_date: string; to_date: string; note: string | null; updated_at: string };
export type Line = {
  id: string; declaration_id: string; section: Section; code: string | null; content: string; unit: string | null;
  quantity: number | null; rate: number | null; hours: number; evidence_note: string | null; evidence_ids: string[]; position: number;
};
export type LineInput = Omit<Line, "id" | "declaration_id" | "position">;

/** Giờ của dòng: có số lượng và định mức thì nhân, không thì giờ nhập tay. Làm tròn 3 chữ số. */
export function lineHours(l: Pick<Line, "quantity" | "rate" | "hours">) {
  const h = l.quantity != null && l.rate != null ? l.quantity * l.rate : l.hours;
  return Math.round((Number(h) || 0) * 1000) / 1000;
}

export type Totals = { giang_day: number; nckh: number; nckh_chuan: number; huong_dan: number; hanh_chinh: number; hanh_chinh_chuan: number; tong: number };
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Tổng theo BM01: I + II/3 + III + IV/3 (giờ chuẩn). */
export function totals(lines: (Pick<Line, "section" | "hours"> & Partial<Pick<Line, "quantity" | "rate">>)[]): Totals {
  const sum = (s: Section) => lines.filter((l) => l.section === s).reduce((a, l) => a + lineHours({ quantity: l.quantity ?? null, rate: l.rate ?? null, hours: l.hours }), 0);
  const t = { giang_day: sum("giang_day"), nckh: sum("nckh"), huong_dan: sum("huong_dan"), hanh_chinh: sum("hanh_chinh") };
  return {
    giang_day: r2(t.giang_day), nckh: r2(t.nckh), nckh_chuan: r2(t.nckh / 3), huong_dan: r2(t.huong_dan),
    hanh_chinh: r2(t.hanh_chinh), hanh_chinh_chuan: r2(t.hanh_chinh / 3),
    tong: r2(t.giang_day + t.nckh / 3 + t.huong_dan + t.hanh_chinh / 3),
  };
}

/** Mục kê khai đoán theo loại minh chứng (người dùng đổi được). */
export function guessSection(cat: Category): Section {
  return cat === "xuat_ban" || cat === "toan_van" ? "nckh" : "hanh_chinh";
}

/** Dòng "Thông tin minh chứng" từ các minh chứng đã gắn (tên + ghi chú). */
export function evidenceText(list: Pick<Evidence, "title" | "note">[]) {
  return list.map((e) => (e.note?.trim() ? `${e.title} (${e.note.trim()})` : e.title)).join("; ").slice(0, 2000);
}

/** Minh chứng có ngày trong kỳ (hoặc chưa có ngày) mà chưa gắn vào dòng nào. */
export function unattached(evidence: Evidence[], lines: Pick<Line, "evidence_ids">[], d: Pick<Declaration, "from_date" | "to_date">) {
  const used = new Set(lines.flatMap((l) => l.evidence_ids));
  return evidence.filter((e) => !used.has(e.id) && inPeriod(e, d.from_date, d.to_date));
}

export const thisYearPeriod = (now = new Date()) => {
  const y = now.toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 4);
  return { title: `Kê khai năm ${y}`, from_date: `${y}-01-01`, to_date: `${y}-12-31` };
};

// ---------- Đọc / ghi ----------
export async function fetchDeclarations(): Promise<Declaration[]> {
  const { data, error } = await sb().from("declarations").select("id, title, from_date, to_date, note, updated_at").order("from_date", { ascending: false });
  if (error) throw error;
  return data as Declaration[];
}
export async function createDeclaration(p: Pick<Declaration, "title" | "from_date" | "to_date">): Promise<string> {
  const { data, error } = await sb().from("declarations").insert(p).select("id").single();
  if (error) throw error;
  return (data as { id: string }).id;
}
export async function updateDeclaration(id: string, p: Partial<Pick<Declaration, "title" | "from_date" | "to_date" | "note">>) {
  const { error } = await sb().from("declarations").update(p).eq("id", id);
  if (error) throw error;
}
export async function deleteDeclaration(id: string) {
  const { error } = await sb().from("declarations").delete().eq("id", id);
  if (error) throw error;
}
export async function fetchLines(declarationId: string): Promise<Line[]> {
  const { data, error } = await sb().from("declaration_lines").select("*").eq("declaration_id", declarationId).order("position").order("created_at");
  if (error) throw error;
  return (data as Line[]).map((l) => ({ ...l, quantity: l.quantity == null ? null : Number(l.quantity), rate: l.rate == null ? null : Number(l.rate), hours: Number(l.hours) }));
}
export async function addLine(declarationId: string, l: LineInput, position: number) {
  const { error } = await sb().from("declaration_lines").insert({ ...l, hours: lineHours(l), declaration_id: declarationId, position });
  if (error) throw error;
}
/** Thêm nhiều dòng một lần (tất cả hoặc không dòng nào). */
export async function addLines(declarationId: string, ls: LineInput[], start: number) {
  if (!ls.length) return;
  const { error } = await sb().from("declaration_lines").insert(ls.map((l, i) => ({ ...l, hours: lineHours(l), declaration_id: declarationId, position: start + i })));
  if (error) throw error;
}
export async function updateLine(id: string, l: LineInput) {
  const { error } = await sb().from("declaration_lines").update({ ...l, hours: lineHours(l) }).eq("id", id);
  if (error) throw error;
}
export async function deleteLine(id: string) {
  const { error } = await sb().from("declaration_lines").delete().eq("id", id);
  if (error) throw error;
}

/* ── Mục I: lấy lớp đã dạy trong kỳ ─────────────────────────────── */

export type TaughtClass = {
  id: string; section_code: string; label: string | null; school: string | null;
  course_code: string; course_name: string; students: number;
  /** Số tiết theo CTĐT (LT + TH); không có thì tín chỉ × 15; không có nữa thì null. */
  periods: number | null;
  start: string | null; end: string | null;
};

/** Lớp có giao với kỳ kê khai không. Thiếu ngày thì coi như có (để người dùng tự bỏ chọn). */
export function overlapsPeriod(c: Pick<TaughtClass, "start" | "end">, from: string, to: string) {
  if (c.start && c.start > to) return false;
  if (c.end && c.end < from) return false;
  return true;
}

/** Dòng mục I cho một lớp: số tiết × hệ số 1, người dùng sửa hệ số nếu lớp đông hay ngoài giờ. */
export function classLine(c: TaughtClass): LineInput {
  const where = [c.label, c.school].filter(Boolean).join(", ");
  return {
    section: "giang_day",
    code: c.course_code || null,
    content: `${c.course_name} — lớp ${c.section_code}${where ? ` (${where})` : ""}, sĩ số ${c.students}`,
    unit: "tiết",
    quantity: c.periods,
    rate: c.periods != null ? 1 : null,
    hours: 0,
    evidence_note: null,
    evidence_ids: [],
  };
}

/** Lớp đã có dòng trong bản kê khai (so theo mã lớp trong nội dung). */
export function alreadyListed(c: Pick<TaughtClass, "section_code">, lines: Pick<Line, "section" | "content">[]) {
  const code = c.section_code.toLowerCase();
  return lines.some((l) => l.section === "giang_day" && l.content.toLowerCase().includes(code));
}

type ClassRaw = {
  id: string; section_code: string; label: string | null; school: string | null; start_date: string | null; end_date: string | null;
  courses: { code: string; name: string; credits: number | null } | null;
  semesters: { teacher_id: string; start_date: string | null; end_date: string | null } | null;
  enrollments: { count: number }[];
};

export async function fetchTaughtClasses(uid: string, from: string, to: string): Promise<TaughtClass[]> {
  const { data, error } = await sb().from("classes")
    .select("id, section_code, label, school, start_date, end_date, courses(code, name, credits), semesters!inner(teacher_id, start_date, end_date), enrollments(count)")
    .eq("semesters.teacher_id", uid).order("section_code");
  if (error) throw error;
  const rows = (data ?? []) as unknown as ClassRaw[];
  const codes = [...new Set(rows.map((r) => r.courses?.code).filter(Boolean) as string[])];
  const hours = new Map<string, number>();
  if (codes.length) {
    const { data: pc } = await sb().from("program_courses").select("course_code, theory_hours, practice_hours").in("course_code", codes);
    for (const p of (pc ?? []) as { course_code: string | null; theory_hours: number | null; practice_hours: number | null }[]) {
      const h = (p.theory_hours ?? 0) + (p.practice_hours ?? 0);
      if (p.course_code && h > 0 && !hours.has(p.course_code.toUpperCase())) hours.set(p.course_code.toUpperCase(), h);
    }
  }
  return rows.map((r) => {
    const code = r.courses?.code ?? "";
    const credits = r.courses?.credits;
    return {
      id: r.id, section_code: r.section_code, label: r.label, school: r.school,
      course_code: code, course_name: r.courses?.name ?? "",
      students: r.enrollments[0]?.count ?? 0,
      periods: hours.get(code.toUpperCase()) ?? (credits ? credits * 15 : null),
      start: r.start_date ?? r.semesters?.start_date ?? null,
      end: r.end_date ?? r.semesters?.end_date ?? null,
    };
  }).filter((c) => overlapsPeriod(c, from, to));
}
