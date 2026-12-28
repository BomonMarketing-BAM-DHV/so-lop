// Tiến trình học kỳ của từng lớp (rà soát 11/12): các bước đầu kỳ (tính từ dữ liệu sẵn có)
// và kết thúc học kỳ (giảng viên tự đánh dấu, lưu ở classes.closeout, 0018).
import { sb } from "./supabase/client";

export type ProgressData = {
  id: string;
  section_code: string;
  course_name: string;
  schedules: number;
  students: number;
  sessions: number;
  topics: number;
  assignments: number;
  posts: number;
  portalOpen: boolean;
  exam_date: string | null;
  dept_section_id: string | null;
  closeout: Record<string, string>;
};

export type StartStep = { k: string; label: string; tab: string; done: (d: ProgressData) => boolean; detail: (d: ProgressData) => string; optional?: boolean };

export const START_STEPS: StartStep[] = [
  { k: "lich", label: "Lịch học cố định", tab: "cai-dat", done: (d) => d.schedules > 0, detail: (d) => (d.schedules ? "Đã có lịch, các buổi đã xếp ngày" : "Thứ, tiết / giờ, phòng, ngày bắt đầu") },
  { k: "sv", label: "Danh sách sinh viên", tab: "sv", done: (d) => d.students > 0, detail: (d) => (d.students ? `${d.students} sinh viên` : "Nhập từ Excel, hoặc ảnh chụp / PDF (AI)") },
  { k: "noi-dung", label: "Nội dung các buổi (đề cương)", tab: "buoi", done: (d) => d.topics > 0, detail: (d) => (d.topics ? `${d.topics}/${d.sessions} buổi có nội dung` : "Dán đề cương, AI chia nội dung từng buổi") },
  { k: "bai-tap", label: "Bài tập / bài kiểm tra", tab: "bai-tap", optional: true, done: (d) => d.assignments > 0, detail: (d) => (d.assignments ? `${d.assignments} bài` : "Tuỳ chọn") },
  { k: "thi", label: "Ngày thi & hình thức thi", tab: "cai-dat", done: (d) => !!d.exam_date, detail: (d) => (d.exam_date ? "Đã có, app tự tính hạn nộp điểm" : "Để app tính hạn nộp điểm và nhắc") },
  { k: "cong", label: "Mở Cổng sinh viên", tab: "cai-dat", done: (d) => d.portalOpen, detail: (d) => (d.portalOpen ? "Sinh viên đã vào được" : "Sinh viên xem lịch, bảng tin, nộp bài") },
  { k: "tin", label: "Thông báo mở lớp", tab: "bang-tin", done: (d) => d.posts > 0, detail: (d) => (d.posts ? `${d.posts} tin trên bảng tin` : "Đăng bảng tin + chép gửi nhóm Zalo") },
];

export type CloseStep = { k: "gk" | "he_thong" | "de_thi" | "cham_thi" | "ck"; label: string; hint: string };

/** Thứ tự theo thầy (11/12): bảng điểm GK + sổ lên lớp → nhập điểm hệ thống trường → nộp đề thi; sau thi: chấm bài → nộp điểm CK. */
export const CLOSE_STEPS: CloseStep[] = [
  { k: "gk", label: "Nộp bảng điểm quá trình + sổ lên lớp", hint: "Xuất phiếu điểm và sổ lên lớp (điểm danh, điểm, nhóm…) bên dưới, in / ký rồi nộp văn phòng khoa." },
  { k: "he_thong", label: "Nhập điểm lên hệ thống của trường", hint: "Mở phiếu điểm đã xuất, nhập điểm quá trình vào hệ thống đào tạo của trường." },
  { k: "de_thi", label: "Nộp đề thi", hint: "Đề thi, đáp án, biên bản, phiếu thẩm định." },
  { k: "cham_thi", label: "Chấm bài thi", hint: "Sau ngày thi." },
  { k: "ck", label: "Nộp điểm cuối kỳ", hint: "Trước hạn nộp điểm của lớp." },
];

type Raw = {
  id: string; section_code: string; portal: Record<string, unknown> | null; exam_date: string | null; dept_section_id: string | null;
  closeout: Record<string, string> | null; courses: { name: string } | null;
  enrollments: { count: number }[]; class_schedules: { count: number }[]; class_posts: { count: number }[]; assignments: { count: number }[];
  sessions: { topic: string | null }[];
};

export async function fetchProgress(filter: { classId?: string; semesterId?: string }): Promise<ProgressData[]> {
  let q = sb().from("classes").select(
    "id, section_code, portal, exam_date, dept_section_id, closeout, courses(name), enrollments(count), class_schedules(count), class_posts(count), assignments(count), sessions(topic)",
  );
  if (filter.classId) q = q.eq("id", filter.classId);
  if (filter.semesterId) q = q.eq("semester_id", filter.semesterId);
  const { data, error } = await q.order("section_code");
  if (error) throw error;
  return ((data ?? []) as unknown as Raw[]).map((r) => ({
    id: r.id,
    section_code: r.section_code,
    course_name: r.courses?.name ?? "",
    schedules: r.class_schedules[0]?.count ?? 0,
    students: r.enrollments[0]?.count ?? 0,
    sessions: r.sessions.length,
    topics: r.sessions.filter((s) => s.topic?.trim()).length,
    assignments: r.assignments[0]?.count ?? 0,
    posts: r.class_posts[0]?.count ?? 0,
    portalOpen: r.portal?.open === true,
    exam_date: r.exam_date,
    dept_section_id: r.dept_section_id,
    closeout: r.closeout ?? {},
  }));
}

export async function markCloseout(classId: string, step: CloseStep["k"], done: boolean): Promise<Record<string, string>> {
  const { data, error } = await sb().rpc("class_closeout_mark", { p_class: classId, p_step: step, p_done: done });
  if (error) throw error;
  return (data ?? {}) as Record<string, string>;
}

export const startCount = (d: ProgressData) => START_STEPS.filter((s) => !s.optional && s.done(d)).length;
export const START_REQUIRED = START_STEPS.filter((s) => !s.optional).length;
export const closeCount = (d: ProgressData) => CLOSE_STEPS.filter((s) => d.closeout[s.k]).length;
