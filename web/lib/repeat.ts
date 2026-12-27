// Việc lặp lại (0048): cách lặp lưu ở my_items.repeat. Database tự tạo việc kỳ sau khi tick xong
// (trigger my_items_repeat_next); ở đây chỉ để hiển thị, xem trước kỳ sau và dời hạn nhanh.
export type RepeatFreq = "day" | "weekday" | "week" | "month";
export type Repeat = { freq: RepeatFreq; every?: number; until?: string | null };

export const REPEAT_PRESETS: { key: string; label: string; value: Repeat | null }[] = [
  { key: "none", label: "Không lặp", value: null },
  { key: "day", label: "Hằng ngày", value: { freq: "day", every: 1 } },
  { key: "weekday", label: "Ngày làm việc (T2–T6)", value: { freq: "weekday", every: 1 } },
  { key: "week", label: "Hằng tuần", value: { freq: "week", every: 1 } },
  { key: "week2", label: "2 tuần một lần", value: { freq: "week", every: 2 } },
  { key: "month", label: "Hằng tháng", value: { freq: "month", every: 1 } },
];

const UNIT: Record<RepeatFreq, string> = { day: "ngày", weekday: "ngày làm việc", week: "tuần", month: "tháng" };

export function parseRepeat(x: unknown): Repeat | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (!["day", "weekday", "week", "month"].includes(o.freq as string)) return null;
  const every = Math.max(1, Math.min(99, Math.round(Number(o.every ?? 1)) || 1));
  const until = typeof o.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.until) ? o.until : null;
  return { freq: o.freq as RepeatFreq, every, ...(until ? { until } : {}) };
}

export function repeatLabel(r: Repeat | null | undefined): string {
  if (!r) return "";
  const n = r.every ?? 1;
  const base =
    r.freq === "weekday" ? "Ngày làm việc" : n === 1 ? { day: "Hằng ngày", week: "Hằng tuần", month: "Hằng tháng" }[r.freq] : `${n} ${UNIT[r.freq]} một lần`;
  return r.until ? `${base}, đến ${r.until.slice(8, 10)}/${r.until.slice(5, 7)}` : base;
}

/** Khoá preset khớp với cách lặp (để chọn đúng ô). "custom" nếu không khớp. */
export function presetKey(r: Repeat | null | undefined): string {
  if (!r) return "none";
  const hit = REPEAT_PRESETS.find((p) => p.value && p.value.freq === r.freq && (p.value.every ?? 1) === (r.every ?? 1));
  return hit?.key ?? "custom";
}

const VN = 7 * 3600e3;
/** Cộng theo giờ VN để giữ nguyên giờ trong ngày; tháng thiếu ngày thì về ngày cuối tháng (như Postgres). */
function addStep(t: number, r: Repeat): number {
  const d = new Date(t + VN);
  const n = r.every ?? 1;
  if (r.freq === "day") d.setUTCDate(d.getUTCDate() + n);
  else if (r.freq === "week") d.setUTCDate(d.getUTCDate() + 7 * n);
  else if (r.freq === "month") {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  } else {
    d.setUTCDate(d.getUTCDate() + 1);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.getTime() - VN;
}

/** Hạn kỳ sau (giống my_items_next_due của database): cộng chu kỳ tới khi sau mốc `after`. */
export function nextDue(due: string, r: Repeat, after: string | number = due): string | null {
  let t = Date.parse(due);
  const a = typeof after === "number" ? after : Date.parse(after);
  if (!Number.isFinite(t)) return null;
  for (let i = 0; i < 1000; i++) {
    t = addStep(t, r);
    if (t > a) break;
  }
  if (r.until) {
    const day = new Date(t + VN).toISOString().slice(0, 10);
    if (day > r.until) return null;
  }
  return new Date(t).toISOString();
}

/** Dời hạn: "mai" = cùng giờ ngày mai tính từ hôm nay (việc chưa có giờ → 17:00), "+1d" / "+7d" tính từ hạn cũ. */
export function shiftDue(due: string | null, how: "mai" | "+1d" | "+7d", now = Date.now()): string {
  const hhmm = due ? new Date(Date.parse(due) + VN).toISOString().slice(11, 16) : "17:00";
  if (how === "mai" || !due) {
    const day = new Date(now + VN + 86400e3).toISOString().slice(0, 10);
    return new Date(`${day}T${hhmm}:00+07:00`).toISOString();
  }
  return new Date(Date.parse(due) + (how === "+1d" ? 1 : 7) * 86400e3).toISOString();
}

/** Link trong ô địa điểm / link (để bấm mở). Chỉ http(s). */
export function linkOf(s: string | null | undefined): string | null {
  const m = s?.match(/https?:\/\/[^\s]+/i);
  return m ? m[0] : null;
}
