// Ngày giờ theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè).
const TZ = "Asia/Ho_Chi_Minh";

/** ISO → giá trị cho <input type="datetime-local"> theo giờ VN: "2026-12-10T23:59". */
export function toVNInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T").slice(0, 16);
}

/** "2026-12-10T23:59" (giờ VN) → ISO có múi giờ. Rỗng → null. */
export function fromVNInput(v: string): string | null {
  if (!v) return null;
  return new Date(`${v.length === 16 ? `${v}:00` : v}+07:00`).toISOString();
}

/** "23:59 10/12/2026" */
export function vnDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const s = new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }); // "2026-12-10 23:59:00"
  const [d, t] = s.split(" ");
  const [y, m, dd] = d.split("-");
  return `${t.slice(0, 5)} ${dd}/${m}/${y}`;
}

/** Số ngày trễ, làm tròn lên (giống hàm late_days trong database). */
export function lateDays(submitted: string | null | undefined, due: string | null | undefined): number {
  if (!submitted || !due) return 0;
  const ms = new Date(submitted).getTime() - new Date(due).getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

/** "còn 2 ngày", "còn 5 giờ", "quá hạn 1 ngày" */
export function dueIn(iso: string | null | undefined, now = Date.now()): { text: string; late: boolean } | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  const abs = Math.abs(ms);
  const unit = abs >= 86_400_000 ? `${Math.floor(abs / 86_400_000)} ngày` : abs >= 3_600_000 ? `${Math.floor(abs / 3_600_000)} giờ` : `${Math.max(1, Math.floor(abs / 60_000))} phút`;
  return ms >= 0 ? { text: `còn ${unit}`, late: false } : { text: `quá hạn ${unit}`, late: true };
}
