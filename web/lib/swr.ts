// Nhớ dữ liệu vừa xem trong phiên (bộ nhớ trình duyệt, mất khi tải lại trang).
// Quay lại một trang đã mở: hiện ngay bản đã nhớ, đồng thời tải bản mới rồi thay vào (stale-while-revalidate).
// Không lưu xuống đĩa (localStorage) để máy dùng chung không giữ dữ liệu sinh viên.
// Ghi dữ liệu (thêm / sửa / xoá, hàm SQL có ghi) thì xoá hết bộ nhớ (lib/supabase/client.ts gọi invalidateAll),
// đăng xuất / đổi tài khoản cũng xoá (components/auth.tsx).

type Entry = { at: number; val: unknown };

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
let gen = 0;

/** Bản nhớ cũ hơn mức này thì bỏ, tải lại từ đầu như bình thường. */
export const MAX_AGE_MS = 10 * 60_000;

export function peek<T>(key: string): T | undefined {
  const e = store.get(key);
  if (!e) return undefined;
  if (Date.now() - e.at > MAX_AGE_MS) {
    store.delete(key);
    return undefined;
  }
  return e.val as T;
}

/** Tải và nhớ; nhiều chỗ cùng hỏi một khoá thì chỉ gửi một yêu cầu. */
export function fetchShared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const g = gen;
  const p = load().then(
    (val) => {
      if (inflight.get(key) === p) inflight.delete(key);
      if (g === gen) store.set(key, { at: Date.now(), val });
      return val;
    },
    (e) => {
      if (inflight.get(key) === p) inflight.delete(key);
      throw e;
    },
  );
  inflight.set(key, p);
  return p;
}

function same(a: unknown, b: unknown) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Gọi onData ngay với bản đã nhớ (nếu có), rồi tải bản mới; bản mới khác thì gọi onData lần nữa.
 * Lỗi chỉ báo khi chưa có bản nhớ nào để hiện. Trả về hàm huỷ (gọi trong cleanup của useEffect).
 */
export function swr<T>(key: string, load: () => Promise<T>, onData: (v: T) => void, onError?: (e: unknown) => void): () => void {
  let alive = true;
  const cached = peek<T>(key);
  if (cached !== undefined) onData(cached);
  fetchShared(key, load).then(
    (v) => {
      if (alive && !(cached !== undefined && same(cached, v))) onData(v);
    },
    (e) => {
      if (alive && cached === undefined) onError?.(e);
    },
  );
  return () => {
    alive = false;
  };
}

/** Số lần đã xoá bộ nhớ: lấy trước khi tải, đưa vào remember để không ghi đè bản nhớ bằng dữ liệu tải trước lúc xoá. */
export function memoGen() {
  return gen;
}

/** Nhớ một giá trị đã tải bằng code riêng (không qua swr). */
export function remember(key: string, val: unknown, g = gen) {
  if (g === gen) store.set(key, { at: Date.now(), val });
}

/** Xoá hết bản nhớ (sau khi ghi dữ liệu, đăng xuất, đổi tài khoản). */
export function invalidateAll() {
  store.clear();
  inflight.clear();
  gen++;
}

// Hàm SQL chỉ đọc (gọi qua rpc bằng POST nhưng không ghi gì): không xoá bộ nhớ.
// Các hàm refresh_*_reminders chỉ ghi bảng notifications (chuông thông báo không dùng bộ nhớ này).
const READ_RPC = new Set([
  "my_today", "my_grade_deadlines", "my_departments", "my_classes", "my_colleagues", "my_course_materials", "my_program_courses",
  "my_report", "my_session_moves", "my_substitutions", "my_task_deadlines", "my_pending_evidence", "lecturer_agenda",
  "dept_members", "dept_teaching_schedule", "dept_evidence_summary", "dept_candidates", "can_manage_dept", "can_edit_grade_rules",
  "is_teacher", "hoc_ghep_list", "evidence_tag_names", "grade_due_date", "class_transfer_targets", "admin_lecturers",
  "admin_pending_invites", "admin_department_storage", "admin_push_status", "calendar_export_items", "calendar_cron_status",
  "app_schema_version", "qa_list", "qa_my_channels", "qa_tickets", "qa_kb", "peer_summary", "sub_session_roster",
  "refresh_my_reminders", "refresh_grade_reminders", "refresh_item_reminders", "class_decks", "deck_due_at",
]);

/** true nếu yêu cầu này có thể đã ghi dữ liệu (cần xoá bộ nhớ). Chỉ xét REST của database. */
export function isWrite(url: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return false;
  const path = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  })();
  if (!path.includes("/rest/v1/")) return false;
  const rpc = path.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/i);
  if (rpc) return !READ_RPC.has(rpc[1]);
  return true;
}
