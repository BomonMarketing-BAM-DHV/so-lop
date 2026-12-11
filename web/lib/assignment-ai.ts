// Ghép tên giảng viên trong file phân công của khoa với thành viên bộ môn (không dấu, bỏ học vị / danh xưng).
import { WEEKDAYS } from "./schedule";

const TITLES = /\b(pgs|gs|ts|ths|tskh|ncs|cn|ks|gv|gvc|thay|co|ong|ba|thầy|cô)\b\.?/g;

export function normName(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase()
    .replace(/[.,()\-_/]/g, " ").replace(TITLES, " ").replace(/\s+/g, " ").trim();
}

/** Trả về user_id nếu khớp đúng 1 người: trùng họ tên, hoặc (khi file chỉ ghi tên / họ tên rút gọn) đuôi họ tên khớp duy nhất. */
export function matchLecturer(name: string | null | undefined, members: { user_id: string; full_name: string | null }[]): string | null {
  const n = name ? normName(name) : "";
  if (!n) return null;
  const list = members.filter((m) => m.full_name).map((m) => ({ id: m.user_id, n: normName(m.full_name as string) }));
  const exact = list.filter((m) => m.n === n);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;
  const tail = list.filter((m) => m.n.endsWith(` ${n}`) || n.endsWith(` ${m.n}`));
  return tail.length === 1 ? tail[0].id : null;
}

export type Slot = { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null };

/** "T2 tiết 1–4 P.301; T5 18:00–20:30" */
export function slotsLabel(slots: Slot[] | null | undefined) {
  return (slots ?? []).map((s) => [
    WEEKDAYS.find((w) => w.v === s.weekday)?.label,
    s.period_from ? `tiết ${s.period_from}${s.period_to && s.period_to !== s.period_from ? `–${s.period_to}` : ""}` : null,
    s.start_time ? `${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ""}` : null,
    s.room,
  ].filter(Boolean).join(" ")).join("; ");
}
