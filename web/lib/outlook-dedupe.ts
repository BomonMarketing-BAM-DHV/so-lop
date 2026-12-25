// Ẩn sự kiện "Lịch ngoài" (Outlook / Google / lịch trường) trùng với buổi dạy đã có trong Sổ lớp.
// Thầy báo 15/12/2026: cùng 1 buổi dạy hiện 2–3 ô (buổi của Sổ lớp + lịch trường đồng bộ về + cuộc họp Teams).
// Luật: cùng ngày (giờ VN), giờ chồng nhau ≥ 70% thời lượng ngắn hơn, và sự kiện có dấu hiệu là buổi học
// (tên môn, mã lớp, "Buổi n", "Tiết", Teams, phòng LMS / phòng của buổi).
import type { AgendaItem } from "./agenda";
import type { OutlookEvent } from "./outlook";

type Session = Pick<AgendaItem, "kind" | "at_date" | "start_time" | "end_time" | "section_code" | "course_name" | "room">;
type Ev = Pick<OutlookEvent, "starts_at" | "ends_at" | "all_day" | "title" | "location" | "description">;

const MIN_OVERLAP = 0.7;

/** Bỏ dấu, chữ thường, gộp khoảng trắng: so khớp "Quản trị…" với "quan tri…" hay chữ dựng sẵn / tổ hợp. */
export function fold(s: string | null | undefined) {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const vnParts = (ts: string) => {
  const s = new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }); // "2026-12-15 18:00:00"
  return { day: s.slice(0, 10), min: Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16)) };
};
const hm = (t: string | null) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);

const LESSON_HINT = /\bbuoi\s*\d+|\btiet\s*\d+|\bteams\b|\blms\s*\d+|truc tuyen|hoc phan|lop hoc/;

/** Sự kiện ngoài này có phải là bản trùng của buổi dạy `s` không. */
export function isDuplicateOf(ev: Ev, s: Session) {
  // Buổi nghỉ (0043) vẫn ẩn sự kiện lịch trường cùng giờ: lịch trường không biết buổi đã nghỉ.
  if ((s.kind !== "session" && s.kind !== "cancel") || ev.all_day) return false;
  const a = vnParts(ev.starts_at);
  const b = vnParts(ev.ends_at);
  if (a.day !== s.at_date) return false;
  const s0 = hm(s.start_time);
  const s1 = hm(s.end_time);
  if (s0 == null || s1 == null || s1 <= s0) return false;
  const e0 = a.min;
  const e1 = b.day === a.day ? b.min : 24 * 60;
  if (e1 <= e0) return false;
  const ov = Math.min(e1, s1) - Math.max(e0, s0);
  if (ov <= 0 || ov / Math.min(e1 - e0, s1 - s0) < MIN_OVERLAP) return false;

  const text = fold(`${ev.title} ${ev.location ?? ""} ${ev.description ?? ""}`);
  const course = fold(s.course_name);
  const code = fold(s.section_code);
  const room = fold(s.room);
  return (
    (course.length >= 6 && text.includes(course.slice(0, 24))) ||
    (code.length >= 4 && text.includes(code)) ||
    (room.length >= 3 && text.includes(room)) ||
    LESSON_HINT.test(text)
  );
}

/** Tách sự kiện ngoài thành phần hiển thị và phần bị ẩn vì trùng buổi dạy. */
export function dedupeOutlook<E extends Ev>(events: E[], sessions: Session[]): { shown: E[]; hidden: E[] } {
  const list = sessions.filter((s) => (s.kind === "session" || s.kind === "cancel") && s.start_time && s.end_time);
  if (list.length === 0) return { shown: events, hidden: [] };
  const shown: E[] = [];
  const hidden: E[] = [];
  for (const ev of events) (list.some((s) => isDuplicateOf(ev, s)) ? hidden : shown).push(ev);
  return { shown, hidden };
}
