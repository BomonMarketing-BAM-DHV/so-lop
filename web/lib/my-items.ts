// Việc của tôi (0019): việc / sự kiện cá nhân, hộp thư việc (email → việc), mã nhận email.
import { postAi } from "./ai-client";
import { sb } from "./supabase/client";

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
};

export type ItemDraft = Pick<MyItem, "kind" | "title" | "notes" | "starts_at" | "ends_at" | "all_day" | "location" | "priority"> & { source?: "mail" | "ics" };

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

/** Việc chưa xong (mọi hạn) + sự kiện từ hôm qua trở đi + việc xong trong 7 ngày. */
export async function fetchMyItems(): Promise<MyItem[]> {
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const { data, error } = await sb().from("my_items").select(COLS)
    .or(`and(kind.eq.task,done_at.is.null),and(kind.eq.task,done_at.gte.${since}),and(kind.eq.event,starts_at.gte.${new Date(Date.now() - 86400e3).toISOString()})`)
    .order("starts_at", { ascending: true, nullsFirst: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as MyItem[];
}

/** Mục có ngày trong [from, to] (yyyy-mm-dd, giờ VN) cho Thời khoá biểu. Chưa có bảng → []. */
export async function fetchMyItemsRange(from: string, to: string): Promise<MyItem[]> {
  const lo = new Date(`${from}T00:00:00+07:00`).toISOString();
  const hi = new Date(`${to}T23:59:59+07:00`).toISOString();
  const { data, error } = await sb().from("my_items").select(COLS).gte("starts_at", lo).lte("starts_at", hi).order("starts_at").limit(1000);
  if (error) return [];
  return (data ?? []) as MyItem[];
}

export async function addItems(items: ItemDraft[], mailId?: string | null) {
  if (!items.length) return;
  const rows = items.map((i) => ({
    kind: i.kind, title: i.title.trim().slice(0, 300), notes: i.notes || null, starts_at: i.starts_at, ends_at: i.ends_at,
    all_day: i.all_day, location: i.location || null, priority: i.priority ?? "normal",
    source: mailId ? (i.source === "ics" ? "ics" : "mail") : i.source ?? "manual", mail_id: mailId ?? null,
  }));
  const { error } = await sb().from("my_items").insert(rows);
  if (error) throw error;
}

export async function updateItem(id: string, patch: Partial<Omit<MyItem, "id">>) {
  const { error } = await sb().from("my_items").update(patch).eq("id", id);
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
