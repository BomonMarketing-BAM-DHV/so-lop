// Trung tâm thông báo (bảng notifications, 0011). Không gửi email.
import { ensureReminderDaily } from "./report-reminder";
import { sb } from "./supabase/client";
import { xh } from "@/lib/xung-ho";

export type NotifKind = "task" | "task_due" | "event" | "outlook" | "teaching" | "deadline" | "qa" | "evidence" | "class";
export type Notif = {
  id: string;
  kind: NotifKind;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

export type NotifGroup = "all" | "work" | "meeting" | "teaching" | "qa";
export const NOTIF_GROUPS: { k: NotifGroup; label: string; kinds: NotifKind[] }[] = [
  { k: "all", label: "Tất cả", kinds: ["task", "task_due", "event", "outlook", "teaching", "deadline", "qa", "evidence", "class"] },
  { k: "work", label: "Công việc", kinds: ["task", "task_due", "evidence"] },
  { k: "meeting", label: "Lịch họp", kinds: ["event", "outlook"] },
  { k: "teaching", label: "Giảng dạy", kinds: ["teaching", "deadline", "class"] },
  { k: "qa", label: "Hỏi đáp", kinds: ["qa"] },
];

export async function fetchNotifications(limit = 60): Promise<Notif[]> {
  const { data, error } = await sb()
    .from("notifications")
    .select("id, kind, title, body, link, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Notif[];
}

/** Tạo nhắc "trong 24 giờ tới" cho tôi (chưa có hàm thì bỏ qua). */
export async function refreshReminders(): Promise<void> {
  await ensureReminderDaily(); // việc "Nộp báo cáo công tác tháng" (nếu đã bật ở Báo cáo tháng)
  await Promise.all([sb().rpc("refresh_my_reminders"), sb().rpc("refresh_grade_reminders"), sb().rpc("refresh_item_reminders")]);
}

export async function markRead(ids: string[] | "all"): Promise<void> {
  let q = sb().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids !== "all") q = q.in("id", ids);
  const { error } = await q;
  if (error) throw error;
}

/** "5 phút trước", "Hôm qua"… */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 172800) return "Hôm qua";
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} ngày trước`;
  return new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

// ===== Thông báo của trình duyệt (khi app đang mở, kể cả ở tab nền) =====
const PREF = "solop.browserNotify";
const SEEN = "solop.notifiedUpTo";

export const browserNotifySupported = () => typeof window !== "undefined" && "Notification" in window;
export const browserNotifyOn = () => browserNotifySupported() && Notification.permission === "granted" && localStorage.getItem(PREF) === "1";

export async function enableBrowserNotify(): Promise<NotificationPermission | "unsupported"> {
  if (!browserNotifySupported()) return "unsupported";
  const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  localStorage.setItem(PREF, p === "granted" ? "1" : "0");
  return p;
}
export function disableBrowserNotify() {
  localStorage.setItem(PREF, "0");
}

/** Hiện thông báo hệ thống cho mục mới (chưa đọc, sau mốc đã báo). Lần đầu chỉ ghi mốc, không báo dồn. */
export function popNew(list: Notif[], open: (link: string) => void) {
  if (typeof localStorage === "undefined") return;
  const newest = list[0]?.created_at;
  const seen = localStorage.getItem(SEEN);
  if (newest && (!seen || newest > seen)) localStorage.setItem(SEEN, newest);
  if (!seen || !browserNotifyOn()) return;
  for (const n of list.filter((x) => !x.read_at && x.created_at > seen).slice(0, 3).reverse()) {
    try {
      const sys = new Notification(xh(n.title), { body: n.body ? xh(n.body) : undefined, tag: n.id, icon: "/icon-192.png" });
      sys.onclick = () => {
        window.focus();
        if (n.link) open(n.link);
        sys.close();
      };
    } catch {
      /* Safari iPhone: chỉ hỗ trợ khi cài app ra màn hình chính */
    }
  }
}
