// Sự kiện riêng của giảng viên trên Thời khoá biểu: lưu vào my_items (kind = "event"), không cần bảng mới.
import { fromVNInput, toVNInput } from "./datetime";
import type { MyItem } from "./my-items";

/** Giá trị trong hộp "Thêm sự kiện": ngày yyyy-mm-dd, giờ hh:mm (giờ VN). */
export type EventForm = {
  title: string;
  date: string;
  allDay: boolean;
  start: string;
  end: string;
  location: string;
  notes: string;
};

export const blankEvent = (date: string): EventForm => ({ title: "", date, allDay: false, start: "08:00", end: "09:00", location: "", notes: "" });

/** Mục đã lưu → giá trị trong hộp sửa. */
export function formFromItem(it: Pick<MyItem, "title" | "starts_at" | "ends_at" | "all_day" | "location" | "notes">): EventForm {
  const s = toVNInput(it.starts_at);
  const e = toVNInput(it.ends_at);
  return {
    title: it.title,
    date: s.slice(0, 10),
    allDay: it.all_day,
    start: it.all_day ? "08:00" : s.slice(11, 16) || "08:00",
    end: it.all_day ? "09:00" : e.slice(11, 16),
    location: it.location ?? "",
    notes: it.notes ?? "",
  };
}

export type EventRow = { title: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null; notes: string | null };

/** Kiểm tra + đổi sang dòng my_items. Lỗi thì trả về câu báo lỗi (tiếng Việt). */
export function rowFromForm(f: EventForm): EventRow | string {
  const title = f.title.trim();
  if (!title) return "Nhập tên sự kiện.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return "Chọn ngày cho sự kiện.";
  const base = { title: title.slice(0, 300), location: f.location.trim() || null, notes: f.notes.trim() || null };
  if (f.allDay) return { ...base, starts_at: fromVNInput(`${f.date}T00:00`)!, ends_at: null, all_day: true };
  if (!/^\d{2}:\d{2}$/.test(f.start)) return "Nhập giờ bắt đầu.";
  if (f.end && !/^\d{2}:\d{2}$/.test(f.end)) return "Giờ kết thúc chưa đúng.";
  if (f.end && f.end <= f.start) return "Giờ kết thúc phải sau giờ bắt đầu.";
  return {
    ...base,
    starts_at: fromVNInput(`${f.date}T${f.start}`)!,
    ends_at: f.end ? fromVNInput(`${f.date}T${f.end}`) : null,
    all_day: false,
  };
}
