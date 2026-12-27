// Việc của tôi (0019): việc / sự kiện cá nhân, hộp thư việc (email → việc), mã nhận email.
import { pathLabel, pathOf } from "./tree";
import { postAi } from "./ai-client";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";
import { parseRepeat, type Repeat } from "./repeat";

/** Trạng thái việc (0023). Trước 0023 suy ra từ done_at. */
export type ItemStatus = "todo" | "doing" | "done";
export const ITEM_STATUS: { v: ItemStatus; label: string }[] = [
  { v: "todo", label: "Chưa làm" },
  { v: "doing", label: "Đang làm" },
  { v: "done", label: "Xong" },
];

export type MyItem = {
  id: string;
  kind: "task" | "event";
  title: string;
  notes: string | null;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  priority: "normal" | "high" | "urgent";
  done_at: string | null;
  source: "manual" | "mail" | "ics";
  mail_id: string | null;
  created_at: string;
  /** 0023: loại việc riêng, trạng thái, đưa vào báo cáo tháng */
  type_id: string | null;
  status: ItemStatus;
  in_report: boolean;
  /** 0048: cách lặp (null = không lặp). Database chưa chạy 0048 thì luôn null. */
  repeat?: Repeat | null;
};

export type ItemDraft = Pick<MyItem, "kind" | "title" | "notes" | "starts_at" | "ends_at" | "all_day" | "location" | "priority"> & {
  source?: "mail" | "ics";
  type_id?: string | null;
  in_report?: boolean;
};

/** Loại việc riêng của giảng viên (0023). 0025: parent_id = mục con. 0026: nhiều cấp (tối đa 5), hidden = ẩn khỏi bộ lọc / ô chọn. */
export type ItemType = {
  id: string; name: string; color: TypeColor; in_report: boolean; sort_order: number; parent_id: string | null; hidden?: boolean;
  /** 0049: chỉ tiêu số việc xong (vd 8 hội thảo) và hạn đạt chỉ tiêu (yyyy-mm-dd). */
  target?: number | null; target_due?: string | null;
};
export type TypeColor = "cyan" | "violet" | "emerald" | "amber" | "rose" | "fuchsia" | "sky" | "lime";

export type MailItem = {
  id: string;
  source: string;
  sender: string | null;
  subject: string | null;
  received_at: string | null;
  summary: string | null;
  status: "queued" | "pending" | "done" | "ignored" | "error";
  suggestions: ItemDraft[];
  created_count: number;
  error: string | null;
  created_at: string;
  /** Số lần tự đọc lỗi (0020); từ 8 lần thì thôi tự đọc. */
  attempts?: number;
  /** Giờ tự đọc lại (0020). */
  next_try_at?: string | null;
};

export type Inbox = { token: string; auto_create: boolean; last_received_at: string | null; received: number };

const COLS = "id, kind, title, notes, starts_at, ends_at, all_day, location, priority, done_at, source, mail_id, created_at";
const COLS_23 = `${COLS}, type_id, status, in_report`;
const COLS_48 = `${COLS_23}, repeat`;

/** Database đã chạy file 0023 chưa (đoán từ lần đọc gần nhất). */
let has23: boolean | null = null;
export const hasReportColumns = () => has23 !== false;
/** Database đã chạy file 0048 (việc lặp lại) chưa. */
let has48: boolean | null = null;
export const hasRepeat = () => has48 === true;

/** Đọc bằng cột mới; database chưa chạy 0048 / 0023 thì lùi dần về cột cũ và suy ra trạng thái. */
async function selectItems(build: (cols: string) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<MyItem[]> {
  if (has48 !== false && has23 !== false) {
    const r = await build(COLS_48);
    if (!r.error) {
      has48 = has23 = true;
      return ((r.data ?? []) as MyItem[]).map((i) => ({ ...i, repeat: parseRepeat(i.repeat) }));
    }
    if (!isMissingObject(r.error)) throw r.error;
    has48 = false;
  }
  if (has23 !== false) {
    const r = await build(COLS_23);
    if (!r.error) {
      has23 = true;
      return (r.data ?? []) as MyItem[];
    }
    if (!isMissingObject(r.error)) throw r.error;
    has23 = false;
  }
  const r = await build(COLS);
  if (r.error) throw r.error;
  return ((r.data ?? []) as MyItem[]).map((i) => ({ ...i, type_id: null, in_report: false, status: i.done_at ? "done" : "todo" }));
}

/** Việc chưa xong (mọi hạn) + sự kiện từ hôm qua trở đi + việc xong trong 7 ngày. */
export async function fetchMyItems(): Promise<MyItem[]> {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  return selectItems((cols) => sb().from("my_items").select(cols)
    .or(`and(kind.eq.task,done_at.is.null),and(kind.eq.task,done_at.gte.${since}),and(kind.eq.event,starts_at.gte.${new Date(Date.now() - 86400e3).toISOString()})`)
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(500));
}

/** Mục có ngày trong [from, to] (yyyy-mm-dd, giờ VN) cho Thời khoá biểu. Chưa có bảng → []. */
export async function fetchMyItemsRange(from: string, to: string): Promise<MyItem[]> {
  const lo = new Date(`${from}T00:00:00+07:00`).toISOString();
  const hi = new Date(`${to}T23:59:59+07:00`).toISOString();
  return selectItems((cols) => sb().from("my_items").select(cols).gte("starts_at", lo).lte("starts_at", hi).order("starts_at").limit(1000)).catch(() => []);
}

/** Việc chưa xong có hạn đến hết ngày `day` (gồm cả quá hạn) + việc đã xong trong ngày đó. Cho ô Hôm nay. */
export async function fetchDueTasks(day: string): Promise<MyItem[]> {
  const hi = new Date(`${day}T23:59:59+07:00`).toISOString();
  const lo = new Date(`${day}T00:00:00+07:00`).toISOString();
  return selectItems((cols) => sb().from("my_items").select(cols)
    .eq("kind", "task").not("starts_at", "is", null).lte("starts_at", hi)
    .or(`done_at.is.null,done_at.gte.${lo}`)
    .order("starts_at").limit(200));
}

/** Việc chưa xong: chưa có hạn (`undated`) hoặc hạn trước ngày `before` (quá hạn). Cho planner. */
export async function fetchBacklog(before: string): Promise<MyItem[]> {
  const lo = new Date(`${before}T00:00:00+07:00`).toISOString();
  return selectItems((cols) => sb().from("my_items").select(cols)
    .eq("kind", "task").is("done_at", null)
    .or(`starts_at.is.null,starts_at.lt.${lo}`)
    .order("starts_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }).limit(300));
}

/** Thêm một việc (to-do nhanh). Tạo sẵn id để hiện ngay trên màn hình rồi mới ghi. */
export async function addQuickTask(d: { id: string; title: string; starts_at: string | null; all_day: boolean; priority: MyItem["priority"] }) {
  const { error } = await sb().from("my_items").insert({
    id: d.id, kind: "task", title: d.title.trim().slice(0, 300), starts_at: d.starts_at, all_day: d.all_day, priority: d.priority, source: "manual",
  });
  if (error) throw error;
}

/** Việc mới tạo ở máy (chưa tải lại) có đủ cột như việc đọc từ database. */
export function localTask(d: { id: string; title: string; starts_at: string | null; all_day: boolean; priority: MyItem["priority"] }): MyItem {
  return {
    ...d, kind: "task", notes: null, ends_at: null, location: null, done_at: null, source: "manual", mail_id: null,
    created_at: new Date().toISOString(), type_id: null, status: "todo", in_report: false,
  };
}

/** Tick xong / bỏ tick. Database chưa chạy 0023 thì ghi done_at. */
export async function setItemDone(id: string, done: boolean) {
  await updateItem(id, has23 !== false ? { status: done ? "done" : "todo" } : { done_at: done ? new Date().toISOString() : null });
}

export async function addItems(items: ItemDraft[], mailId?: string | null) {
  if (!items.length) return;
  const rows = items.map((i) => ({
    kind: i.kind, title: i.title.trim().slice(0, 300), notes: i.notes || null, starts_at: i.starts_at, ends_at: i.ends_at,
    all_day: i.all_day, location: i.location || null, priority: i.priority ?? "normal",
    source: mailId ? (i.source === "ics" ? "ics" : "mail") : i.source ?? "manual", mail_id: mailId ?? null,
    // cột của 0023: chỉ gửi khi có giá trị, để database chưa chạy 0023 vẫn thêm việc được
    ...(i.type_id ? { type_id: i.type_id } : {}),
    ...(i.in_report ? { in_report: true } : {}),
  }));
  const { error } = await sb().from("my_items").insert(rows);
  if (error) throw error;
}

export async function updateItem(id: string, patch: Partial<Omit<MyItem, "id">>) {
  const { error } = await sb().from("my_items").update(patch).eq("id", id);
  if (error) throw error;
}

/** Một mục theo id (mở hộp sửa sự kiện từ Thời khoá biểu). */
export async function fetchItem(id: string): Promise<MyItem | null> {
  const rows = await selectItems((cols) => sb().from("my_items").select(cols).eq("id", id).limit(1));
  return rows[0] ?? null;
}

/** Nhân bản một việc / sự kiện (chưa xong, cùng hạn, cùng danh mục, cách lặp). */
export async function duplicateItem(it: MyItem) {
  const { error } = await sb().from("my_items").insert({
    kind: it.kind, title: `${it.title} (bản sao)`.slice(0, 300), notes: it.notes, starts_at: it.starts_at, ends_at: it.ends_at,
    all_day: it.all_day, location: it.location, priority: it.priority, source: "manual",
    ...(it.type_id ? { type_id: it.type_id } : {}),
    ...(it.in_report ? { in_report: true } : {}),
    ...(it.repeat && has48 ? { repeat: it.repeat } : {}),
  });
  if (error) throw error;
}

export async function deleteItem(id: string) {
  const { error } = await sb().from("my_items").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchMails(): Promise<MailItem[]> {
  const { data, error } = await sb().from("mail_items")
    .select("id, source, sender, subject, received_at, summary, status, suggestions, created_count, error, created_at, attempts, next_try_at")
    .order("created_at", { ascending: false }).limit(60);
  if (error) throw error;
  return (data ?? []) as MailItem[];
}

/** Duyệt email chờ: tạo các mục đã chọn (có thể đã sửa) rồi đánh dấu xong. */
export async function acceptMail(m: MailItem, items: ItemDraft[]) {
  const { error } = await sb().rpc("mail_store", { p_mail: m.id, p_summary: m.summary, p_items: items, p_auto: true });
  if (error) throw error;
}

export async function setMailStatus(id: string, status: "ignored") {
  const { error } = await sb().from("mail_items").update({ status, body: null, suggestions: [] }).eq("id", id);
  if (error) throw error;
}

export async function deleteMail(id: string) {
  const { error } = await sb().from("mail_items").delete().eq("id", id);
  if (error) throw error;
}

export const processMail = (id: string) => postAi<{ created: number }>("/api/mail/process", { mail_id: id });

export const readMailAi = (body: { text?: string; file?: { mime: string; base64: string } | null; ics?: string }) =>
  postAi<{ summary: string | null; items: ItemDraft[] }>("/api/ai/mail", body);

export async function fetchInbox(): Promise<Inbox | null> {
  const { data, error } = await sb().from("mail_inboxes").select("token, auto_create, last_received_at, received").maybeSingle();
  if (error) throw error;
  return (data as Inbox | null) ?? null;
}

export async function enableInbox(): Promise<string> {
  const { data, error } = await sb().rpc("mail_inbox_enable");
  if (error) throw error;
  return data as string;
}

export async function disableInbox() {
  const { error } = await sb().rpc("mail_inbox_disable");
  if (error) throw error;
}

export async function setInboxAuto(auto: boolean) {
  const { error } = await sb().rpc("mail_inbox_set_auto", { p_auto: auto });
  if (error) throw error;
}

export async function calendarCronOn(): Promise<boolean> {
  const { data } = await sb().rpc("calendar_cron_status");
  return data === true;
}

// ===== Loại việc riêng (0023) =====
export async function fetchTypes(): Promise<ItemType[]> {
  const cols = "id, name, color, in_report, sort_order";
  // 0026 (hidden) → 0025 (parent_id) → 0023: thử lần lượt, database chưa chạy file mới vẫn dùng được.
  for (const [extra, v] of [[", parent_id, hidden, target, target_due", 49], [", parent_id, hidden", 26], [", parent_id", 25], ["", 23]] as const) {
    const r = await sb().from("my_item_types").select(`${cols}${extra}`).order("sort_order").order("name");
    if (r.error && isMissingObject(r.error)) continue;
    if (r.error) throw r.error;
    typesVersion = v;
    return ((r.data ?? []) as Partial<ItemType>[]).map((t) => ({ ...t, parent_id: t.parent_id ?? null, hidden: !!t.hidden }) as ItemType);
  }
  typesVersion = 0;
  return [];
}

export async function saveType(t: Partial<ItemType> & { name: string }) {
  const row: Record<string, unknown> = { name: t.name.trim().slice(0, 60), color: t.color ?? "cyan", in_report: !!t.in_report, sort_order: t.sort_order ?? 0 };
  if (t.parent_id !== undefined) row.parent_id = t.parent_id;
  if (t.hidden !== undefined && typesVersion >= 26) row.hidden = t.hidden;
  if (t.target !== undefined && typesVersion >= 49) row.target = t.target;
  if (t.target_due !== undefined && typesVersion >= 49) row.target_due = t.target_due;
  const q = t.id ? sb().from("my_item_types").update(row).eq("id", t.id) : sb().from("my_item_types").insert(row);
  const { error } = await q;
  if (error) throw error;
}

/** Thêm nhiều danh mục một lần (bộ gợi ý): danh mục chính trước, rồi mục con. */
export async function addTypeTree(tree: { name: string; color: TypeColor; in_report?: boolean; children?: string[] }[], start = 0) {
  const { data, error } = await sb().from("my_item_types")
    .insert(tree.map((t, i) => ({ name: t.name, color: t.color, in_report: !!t.in_report, sort_order: start + i })))
    .select("id, name");
  if (error) throw error;
  const idOf = new Map((data ?? []).map((r) => [r.name as string, r.id as string]));
  const kids = tree.flatMap((t) => (t.children ?? []).map((name, i) => ({ name, color: t.color, in_report: !!t.in_report, sort_order: i, parent_id: idOf.get(t.name) })));
  if (kids.length) {
    const r = await sb().from("my_item_types").insert(kids);
    if (r.error) throw r.error;
  }
}

/** Lưu thứ tự mới (mảng id theo thứ tự hiển thị). */
export async function reorderTypes(ids: string[]) {
  const { error } = await sb().rpc("my_item_types_reorder", { p_ids: ids });
  if (error) throw error;
}

export async function deleteType(id: string) {
  const { error } = await sb().from("my_item_types").delete().eq("id", id);
  if (error) throw error;
}

/** Phiên bản bảng danh mục: 25 trở lên mới có mục con, 26 mới có nhiều cấp và ẩn. */
let typesVersion = -1;
export const hasSubtypes = () => typesVersion === -1 || typesVersion >= 25;
export const hasTargets = () => typesVersion === -1 || typesVersion >= 49;
export const hasDeepTypes = () => typesVersion === -1 || typesVersion >= 26;

/** Tên đầy đủ: "Nghiên cứu › Bài báo › Hội thảo". */
export function typeLabel(t: ItemType | undefined, typeOf: Map<string, ItemType>): string {
  return t ? pathLabel(t.id, typeOf) : "";
}

/** Bộ lọc: "" = tất cả, "none" = chưa phân loại, id một danh mục = danh mục đó và mọi mục con cháu. */
export function matchType(typeId: string | null, filter: string, types: ItemType[]): boolean {
  if (!filter) return true;
  if (filter === "none") return !typeId;
  if (!typeId) return false;
  const byId = new Map(types.map((t) => [t.id, t]));
  return pathOf(typeId, byId).some((t) => t.id === filter);
}

export type MyDeptTask = {
  id: string;
  title: string;
  status: "todo" | "doing" | "review" | "done";
  priority: "normal" | "high" | "urgent";
  due_at: string | null;
  completed_at: string | null;
  department: string;
  in_report: boolean;
};

/** Việc bộ môn giao cho tôi: chưa xong + xong trong 7 ngày. Chưa có bảng bộ môn → []. */
export async function fetchMyDeptTasks(userId: string): Promise<MyDeptTask[]> {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const pick = async (withReport: boolean) =>
    sb().from("dept_tasks")
      .select(`id, title, status, priority, due_at, completed_at, departments(name), dept_task_assignees!inner(user_id${withReport ? ", in_report" : ""})`)
      .eq("dept_task_assignees.user_id", userId)
      .or(`status.neq.done,completed_at.gte.${since}`)
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(200);
  let r = await pick(true);
  if (r.error && isMissingObject(r.error)) r = await pick(false);
  if (r.error) {
    if (isMissingObject(r.error)) return [];
    throw r.error;
  }
  type Row = Omit<MyDeptTask, "department" | "in_report"> & { departments: { name: string } | null; dept_task_assignees: { in_report?: boolean }[] };
  return ((r.data ?? []) as unknown as Row[]).map(({ departments, dept_task_assignees, ...t }) => ({
    ...t, department: departments?.name ?? "", in_report: !!dept_task_assignees[0]?.in_report,
  }));
}

export async function setDeptTaskStatus(id: string, status: MyDeptTask["status"]) {
  const { error } = await sb().from("dept_tasks").update({ status }).eq("id", id);
  if (error) throw error;
}

export async function setDeptTaskReport(id: string, on: boolean) {
  const { error } = await sb().rpc("dept_task_set_report", { p_task: id, p_on: on });
  if (error) throw error;
}

// ===== Tiến độ theo danh mục + chỉ tiêu (0049) =====
/** Ghi một lần cho chỉ tiêu (vd một hội thảo). Ngày giờ tuỳ chọn: có ngày thì việc hiện lên Thời khoá biểu.
 *  done = đã dự (tính vào chỉ tiêu); chưa dự (đăng ký trước) thì tick sau. Trả về việc mới để gắn minh chứng. */
export async function addGoalEntry(d: { type_id: string; title: string; starts_at: string | null; all_day: boolean; done: boolean; notes?: string | null; in_report?: boolean }): Promise<MyItem> {
  const { data, error } = await sb().from("my_items").insert({
    kind: "task", title: d.title.trim().slice(0, 300), notes: d.notes?.trim() || null, starts_at: d.starts_at,
    all_day: d.all_day, priority: "normal", source: "manual", type_id: d.type_id, status: d.done ? "done" : "todo", in_report: !!d.in_report,
  }).select(COLS_23).single();
  if (error) throw error;
  return { ...(data as unknown as MyItem), repeat: null };
}

/** Thêm việc ngay trong thẻ hạng mục (Theo dự án). */
export async function addTaskIn(d: { type_id: string; title: string; starts_at: string | null; all_day: boolean; priority: MyItem["priority"]; location: string | null; in_report?: boolean }) {
  const { error } = await sb().from("my_items").insert({
    kind: "task", title: d.title.trim().slice(0, 300), starts_at: d.starts_at, all_day: d.all_day, priority: d.priority,
    location: d.location, source: "manual", type_id: d.type_id, ...(d.in_report ? { in_report: true } : {}),
  });
  if (error) throw error;
}

/** Mọi việc (cả đã xong lâu) của các danh mục này, cho xem Theo dự án. */
export async function fetchItemsOfTypes(typeIds: string[]): Promise<MyItem[]> {
  if (!typeIds.length) return [];
  return selectItems((cols) => sb().from("my_items").select(cols).eq("kind", "task").in("type_id", typeIds)
    .order("starts_at", { ascending: true, nullsFirst: false }).limit(1000));
}

/** Chuyển mọi việc của một danh mục sang danh mục khác (xoá / gộp danh mục ở xem Theo dự án). to = null: chưa có danh mục. */
export async function moveItemsType(from: string, to: string | null) {
  const { error } = await sb().from("my_items").update({ type_id: to }).eq("type_id", from);
  if (error) throw error;
}
