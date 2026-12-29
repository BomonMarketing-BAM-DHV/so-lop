// Chấm theo tiêu chí (rubric) cho bài tập (0047). Rubric lưu ở assignments.rubric, điểm từng tiêu chí ở
// submissions.rubric_marks. Điểm bài = tổng điểm tiêu chí × 10 / tổng điểm tối đa, ghi vào submissions.score
// như nhập tay, nên công thức điểm giữa kỳ / cuối kỳ không đổi.
import { roundHalfUp } from "./grading/compute";

export type Criterion = { id: string; name: string; max: number; desc?: string };
export type Level = { label: string; pct: number };
export type Rubric = { criteria: Criterion[]; levels: Level[]; comments?: string[]; show?: boolean };
export type Marks = Record<string, number>;

export const DEFAULT_LEVELS: Level[] = [
  { label: "Xuất sắc", pct: 100 },
  { label: "Tốt", pct: 85 },
  { label: "Khá", pct: 70 },
  { label: "Đạt", pct: 50 },
  { label: "Chưa đạt", pct: 25 },
  { label: "Không làm", pct: 0 },
];

let seq = 0;
export const newId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

const crit = (name: string, max: number, desc = ""): Criterion => ({ id: newId(), name, max, ...(desc ? { desc } : {}) });

/** Mẫu gợi ý để thầy sửa theo đề cương; không phải rubric chính thức của trường. */
export const PRESETS: { key: string; label: string; make: () => Rubric }[] = [
  {
    key: "tieu-luan",
    label: "Tiểu luận / báo cáo (thang 10)",
    make: () => ({
      levels: DEFAULT_LEVELS,
      criteria: [
        crit("Nội dung đúng yêu cầu, đủ ý", 4, "Bám đề, đủ các phần, kiến thức chính xác"),
        crit("Phân tích, lập luận, liên hệ thực tế", 3, "Có số liệu, ví dụ thực tế, lập luận chặt"),
        crit("Hình thức trình bày", 2, "Bố cục, chính tả, định dạng theo quy định"),
        crit("Tài liệu tham khảo, trích dẫn", 1, "Trích dẫn đúng chuẩn, nguồn tin cậy"),
      ],
      comments: ["Bài làm tốt, bám sát yêu cầu.", "Cần thêm số liệu và ví dụ thực tế.", "Phần phân tích còn mỏng.", "Trình bày cần chỉnh lại theo quy định.", "Thiếu trích dẫn nguồn tham khảo."],
      show: true,
    }),
  },
  {
    key: "thuyet-trinh",
    label: "Thuyết trình nhóm (thang 10)",
    make: () => ({
      levels: DEFAULT_LEVELS,
      criteria: [
        crit("Nội dung", 4, "Đúng chủ đề, có chiều sâu, có ví dụ"),
        crit("Kỹ năng trình bày", 3, "Rõ ràng, tự tin, đúng giờ, tương tác"),
        crit("Slide / hình ảnh", 2, "Dễ nhìn, ít chữ, minh hoạ tốt"),
        crit("Trả lời câu hỏi", 1, "Hiểu vấn đề, trả lời đúng trọng tâm"),
      ],
      comments: ["Nhóm trình bày tự tin, đúng giờ.", "Slide quá nhiều chữ.", "Cần phân công thành viên trình bày đều hơn.", "Trả lời câu hỏi chưa đúng trọng tâm."],
      show: true,
    }),
  },
  {
    key: "thuc-tap",
    label: "Báo cáo thực tập (thang 100)",
    make: () => ({
      levels: DEFAULT_LEVELS,
      criteria: [
        crit("Hình thức, bố cục theo quy định", 10),
        crit("Giới thiệu đơn vị thực tập", 15),
        crit("Cơ sở lý thuyết", 15),
        crit("Phân tích thực trạng", 30),
        crit("Nhận xét, đề xuất giải pháp", 20),
        crit("Thái độ, nhật ký thực tập", 10),
      ],
      comments: ["Phân tích thực trạng có số liệu rõ ràng.", "Giải pháp cần gắn với thực trạng đã phân tích.", "Cần chỉnh định dạng theo mẫu của khoa."],
      show: false,
    }),
  },
];

export const totalMax = (r: Rubric) => r.criteria.reduce((a, c) => a + (Number(c.max) || 0), 0);
export const totalMarks = (r: Rubric, m: Marks) => r.criteria.reduce((a, c) => a + (Number.isFinite(m[c.id]) ? m[c.id] : 0), 0);
/** Đã chấm đủ mọi tiêu chí. */
export const complete = (r: Rubric, m: Marks) => r.criteria.every((c) => Number.isFinite(m[c.id]));

/** Điểm thang 10 (2 chữ số, nửa lên). Chưa chấm tiêu chí nào → null. */
export function rubricScore(r: Rubric, m: Marks): number | null {
  const max = totalMax(r);
  if (max <= 0 || !r.criteria.some((c) => Number.isFinite(m[c.id]))) return null;
  return roundHalfUp(Math.min(10, (totalMarks(r, m) * 10) / max), 2);
}

/** Điểm của một mức cho một tiêu chí, làm tròn 0,25 (thang 10) hoặc 0,5 (thang lớn hơn) để dễ đọc. */
export function levelPoints(c: Criterion, pct: number) {
  const step = c.max > 10 ? 0.5 : 0.25;
  return Math.round(((c.max * pct) / 100) / step) * step;
}

/** Mức đang khớp với điểm đã chấm (để tô nút). */
export function matchedLevel(r: Rubric, c: Criterion, v: number | undefined) {
  if (v == null) return -1;
  return r.levels.findIndex((l) => levelPoints(c, l.pct) === v);
}

/** Chuẩn hoá dữ liệu đọc từ database (thiếu / sai kiểu thì bỏ). Không hợp lệ → null. */
export function parseRubric(x: unknown): Rubric | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const criteria = Array.isArray(o.criteria)
    ? (o.criteria as Record<string, unknown>[])
        .filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && Number(c.max) > 0)
        .map((c) => ({ id: c.id as string, name: c.name as string, max: Number(c.max), ...(typeof c.desc === "string" && c.desc ? { desc: c.desc } : {}) }))
    : [];
  if (!criteria.length) return null;
  const levels = Array.isArray(o.levels)
    ? (o.levels as Record<string, unknown>[])
        .filter((l) => l && typeof l.label === "string" && Number.isFinite(Number(l.pct)))
        .map((l) => ({ label: l.label as string, pct: Math.max(0, Math.min(100, Number(l.pct))) }))
    : [];
  const comments = Array.isArray(o.comments) ? (o.comments as unknown[]).filter((s): s is string => typeof s === "string" && !!s.trim()) : [];
  return { criteria, levels: levels.length ? levels : DEFAULT_LEVELS, comments, show: o.show === true };
}

export function parseMarks(x: unknown): Marks {
  const out: Marks = {};
  if (x && typeof x === "object" && !Array.isArray(x))
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      const n = Number(v);
      if (v != null && v !== "" && Number.isFinite(n)) out[k] = n;
    }
  return out;
}

/** Kiểm tra trước khi lưu. Trả lỗi tiếng Việt hoặc "". */
export function validateRubric(r: Rubric): string {
  if (!r.criteria.length) return "Cần ít nhất 1 tiêu chí.";
  if (r.criteria.length > 20) return "Tối đa 20 tiêu chí.";
  for (const c of r.criteria) {
    if (!c.name.trim()) return "Có tiêu chí chưa có tên.";
    if (!(c.max > 0) || c.max > 100) return `Điểm tối đa của "${c.name}" phải từ trên 0 đến 100.`;
  }
  if (!r.levels.length) return "Cần ít nhất 1 mức chấm.";
  if (r.levels.some((l) => !l.label.trim() || !(l.pct >= 0 && l.pct <= 100))) return "Mỗi mức cần tên và tỉ lệ từ 0 đến 100%.";
  return "";
}

/** Gọn trước khi lưu: bỏ khoảng trắng thừa, bỏ nhận xét trống. */
export function cleanRubric(r: Rubric): Rubric {
  return {
    criteria: r.criteria.map((c) => ({ id: c.id, name: c.name.trim(), max: Number(c.max), ...(c.desc?.trim() ? { desc: c.desc.trim() } : {}) })),
    levels: r.levels.map((l) => ({ label: l.label.trim(), pct: Number(l.pct) })),
    comments: (r.comments ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 30),
    show: !!r.show,
  };
}

/** Chèn một câu nhận xét mẫu vào nhận xét đang có (không lặp lại câu đã có). */
export function addComment(cur: string, s: string) {
  const t = cur.trim();
  if (!t) return s;
  if (t.includes(s)) return t;
  return `${t}${/[.!?…]$/.test(t) ? " " : ". "}${s}`;
}
