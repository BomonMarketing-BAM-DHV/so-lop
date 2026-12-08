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
