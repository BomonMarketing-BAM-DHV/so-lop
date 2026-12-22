// Sinh ngày học cho các buổi từ ngày bắt đầu + các thứ trong tuần.
// weekdays: 1 = Thứ 2 … 6 = Thứ 7, 0 = Chủ nhật (theo Date.getDay()).
export const WEEKDAYS = [
  { v: 1, label: "T2" },
  { v: 2, label: "T3" },
  { v: 3, label: "T4" },
  { v: 4, label: "T5" },
  { v: 5, label: "T6" },
  { v: 6, label: "T7" },
  { v: 0, label: "CN" },
];

/** startISO dạng "YYYY-MM-DD"; trả về mảng "YYYY-MM-DD" dài count. */
export function generateDates(startISO: string, weekdays: number[], count: number): string[] {
  if (!startISO || weekdays.length === 0 || count <= 0) return [];
  const [y, m, d] = startISO.split("-").map(Number);
  const cur = new Date(Date.UTC(y, m - 1, d));
  const set = new Set(weekdays);
  const out: string[] = [];
  for (let guard = 0; out.length < count && guard < 400; guard++) {
    if (set.has(cur.getUTCDay())) out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

/** "2026-09-07" → "T2 07/09" */
export function shortDate(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS.find((w) => w.v === wd)?.label} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Một dòng lịch học cố định (bảng class_schedules). */
export type ScheduleSlot = {
  weekday: number;
  period_from: number | null;
  period_to: number | null;
  start_time: string | null; // "HH:MM"
  end_time: string | null;
  room: string;
};

/**
 * Xếp ngày cho buổi 1..total, giống hệt hàm SQL apply_class_schedule:
 * đi từng ngày từ start (tới end nếu có), trong một ngày xếp theo giờ rồi tiết.
 */
export function planSessions(start: string, end: string, slots: ScheduleSlot[], total: number) {
  const out: { no: number; date: string; slot: number }[] = [];
  if (!start || slots.length === 0 || total <= 0) return out;
  const [y, m, d] = start.split("-").map(Number);
  const cur = new Date(Date.UTC(y, m - 1, d));
  const order = slots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => cmpNullLast(a.s.start_time, b.s.start_time) || cmpNullLast(a.s.period_from, b.s.period_from));
  for (let guard = 0; out.length < total && guard < 400; guard++) {
    const iso = cur.toISOString().slice(0, 10);
    if (end && iso > end) break;
    for (const { s, i } of order) {
      if (s.weekday !== cur.getUTCDay() || out.length >= total) continue;
      out.push({ no: out.length + 1, date: iso, slot: i });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}
function cmpNullLast<T extends string | number>(a: T | null, b: T | null) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Khoá sắp xếp theo giờ bắt đầu của một ca trong ngày ("HH:MM"). Ca chỉ có tiết (chưa nhập giờ) thì ước giờ theo tiết
 * (tiết 1 ≈ 07:00, tiết 6 ≈ 12:45, tiết 12 ≈ 18:00, mỗi tiết ~45 phút) để ca sáng luôn nằm trên ca chiều.
 * Không có giờ lẫn tiết → null.
 */
export function slotStartKey(s: { start_time?: string | null; period_from?: number | null }): string | null {
  if (s.start_time) return s.start_time.slice(0, 5);
  const p = s.period_from;
  if (!p || p < 1) return null;
  const base = p <= 5 ? [7, 0, 1] : p <= 11 ? [12, 45, 6] : [18, 0, 12];
  const min = base[0] * 60 + base[1] + (p - base[2]) * 45;
  return `${String(Math.min(23, Math.floor(min / 60))).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** So sánh 2 ca theo giờ bắt đầu (ca không rõ giờ xếp cuối). */
export function cmpSlotStart(a: { start_time?: string | null; period_from?: number | null }, b: { start_time?: string | null; period_from?: number | null }) {
  return cmpNullLast(slotStartKey(a), slotStartKey(b)) || cmpNullLast(a.period_from ?? null, b.period_from ?? null);
}

/** Mô tả ngắn một ca: "Tiết 1–4 · 07:00–10:30 · P.A201" */
export function slotText(s: { period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }) {
  const parts: string[] = [];
  if (s.period_from) parts.push(`Tiết ${s.period_from}${s.period_to && s.period_to !== s.period_from ? `–${s.period_to}` : ""}`);
  if (s.start_time) parts.push(`${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ""}`);
  else if (s.end_time) parts.push(`đến ${s.end_time.slice(0, 5)}`);
  if (s.room) parts.push(s.room);
  return parts.join(" · ");
}

/** Ngày theo giờ Việt Nam dạng YYYY-MM-DD. */
export function todayVN(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** Thứ Hai của tuần chứa ngày iso. */
export function mondayOf(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(iso, -((wd + 6) % 7));
}
export function weekdayOf(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "T2 Tiết 1–4 · A.301; T5 13:00–15:30 · B.205" — lịch cố định của một lớp. */
export function scheduleSummary(rows: { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }[]) {
  // Trường hay xếp cùng một ca thành nhiều dòng (tuần đầu tiết 6–9, các tuần sau tiết 6–10):
  // cùng thứ, cùng giờ, cùng phòng thì gộp làm một, lấy khoảng tiết rộng nhất.
  const merged = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const key = [r.weekday, r.start_time?.slice(0, 5) ?? "", r.end_time?.slice(0, 5) ?? "", (r.room ?? "").trim().toLowerCase()].join("|");
    const m = merged.get(key);
    if (!m) { merged.set(key, { ...r }); continue; }
    if (r.period_from != null && (m.period_from == null || r.period_from < m.period_from)) m.period_from = r.period_from;
    if (r.period_to != null && (m.period_to == null || r.period_to > m.period_to)) m.period_to = r.period_to;
  }
  return [...merged.values()]
    .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || cmpSlotStart(a, b))
    .map((r) => `${WEEKDAYS.find((w) => w.v === r.weekday)?.label} ${slotText(r)}`.trim())
    .join("; ");
}

/** "07/09/2026" */
export function dmy(iso: string | null | undefined) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
