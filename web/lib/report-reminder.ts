// Nhắc nộp báo cáo công tác tháng (26/12/2026, không có SQL mới).
// Bật ở trang Báo cáo tháng → app tự thêm một việc "Nộp báo cáo công tác tháng M/YYYY" hạn 17:00 ngày 25 vào Việc của tôi.
// Việc đó dùng sẵn đường nhắc cũ: chuông + Web Push trước 24 giờ (refresh_item_reminders), hiện trên Thời khoá biểu, Hôm nay.
// Tải file Word của tháng đó thì việc tự đánh dấu xong.
import { sb } from "./supabase/client";
import { currentReportMonth } from "./work-report";

const PREF = "solop.reportReminder";
const STAMP = "solop.reportReminder.checked";

export const reminderOn = () => typeof localStorage !== "undefined" && localStorage.getItem(PREF) === "1";

export const reminderTitle = (month: string) => {
  const [y, m] = month.split("-");
  return `Nộp báo cáo công tác tháng ${Number(m)}/${y}`;
};

/** Hạn nộp báo cáo tháng: 17:00 ngày 25 (giờ VN). */
export const reminderDue = (month: string) => new Date(`${month}-25T17:00:00+07:00`).toISOString();

async function findReminder(month: string): Promise<{ id: string; done_at: string | null } | null> {
  const { data, error } = await sb().from("my_items").select("id, done_at").eq("kind", "task").eq("title", reminderTitle(month)).limit(1);
  if (error) throw error;
  return (data?.[0] as { id: string; done_at: string | null } | undefined) ?? null;
}

/** Thêm việc nhắc cho báo cáo đang đến hạn nếu chưa có. Trả true khi vừa thêm. */
export async function ensureReminder(month = currentReportMonth()): Promise<boolean> {
  if (await findReminder(month)) return false;
  const types = await sb().from("my_item_types").select("id, name");
  const type = (types.data as { id: string; name: string }[] | null)?.find((t) => /^b[aá]o c[aá]o$/i.test(t.name.trim()));
  const { error } = await sb().from("my_items").insert({
    kind: "task", title: reminderTitle(month), starts_at: reminderDue(month), all_day: false, priority: "high", source: "manual",
    notes: "Soạn ở Việc của tôi → Báo cáo tháng (/viec/bao-cao), xem lại rồi tải file Word để nộp.",
    ...(type ? { type_id: type.id } : {}),
  });
  if (error) throw error;
  return true;
}

/** Gọi kèm lượt làm mới nhắc việc: tối đa 1 lần / ngày / máy, chỉ khi đã bật. Lỗi thì bỏ qua. */
export async function ensureReminderDaily(now = new Date()): Promise<void> {
  if (!reminderOn()) return;
  const today = now.toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  if (localStorage.getItem(STAMP) === today) return;
  localStorage.setItem(STAMP, today);
  await ensureReminder(currentReportMonth(now)).catch(() => {});
}

export async function setReminder(on: boolean): Promise<void> {
  localStorage.setItem(PREF, on ? "1" : "0");
  localStorage.removeItem(STAMP);
  if (on) await ensureReminder();
}

/** Đã tải file Word của tháng → việc nhắc tháng đó xong. */
export async function markReminderDone(month: string): Promise<void> {
  const r = await findReminder(month).catch(() => null);
  if (r && !r.done_at) await sb().from("my_items").update({ status: "done" }).eq("id", r.id);
}
