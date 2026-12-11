// Soạn tin nhắn gọn để dán vào nhóm Zalo bộ môn (chưa có Zalo OA nên không tự gửi).
import { vnTime } from "./agenda";
import { EVENT_KIND, PRIORITY, STATUS_LABEL, type DeptEvent, type Task } from "./dept";

const vnDay = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
/** "T5 10/12" */
export function dayLabel(iso: string) {
  const d = vnDay(iso);
  return `${DOW[new Date(d + "T00:00:00Z").getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`;
}

export function taskZaloText(t: Task, dept: string, names: (id: string) => string, link?: string) {
  const pr = PRIORITY.find((p) => p.v === t.priority);
  const lines = [
    `📌 ${t.priority === "urgent" ? "[KHẨN] " : t.priority === "high" ? "[Ưu tiên cao] " : ""}${t.title}`,
    t.assignees.length ? `👤 Phụ trách: ${t.assignees.map(names).join(", ")}` : null,
    t.due_at ? `⏰ Hạn: ${vnTime(t.due_at)} ${dayLabel(t.due_at)}` : null,
    `📊 Trạng thái: ${STATUS_LABEL[t.status]}${pr && t.priority !== "normal" ? ` · Ưu tiên: ${pr.label}` : ""}`,
    t.description?.trim() ? `📝 ${t.description.trim().slice(0, 400)}` : null,
    t.checklist.length ? t.checklist.map((c) => `${c.done ? "☑" : "☐"} ${c.text}`).join("\n") : null,
    `— ${dept}${link ? ` · ${link}` : ""}`,
  ];
  return lines.filter(Boolean).join("\n");
}

export function eventZaloText(e: DeptEvent, dept: string, names: (id: string) => string) {
  const when = e.all_day
    ? `cả ngày ${dayLabel(e.starts_at)}`
    : `${vnTime(e.starts_at)}${e.ends_at ? `–${vnTime(e.ends_at)}` : ""} ${dayLabel(e.starts_at)}`;
  return [
    `📅 ${EVENT_KIND[e.kind].label.toUpperCase()}: ${e.title}`,
    `🕘 ${when}`,
    e.location ? `📍 ${e.location}` : null,
    `👥 Thành phần: ${e.participants?.length ? e.participants.map(names).join(", ") : "Cả bộ môn"}`,
    e.description?.trim() ? `📝 ${e.description.trim().slice(0, 400)}` : null,
    `— ${dept}`,
  ].filter(Boolean).join("\n");
}

/** Tóm tắt tuần: lịch 7 ngày tới + việc quá hạn / đến hạn 7 ngày tới. */
export function weekDigestText(dept: string, tasks: Task[], events: DeptEvent[], names: (id: string) => string, now = new Date()) {
  const end = new Date(now.getTime() + 7 * 86400e3).toISOString();
  const nowIso = now.toISOString();
  const ev = events.filter((e) => (e.ends_at ?? e.starts_at) >= nowIso && e.starts_at <= end).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const open = tasks.filter((t) => t.status !== "done" && t.due_at && t.due_at <= end).sort((a, b) => a.due_at!.localeCompare(b.due_at!));
  const who = (t: Task) => (t.assignees.length ? ` (${t.assignees.map(names).join(", ")})` : "");
  const out = [`🗓 ${dept.toUpperCase()} — LỊCH & VIỆC 7 NGÀY TỚI`];
  out.push("", "📅 Lịch:");
  out.push(...(ev.length ? ev.map((e) => `• ${dayLabel(e.starts_at)}${e.all_day ? "" : ` ${vnTime(e.starts_at)}`}: ${e.title}${e.location ? ` @ ${e.location}` : ""}`) : ["• (Không có)"]));
  out.push("", "✅ Việc cần xong:");
  out.push(
    ...(open.length
      ? open.map((t) => `• ${t.due_at! < nowIso ? "⚠️ QUÁ HẠN " : ""}${dayLabel(t.due_at!)} ${vnTime(t.due_at)}: ${t.title}${who(t)}`)
      : ["• (Không có)"]),
  );
  return out.join("\n");
}

/** Copy vào bộ nhớ tạm (có phương án dự phòng cho trình duyệt cũ / không phải https). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    // Đang mở hộp thoại (dialog modal) thì phần ngoài hộp bị khoá: đặt ô tạm bên trong hộp thoại
    const host = document.activeElement?.closest("dialog") ?? document.querySelector("dialog[open]") ?? document.body;
    host.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}
