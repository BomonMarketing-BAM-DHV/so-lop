// Đọc file lịch .ics (Outlook / Google…) thành danh sách sự kiện để lưu vào calendar_events.
// Chạy trên máy chủ (API route). Lịch lặp được mở rộng trong khoảng [-30 ngày, +180 ngày];
// múi giờ Windows của Outlook ("SE Asia Standard Time"…) do node-ical tự đổi.
import ical, { type VEvent } from "node-ical";
import { FeedError } from "./feed-url";

export type IcsEvent = {
  uid: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  location: string | null;
  description: string | null;
};

export const PAST_DAYS = 30;
export const FUTURE_DAYS = 180;
export const MAX_EVENTS = 3000;

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && "val" in (v as object)) return String((v as { val: unknown }).val ?? "");
  return String(v);
};

/** Ngày cả-ngày → 00:00 giờ Việt Nam của đúng ngày đó (node-ical tạo theo giờ máy chủ). */
function vnMidnight(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return new Date(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T00:00:00+07:00`).toISOString();
}

export function parseIcs(body: string, now = new Date()): IcsEvent[] {
  if (!/BEGIN:VCALENDAR/i.test(body)) throw new FeedError("Link này không trả về lịch .ics. Kiểm tra lại: cần link kết thúc bằng .ics.");
  let data: ReturnType<typeof ical.sync.parseICS>;
  try {
    data = ical.sync.parseICS(body);
  } catch {
    throw new FeedError("Không đọc được nội dung lịch (.ics bị lỗi định dạng).");
  }
  const from = new Date(now.getTime() - PAST_DAYS * 86400e3);
  const to = new Date(now.getTime() + FUTURE_DAYS * 86400e3);
  const out: IcsEvent[] = [];
  for (const c of Object.values(data)) {
    if (!c || c.type !== "VEVENT") continue;
    const ev = c as VEvent;
    if (ev.status === "CANCELLED" || !ev.start) continue;
    let instances;
    try {
      instances = ical.expandRecurringEvent(ev, { from, to, expandOngoing: true });
    } catch {
      continue; // một sự kiện lỗi không làm hỏng cả lịch
    }
    for (const i of instances) {
      const src = (i.event ?? ev) as VEvent;
      if (src.status === "CANCELLED") continue;
      const allDay = i.isFullDay;
      const start = allDay ? vnMidnight(i.start) : i.start.toISOString();
      let end = i.end ? (allDay ? vnMidnight(i.end) : i.end.toISOString()) : start;
      if (end < start) end = start;
      out.push({
        uid: text(ev.uid) || `${text(i.summary)}-${start}`,
        title: text(i.summary).trim() || "(Không tiêu đề)",
        starts_at: start,
        ends_at: end,
        all_day: allDay,
        location: text(src.location).trim() || null,
        description: text(src.description).trim().slice(0, 2000) || null,
      });
      if (out.length > MAX_EVENTS) throw new FeedError(`Lịch quá lớn (hơn ${MAX_EVENTS} sự kiện trong 7 tháng).`);
    }
  }
  return out.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}
