// Kiểu dữ liệu + nhãn tiếng Việt cho không gian Bộ môn (migration 0010).
import { safeFileName } from "./upload";

export type DeptRole = "head" | "member";
export type Department = {
  id: string;
  name: string;
  school: string | null;
  description: string | null;
  my_role: DeptRole | null; // null: quản trị xem bộ môn mình không là thành viên
  my_title: string | null;
  members: number;
};
export type Member = { user_id: string; full_name: string | null; email: string | null; role: DeptRole; title: string | null; joined_at: string; active: boolean; share_schedule?: boolean };

export type TaskStatus = "todo" | "doing" | "review" | "done";
export type Priority = "normal" | "high" | "urgent";
export type CatColor = "cyan" | "violet" | "emerald" | "amber" | "rose" | "fuchsia" | "sky" | "lime";
/** Nhóm việc bộ môn; từ 0026 có mục con (parent_id) và ẩn được (hidden). */
export type Category = { id: string; department_id: string; name: string; color: CatColor; sort_order: number; parent_id: string | null; hidden?: boolean };
export type CheckItem = { id: string; text: string; done: boolean };
export type Task = {
  id: string;
  department_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  category_id: string | null;
  due_at: string | null;
  checklist: CheckItem[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  assignees: string[];
  /** Việc sinh từ kế hoạch học kỳ (0012) */
  term_id?: string | null;
  milestone_id?: string | null;
  offering_id?: string | null;
  section_id?: string | null;
};
export type Comment = { id: string; task_id: string; user_id: string | null; body: string; created_at: string };

export type EventKind = "meeting" | "event" | "deadline" | "other";
export type DeptEvent = {
  id: string;
  department_id: string;
  title: string;
  kind: EventKind;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  description: string | null;
  participants: string[] | null;
  created_by: string | null;
};

export type Folder = { id: string; department_id: string; parent_id: string | null; name: string; created_by: string | null; created_at: string };
export type Doc = {
  id: string;
  department_id: string;
  folder_id: string | null;
  task_id: string | null;
  kind: "file" | "link";
  title: string;
  description: string | null;
  url: string | null;
  storage_path: string | null;
  /** nơi lưu file: Supabase Storage (cũ) hoặc Cloudflare R2 */
  storage?: "supabase" | "r2";
  size_bytes: number | null;
  mime: string | null;
  created_by: string | null;
  created_at: string;
};

export const STATUS: { v: TaskStatus; label: string; tone: "slate" | "cyan" | "amber" | "emerald" }[] = [
  { v: "todo", label: "Chưa làm", tone: "slate" },
  { v: "doing", label: "Đang thực hiện", tone: "cyan" },
  { v: "review", label: "Chờ duyệt", tone: "amber" },
  { v: "done", label: "Hoàn thành", tone: "emerald" },
];
export const STATUS_LABEL = Object.fromEntries(STATUS.map((s) => [s.v, s.label])) as Record<TaskStatus, string>;

export const PRIORITY: { v: Priority; label: string; tone: "slate" | "cyan" | "amber" | "rose" }[] = [
  { v: "normal", label: "Bình thường", tone: "slate" },
  { v: "high", label: "Cao", tone: "amber" },
  { v: "urgent", label: "Khẩn cấp", tone: "rose" },
];
export const PRIORITY_RANK: Record<Priority, number> = { urgent: 0, high: 1, normal: 2 };

/** Màu Holo Badge của danh mục công việc. */
export const CAT_COLORS: Record<CatColor, { label: string; cls: string; dot: string }> = {
  cyan: { label: "Xanh ngọc", cls: "bg-cyan-400/10 text-cyan-200 ring-cyan-300/40 shadow-[0_0_10px_rgba(34,211,238,0.25)]", dot: "bg-cyan-400" },
  violet: { label: "Tím", cls: "bg-violet-400/10 text-violet-200 ring-violet-300/40 shadow-[0_0_10px_rgba(167,139,250,0.25)]", dot: "bg-violet-400" },
  emerald: { label: "Xanh lá", cls: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/40 shadow-[0_0_10px_rgba(52,211,153,0.25)]", dot: "bg-emerald-400" },
  amber: { label: "Vàng cam", cls: "bg-amber-400/10 text-amber-200 ring-amber-300/40 shadow-[0_0_10px_rgba(251,191,36,0.25)]", dot: "bg-amber-400" },
  rose: { label: "Hồng đỏ", cls: "bg-rose-400/10 text-rose-200 ring-rose-300/40 shadow-[0_0_10px_rgba(251,113,133,0.25)]", dot: "bg-rose-400" },
  fuchsia: { label: "Hồng tím", cls: "bg-fuchsia-400/10 text-fuchsia-200 ring-fuchsia-300/40 shadow-[0_0_10px_rgba(232,121,249,0.25)]", dot: "bg-fuchsia-400" },
  sky: { label: "Xanh trời", cls: "bg-sky-400/10 text-sky-200 ring-sky-300/40 shadow-[0_0_10px_rgba(56,189,248,0.25)]", dot: "bg-sky-400" },
  lime: { label: "Xanh chanh", cls: "bg-lime-400/10 text-lime-200 ring-lime-300/40 shadow-[0_0_10px_rgba(163,230,53,0.25)]", dot: "bg-lime-400" },
};

export const EVENT_KIND: Record<EventKind, { label: string; cls: string }> = {
  meeting: { label: "Họp", cls: "border-violet-300/30 bg-violet-400/[0.10] text-violet-100" },
  event: { label: "Sự kiện", cls: "border-fuchsia-300/30 bg-fuchsia-400/[0.10] text-fuchsia-100" },
  deadline: { label: "Hạn nộp", cls: "border-amber-300/30 bg-amber-400/[0.10] text-amber-100" },
  other: { label: "Khác", cls: "border-white/20 bg-white/[0.06] text-slate-100" },
};

/** Tên hiển thị: họ tên, không có thì phần trước @ của email. */
export function displayName(m: Pick<Member, "full_name" | "email"> | undefined | null) {
  if (!m) return "Thành viên cũ";
  return m.full_name?.trim() || m.email?.split("@")[0] || "Giảng viên";
}

/** Chữ viết tắt cho avatar: "Lê Nguyễn Trung Kiên" → "TK". */
export function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
  return (w[w.length - 2][0] + w[w.length - 1][0]).toUpperCase();
}

/** Ngày giờ VN của một thời điểm: ["2026-12-20", "17:00"]. */
export function vnParts(ts: string): [string, string] {
  const s = new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  return [s.slice(0, 10), s.slice(11, 16)];
}

/** Hạn chót so với bây giờ: quá hạn / hôm nay / còn n ngày; kèm "17:00 20/12". */
export function dueState(due: string | null, done: boolean, now = Date.now()): { text: string; tone: "rose" | "amber" | "slate" } | null {
  if (!due) return null;
  const [day, hm] = vnParts(due);
  const [today] = vnParts(new Date(now).toISOString());
  const label = `${hm} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
  if (done) return { text: label, tone: "slate" };
  const dd = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (Date.parse(due) < now) return { text: `Quá hạn · ${label}`, tone: "rose" };
  if (dd === 0) return { text: `Hôm nay · ${hm}`, tone: "amber" };
  if (dd <= 3) return { text: `Còn ${dd} ngày · ${label}`, tone: "amber" };
  return { text: label, tone: "slate" };
}

/** Sắp xếp việc: chưa xong trước, rồi hạn gần nhất, rồi ưu tiên cao. */
export function sortTasks(a: Task, b: Task) {
  return (
    Number(a.status === "done") - Number(b.status === "done") ||
    (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999") ||
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    b.created_at.localeCompare(a.created_at)
  );
}

/** Đường dẫn file trong bucket "department": <department_id>/<ngẫu nhiên>_<tên file>. */
export function deptFilePath(deptId: string, fileName: string, rand = crypto.randomUUID().slice(0, 8)) {
  return `${deptId}/${rand}_${safeFileName(fileName)}`;
}

export const DEPT_MAX_MB = 50;

/** Chuẩn hoá link người dùng dán: thêm https:// nếu thiếu; không phải http(s) thì trả "". */
export function normalizeUrl(raw: string) {
  const v = raw.trim();
  if (!v) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

/** Việc đã quá hạn (chưa xong và hạn đã qua). */
export const isOverdue = (t: Pick<Task, "status" | "due_at">, now = Date.now()) => t.status !== "done" && !!t.due_at && Date.parse(t.due_at) < now;

// ===== Học kỳ của bộ môn: phân công giảng dạy + đầu việc (0012) =====
export type Term = { id: string; department_id: string; name: string; start_date: string | null; end_date: string | null; is_current: boolean; created_at: string; school?: string | null };
export type Offering = { id: string; term_id: string; course_code: string | null; course_name: string; credits: number | null; coordinator_id: string | null; note: string | null; created_at: string };
export type Section = { id: string; offering_id: string; section_code: string; lecturer_id: string | null; lecturer_name: string | null; students: number | null; note: string | null; created_at: string;
  exam_date?: string | null; exam_form?: string | null; grade_due_override?: string | null;
  schedule?: { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }[] | null;
  start_date?: string | null; end_date?: string | null };
export type MilestoneScope = "term" | "course" | "section";
export type Milestone = { id: string; term_id: string; title: string; scope: MilestoneScope; checklist: string[]; due_at: string | null; sort_order: number };

export const SCOPE_LABEL: Record<MilestoneScope, string> = {
  term: "Cả bộ môn (1 việc)",
  course: "Mỗi môn (1 việc / môn)",
  section: "Mỗi lớp (1 việc / lớp)",
};

/** "MAR421 · Truyền thông marketing tích hợp" */
export const courseLabel = (o: Pick<Offering, "course_code" | "course_name">) => (o.course_code ? `${o.course_code} · ${o.course_name}` : o.course_name);

/** Khoá ô trong bảng tiến độ: đầu việc × (bộ môn | môn | lớp). */
export const cellKey = (milestoneId: string, offeringId?: string | null, sectionId?: string | null) => `${milestoneId}|${offeringId ?? ""}|${sectionId ?? ""}`;

/** Tiến độ 1 việc: "✓", "2/4" (checklist), hoặc trạng thái. */
export function taskProgress(t: Pick<Task, "status" | "checklist">): { done: boolean; text: string } {
  if (t.status === "done") return { done: true, text: "Xong" };
  if (t.checklist.length) return { done: false, text: `${t.checklist.filter((c) => c.done).length}/${t.checklist.length}` };
  return { done: false, text: STATUS_LABEL[t.status] };
}

/** Đếm số lớp / môn mỗi giảng viên dạy trong học kỳ. */
export function workload(sections: Pick<Section, "offering_id" | "lecturer_id">[]): Map<string, { sections: number; courses: number }> {
  const m = new Map<string, { sections: number; courses: Set<string> }>();
  for (const s of sections) {
    if (!s.lecturer_id) continue;
    const x = m.get(s.lecturer_id) ?? { sections: 0, courses: new Set<string>() };
    x.sections++;
    x.courses.add(s.offering_id);
    m.set(s.lecturer_id, x);
  }
  return new Map([...m].map(([k, v]) => [k, { sections: v.sections, courses: v.courses.size }]));
}
