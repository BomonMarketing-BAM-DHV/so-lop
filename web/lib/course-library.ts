// Thư viện học phần (0045, 0046): thư mục môn chứa slide, tài liệu theo buổi và bài tập mẫu; lớp nào dạy môn đó thì tích chọn thư mục.
// Phần không phụ thuộc trình duyệt (để kiểm thử): đường dẫn file, nhận buổi từ tên file, hạn nộp mặc định.
import { safeFileName } from "./upload";
import type { Store } from "./files";

export type MaterialKind = "slide" | "tai_lieu" | "bai_tap";
export type LibFile = { path: string; name: string; size: number; type?: string; store?: Store };
export type MaterialTemplate = {
  kind?: "individual" | "group_mid" | "group_final";
  mode?: "file" | "form" | "offline";
  is_graded?: boolean;
  /** Hạn nộp mặc định: đầu buổi này (thường là buổi kế tiếp). */
  due_session?: number | null;
};
export type Folder = { id: string; code: string | null; name: string; school: string | null; session_count: number; note: string | null };
export const FOLDER_COLS = "id, code, name, school, session_count, note";

export type Material = {
  id: string;
  folder_id: string;
  kind: MaterialKind;
  session_no: number | null;
  title: string;
  description: string | null;
  files: LibFile[];
  url: string | null;
  visible: boolean;
  template: MaterialTemplate;
  position: number;
};

export const MATERIAL_COLS = "id, folder_id, kind, session_no, title, description, files, url, visible, template, position";
export const KIND_NAME: Record<MaterialKind, string> = { slide: "Slide", tai_lieu: "Tài liệu", bai_tap: "Bài tập mẫu" };

/** hp/<id thư mục môn>/<ngẫu nhiên>_<tên file> (0046; luật quyền ở course_file_can_read / write). */
export function courseFilePath(folderId: string, fileName: string, rand = Math.random().toString(36).slice(2, 10)) {
  return `hp/${folderId}/${rand}_${safeFileName(fileName)}`;
}

/** Bucket Supabase dự phòng khi không qua R2: file thư viện ở `course-library`, file đề riêng của lớp ở `assignment-files`. */
export function attachmentBucket(path: string): "course-library" | "assignment-files" {
  return path.startsWith("hp/") ? "course-library" : "assignment-files";
}

/** "Buổi 03 - …", "buoi_3", "B3 - …", "Session 3" → 3. Không nhận ra → null. */
export function sessionFromName(name: string): number | null {
  const s = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const m = s.match(/(?:^|[^a-z])(?:buoi|session|tuan|b)[\s._-]*0*(\d{1,2})(?!\d)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 60 ? n : null;
}

/** Tên hiển thị từ tên file: bỏ đuôi, đổi gạch dưới thành khoảng trắng. */
export function titleFromName(name: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name).replace(/_+/g, " ").replace(/\s+/g, " ").trim() || name;
}

type Sess = { no: number; date: string | null; start_time?: string | null };
type Sched = { weekday: number; start_time: string | null };

/**
 * Hạn nộp mặc định của bài mẫu ở một lớp: giờ bắt đầu buổi `due_session` (giờ riêng của buổi, không có thì giờ lịch
 * cố định cùng thứ, không có nữa thì 07:00), giờ Việt Nam. Buổi chưa có ngày → null (để trống hạn).
 */
export function defaultDueAt(dueSession: number | null | undefined, sessions: Sess[], schedules: Sched[]): string | null {
  if (!dueSession) return null;
  const s = sessions.find((x) => x.no === dueSession);
  if (!s?.date) return null;
  const wd = new Date(`${s.date}T12:00:00+07:00`).getUTCDay();
  const t = (s.start_time || schedules.find((c) => c.weekday === wd)?.start_time || schedules[0]?.start_time || "07:00").slice(0, 5);
  return new Date(`${s.date}T${t}:00+07:00`).toISOString();
}

/** Ghép file slide thả vào với buổi: buổi đã có slide chưa có file thì gắn vào đó, còn lại tạo dòng mới. */
export function planSlideUploads<F extends { name: string }>(files: F[], existing: Pick<Material, "id" | "kind" | "session_no" | "files">[]) {
  const used = new Set<string>();
  return files.map((file) => {
    // 25/12/2026: PDF cùng tên với slide / tài liệu đã có → gắn thêm vào đúng mục đó làm bản xem nhanh (xem pairFiles).
    if (isPdf(file.name)) {
      const b = baseOf(file.name);
      const host = existing.find((m) => m.files.some((f) => !isPdf(f.name) && baseOf(f.name) === b) && !m.files.some((f) => isPdf(f.name) && baseOf(f.name) === b));
      if (host) return { file, session_no: host.session_no, material_id: host.id, append: true, title: titleFromName(file.name) };
    }
    const no = sessionFromName(file.name);
    const target = no == null ? undefined : existing.find((m) => m.kind === "slide" && m.session_no === no && m.files.length === 0 && !used.has(m.id));
    if (target) used.add(target.id);
    return { file, session_no: no, material_id: target?.id ?? null, append: false, title: titleFromName(file.name) };
  });
}

/**
 * 25/12/2026 (thầy hỏi "mỗi lần click vào phải tải về hả? nặng quá không?"): PowerPoint / Word bấm vào là máy tải về.
 * Kèm bản PDF cùng tên (vd "Buổi 01 - ….pptx" + "Buổi 01 - ….pdf") thì PDF thành bản xem nhanh: bấm tên là mở xem
 * ngay trên trình duyệt, bản gốc chỉ tải khi bấm "Tải bản gốc". PDF đó không hiện thành dòng riêng.
 */
export type FileEntry = { file: LibFile; preview: LibFile | null };
function baseOf(n: string) { return n.trim().replace(/\.[^.]+$/, "").replace(/\s*\((bản )?xem nhanh\)\s*$/i, "").toLowerCase(); }
function isPdf(n: string) { return /\.pdf$/i.test(n.trim()); }
export function pairFiles(files: LibFile[]): FileEntry[] {
  const pdfs = new Map<string, LibFile>();
  for (const f of files) if (isPdf(f.name) && !pdfs.has(baseOf(f.name))) pdfs.set(baseOf(f.name), f);
  const used = new Set<string>();
  for (const f of files) if (!isPdf(f.name)) { const p = pdfs.get(baseOf(f.name)); if (p) used.add(p.path); }
  // PDF không đi kèm file gốc nào thì vẫn là một dòng bình thường (giữ thứ tự ban đầu).
  return files.flatMap((f) => (isPdf(f.name)
    ? (used.has(f.path) ? [] : [{ file: f, preview: null }])
    : [{ file: f, preview: pdfs.get(baseOf(f.name)) ?? null }]));
}
