// Lưới giờ cho Thời khoá biểu tuần (24/12/2026): mỗi ngày chia 3 khung Sáng / Chiều / Tối trên trục giờ,
// buổi dạy và lịch đặt theo giờ bắt đầu – kết thúc. Hàm thuần (không React) để kiểm thử.

/** "07:30" hoặc "07:30:00" → số phút từ 0 giờ; sai dạng → null. */
export function toMin(t: string | null | undefined): number | null {
  const m = t ? /^(\d{1,2}):(\d{2})/.exec(t) : null;
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 24 * 60 ? v : null;
}

export type Band = { key: "sang" | "chieu" | "toi"; label: string; from: number; to: number };
/** Khung trong ngày (phút). Ca của trường: sáng 07:30, chiều 12:45, tối 18:00. */
export const BANDS: Band[] = [
  { key: "sang", label: "Sáng", from: 0, to: 12 * 60 },
  { key: "chieu", label: "Chiều", from: 12 * 60, to: 18 * 60 },
  { key: "toi", label: "Tối", from: 18 * 60, to: 24 * 60 },
];
export const bandOf = (min: number | null | undefined): Band | null => (min == null ? null : BANDS.find((b) => min >= b.from && min < b.to) ?? BANDS[2]);

/** Mục ngắn hơn mức này (hạn chót đúng 1 thời điểm…) vẫn vẽ cao bằng mức này để đọc được. */
export const MIN_SPAN = 30;

/** Giờ đầu / giờ cuối của lưới: mặc định 7 → 21 giờ (ca sáng 07:30, ca tối hết 20:15), nới ra nếu có mục sớm hơn / muộn hơn. */
export function hourRange(items: { start: number; end: number }[]): [number, number] {
  let lo = 7;
  let hi = 21;
  for (const it of items) {
    lo = Math.min(lo, Math.floor(it.start / 60));
    hi = Math.max(hi, Math.ceil(Math.max(it.end, it.start + MIN_SPAN) / 60));
  }
  return [Math.max(0, lo), Math.min(24, hi)];
}

/**
 * Xếp các mục trùng giờ cạnh nhau: trả về cột (lane) và số cột của cụm trùng giờ chứa nó.
 * Cụm = các mục nối nhau bởi trùng giờ; trong cụm, mỗi mục vào cột trống đầu tiên.
 */
export function layoutDay<T extends { key: string; start: number; end: number }>(items: T[]): Map<string, { lane: number; lanes: number }> {
  const span = (x: T) => Math.max(x.end, x.start + MIN_SPAN);
  const sorted = [...items].sort((a, b) => a.start - b.start || span(b) - span(a));
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: { key: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const c of cluster) out.set(c.key, { lane: c.lane, lanes: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };
  for (const it of sorted) {
    if (it.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= it.start);
    if (lane < 0) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = span(it);
    cluster.push({ key: it.key, lane });
    clusterEnd = Math.max(clusterEnd, span(it));
  }
  flush();
  return out;
}

/** Giờ kết thúc ước tính của buổi học khi chỉ có tiết: mỗi tiết 45 phút, nghỉ giữa tiết 5 phút. */
export function sessionEnd(start: number, periodFrom: number | null, periodTo: number | null): number {
  const n = periodFrom && periodTo && periodTo >= periodFrom ? periodTo - periodFrom + 1 : 2;
  return start + n * 45 + (n - 1) * 5;
}
