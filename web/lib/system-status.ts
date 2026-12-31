// Trang Quản trị → "Tình trạng hệ thống": file SQL nào đã chạy trên Supabase, khoá nào đã có trên Vercel.
// Chỉ đọc (select … limit 0 / gọi hàm chỉ đọc), không ghi gì. Không đọc dữ liệu sinh viên.
import { sb } from "./supabase/client";

export type SqlStep = { v: number; file: string; label: string; probe: () => PromiseLike<{ error: { message: string; code?: string } | null }> };

/** File chỉ đổi hàm / chính sách (không có bảng mới để dò): đọc số phiên bản app_schema_version(). */
const atLeast = (v: number) =>
  sb().rpc("app_schema_version").then(({ data, error }) =>
    error ? { error } : { error: typeof data === "number" && data >= v ? null : { message: `schema version ${data} does not exist`, code: "42883" } });

/** Các file SQL nâng cấp gần đây (supabase/nang-cap/), mỗi file dò bằng một bảng / cột / hàm nó tạo ra. */
export const SQL_STEPS: SqlStep[] = [
  { v: 16, file: "2026-12-11-dot-cai-tien.sql", label: "Hạn nộp điểm, lịch dạy chung, Hôm nay", probe: () => sb().from("grade_rules").select("id").limit(0) },
  { v: 17, file: "2026-12-11-ai-dau-ky.sql", label: "AI đầu kỳ: nội dung buổi, nhập phân công", probe: () => sb().from("sessions").select("topic").limit(0) },
  { v: 18, file: "2026-12-11-hoan-thien-dot-2.sql", label: "Bảng tin lớp, kết thúc học kỳ, nhắc khi tắt app", probe: () => sb().from("class_posts").select("id").limit(0) },
  { v: 19, file: "2026-12-14-lich-mail-tu-dong.sql", label: "Lịch tự đồng bộ, Việc của tôi, email → việc", probe: () => sb().from("my_items").select("id").limit(0) },
  { v: 20, file: "2026-12-14-email-tu-doc-lai.sql", label: "Email tự đọc lại khi Gemini quá tải", probe: () => sb().from("mail_items").select("attempts").limit(0) },
  { v: 21, file: "2026-12-14-hoi-dap.sql", label: "Hỏi đáp sinh viên cố vấn", probe: () => sb().from("qa_channels").select("id").limit(0) },
  { v: 22, file: "2026-12-14-an-toan-hieu-nang.sql", label: "Dọn cảnh báo an toàn / hiệu năng", probe: () => sb().rpc("app_schema_version") },
  { v: 23, file: "2026-12-14-viec-bao-cao.sql", label: "Loại việc, trạng thái, báo cáo tháng", probe: () => sb().from("my_item_types").select("id").limit(0) },
  { v: 24, file: "2026-12-15-rls-nhanh-hon.sql", label: "Chính sách bảo mật chạy nhanh hơn", probe: () => atLeast(24) },
  { v: 25, file: "2026-12-15-danh-muc-menu.sql", label: "Danh mục việc có mục con, menu riêng", probe: () => sb().from("user_prefs").select("user_id").limit(0) },
  { v: 26, file: "2026-12-15-dau-muc-nhieu-cap.sql", label: "Đầu mục nhiều cấp, mục riêng trong lớp", probe: () => sb().from("class_sections").select("id").limit(0) },
  { v: 27, file: "2026-12-17-kho-minh-chung.sql", label: "Kho minh chứng gắn với công việc", probe: () => sb().from("evidence").select("id").limit(0) },
  { v: 28, file: "2026-12-17-gan-the-minh-chung.sql", label: "Gắn thẻ người cùng làm vào minh chứng", probe: () => sb().from("evidence_tags").select("id").limit(0) },
  { v: 29, file: "2026-12-17-dot-ke-khai.sql", label: "Đợt kê khai cuối năm, tính giờ theo BM01", probe: () => sb().from("declarations").select("id").limit(0) },
  { v: 30, file: "2026-12-17-tong-hop-bo-mon.sql", label: "Tổng hợp minh chứng, kê khai cho trưởng bộ môn", probe: () => atLeast(30) },
  { v: 31, file: "2026-12-17-lich-xuat-them.sql", label: "Lịch xuất có Việc của tôi, ngày thi, hạn nộp điểm", probe: () => atLeast(31) },
  { v: 32, file: "2026-12-17-lich-bo-trung.sql", label: "Lịch xuất không lặp hạn nộp điểm", probe: () => atLeast(32) },
  { v: 33, file: "2026-12-17-nhac-viec-gui-lai.sql", label: "Nhắc việc gửi lỗi thì gửi lại", probe: () => atLeast(33) },
  { v: 34, file: "2026-12-18-widget.sql", label: "Widget màn hình chính (lịch, việc, thời tiết)", probe: () => sb().from("widget_keys").select("user_id").limit(0) },
  { v: 35, file: "2026-12-21-so-theo-doi-chuyen-lop.sql", label: "Sổ theo dõi buổi học tuỳ chỉnh, chuyển lớp", probe: () => sb().from("tracker_marks").select("col").limit(0) },
  { v: 36, file: "2026-12-21-tao-san-tai-khoan-sv.sql", label: "Tạo sẵn tài khoản Cổng sinh viên cho cả lớp", probe: () => atLeast(36) },
  { v: 37, file: "2026-12-22-day-thay.sql", label: "Dạy thay: nhờ đồng nghiệp dạy một vài buổi", probe: () => sb().from("session_substitutes").select("session_id").limit(0) },
  { v: 38, file: "2026-12-22-dinh-kem-bai-tap.sql", label: "File đề đính kèm bài tập", probe: () => sb().from("assignments").select("attachments").limit(0) },
  { v: 39, file: "2026-12-24-tu-chon-nhom.sql", label: "Sinh viên tự chọn nhóm ở Cổng sinh viên", probe: () => atLeast(39) },
  { v: 41, file: "2026-12-24-hoc-ghep.sql", label: "Sinh viên học ghép giữa hai lớp", probe: () => sb().from("enrollments").select("host_enrollment_id").limit(0) },
  { v: 42, file: "2026-12-24-sv-ghi-de-tai.sql", label: "Nhóm sinh viên tự ghi tên đề tài", probe: () => sb().rpc("set_my_group_topic", { p_class: "00000000-0000-0000-0000-000000000000", p_kind: "TT", p_topic: null }).then((r) => (r.error && /Could not find|PGRST202/.test(r.error.message + (r.error.code ?? "")) ? r : { data: null, error: null })) },
  { v: 43, file: "2026-12-24-lich-nghi-bu.sql", label: "Lịch nghỉ / bù: buổi nghỉ trên Thời khoá biểu, sửa, huỷ", probe: () => sb().from("session_moves").select("id").limit(0) },
  { v: 45, file: "2026-12-25-thu-vien-hoc-phan.sql", label: "Thư viện học phần: slide, tài liệu, bài tập mẫu theo môn", probe: () => sb().from("course_materials").select("id").limit(0) },
  { v: 46, file: "2026-12-25-thu-muc-mon.sql", label: "Thư mục môn, lớp tích chọn thư mục học liệu", probe: () => sb().from("library_folders").select("id").limit(0) },
  { v: 47, file: "2026-12-26-cham-rubric.sql", label: "Chấm theo tiêu chí (rubric), chấm lần lượt từng bài", probe: () => sb().from("assignments").select("rubric").limit(0) },
  { v: 48, file: "2026-12-27-viec-lap-lai.sql", label: "Việc lặp lại (hằng ngày / tuần / tháng) trong Việc của tôi", probe: () => sb().from("my_items").select("repeat").limit(0) },
  { v: 49, file: "2026-12-27-chi-tieu.sql", label: "Chỉ tiêu cho danh mục việc (vd 8 hội thảo NCS)", probe: () => sb().from("my_item_types").select("target").limit(0) },
  { v: 50, file: "2026-12-28-muc-tham-gia.sql", label: "Hoạt động không cần nộp bài, chấm mức tham gia", probe: () => sb().from("assignments").select("participation").limit(0) },
  { v: 51, file: "2026-12-28-nhom-tu-khop-si-so.sql", label: "Tự chọn nhóm: tối đa mỗi nhóm tự khớp sĩ số", probe: () => atLeast(51) },
  { v: 52, file: "2026-12-29-co-cau-danh-gia.sql", label: "Cơ cấu đánh giá theo ĐCCT ở thẻ Thi & hạn nộp điểm", probe: () => sb().from("classes").select("exam_note").limit(0) },
  { v: 53, file: "2026-12-29-sv-khong-xem-hoc-lieu.sql", label: "Sinh viên không xem học liệu môn (chỉ xem chủ đề thuyết trình)", probe: () => atLeast(53) },
  { v: 54, file: "2026-12-29-nhom-cham-cheo.sql", label: "Các nhóm nhận xét và chấm điểm nhóm thuyết trình", probe: () => atLeast(54) },
  { v: 55, file: "2026-12-29-tuong-tac.sql", label: "Tương tác trên lớp kiểu Mentimeter (bình chọn, câu đố, hỏi đáp)", probe: () => sb().from("live_decks").select("id").limit(0) },
  { v: 56, file: "2026-12-29-nop-bai-thuyet-trinh.sql", label: "Nhóm nộp bài thuyết trình, cả lớp xem, hạn 3 ngày trước buổi", probe: () => sb().from("group_decks").select("id").limit(0) },
  { v: 57, file: "2026-12-31-bao-nghi-bang-tin.sql", label: "Báo nghỉ tự đăng lên Bảng tin lớp", probe: () => sb().from("class_posts").select("move_id").limit(0) },
  { v: 58, file: "2026-12-29-zalo-bot.sql", label: "Zalo Bot: tin giao việc → Việc của tôi, tóm tắt 8:00 sáng", probe: () => sb().from("zalo_links").select("user_id").limit(0) },
];

/** Lỗi do database chưa có bảng / cột / hàm (chưa chạy file SQL), khác với lỗi mạng hay lỗi quyền. */
export function isMissingObject(e: { message?: string; code?: string } | null | undefined): boolean {
  if (!e) return false;
  if (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "")) return true;
  return /does not exist|schema cache|could not find/i.test(e.message ?? "");
}

export type SqlState = { step: SqlStep; state: "ok" | "missing" | "unknown" };

export async function checkSqlSteps(): Promise<SqlState[]> {
  return Promise.all(
    SQL_STEPS.map(async (step) => {
      try {
        const { error } = await step.probe();
        return { step, state: !error ? "ok" : isMissingObject(error) ? "missing" : "unknown" } as SqlState;
      } catch {
        return { step, state: "unknown" } as SqlState;
      }
    }),
  );
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export type ServerState = { ai: boolean | null; r2: boolean | null; pushMissing: string[] | null; calendarCron: boolean | null; gradeRules: number | null };

export async function checkServer(): Promise<ServerState> {
  const [ai, r2, push, cal, rules] = await Promise.all([
    getJson<{ enabled: boolean }>("/api/ai/config"),
    getJson<{ r2: boolean }>("/api/files/config"),
    getJson<{ publicKey: string | null; missing?: string[] }>("/api/push/config"),
    sb().rpc("calendar_cron_status").then((r) => r, () => ({ data: null, error: { message: "x" } })),
    sb().from("grade_rules").select("id", { count: "exact", head: true }).then((r) => r, () => ({ count: null, error: { message: "x" } })),
  ]);
  return {
    ai: ai ? ai.enabled : null,
    r2: r2 ? r2.r2 : null,
    pushMissing: push ? (push.missing ?? (push.publicKey ? [] : ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"])) : null,
    calendarCron: cal.error ? null : cal.data === true,
    gradeRules: rules.error ? null : (rules.count ?? 0),
  };
}
