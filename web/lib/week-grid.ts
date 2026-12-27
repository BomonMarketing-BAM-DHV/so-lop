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

/** Chiều cao một chip nổi (việc, hạn chót) tính bằng phút trên lưới: ~24px khi 1 giờ = 56px. */
export const FLOAT_MIN = 25;
/** Mục kéo dài từ mức này trở lên được coi là "khối" (buổi dạy, cuộc họp); ngắn hơn là chip nhỏ. */
export const BLOCK_MIN = 30;

export type DayPlace =
  | { mode: "block"; lane: number; lanes: number; clash: boolean }
  | { mode: "float"; top: number; group: number; index: number; size: number };

/**
 * Xếp một ngày trên lưới giờ (25/12/2026, thầy báo ô buổi dạy bị bóp còn nửa bề ngang vì một "Việc" trùng giờ):
 * - Khối (buổi dạy, cuộc họp có thời lượng) chỉ chia cột với khối khác; trùng nhau thì `clash` để tô cảnh báo.
 * - Chip nhỏ (việc, hạn chót, sự kiện không có giờ kết thúc) nằm trong giờ của một khối thì nổi lên ở mép phải
 *   khối đó (`float`), không lấy bề ngang của khối. Nhiều chip sát nhau thì xếp chồng xuống dưới (`top`, phút),
 *   cùng `group`; `size` là số chip của nhóm để giao diện gom thành "+N" khi quá nhiều.
 * - Chip nhỏ không trùng khối nào thì xếp như cũ (dùng cả bề ngang, trùng nhau thì chia cột).
 */
export function placeDay<T extends { key: string; start: number; end: number; block?: boolean }>(items: T[]): Map<string, DayPlace> {
  const span = (x: T) => Math.max(x.end, x.start + MIN_SPAN);
  const isBlock = (x: T) => x.block ?? x.end - x.start >= BLOCK_MIN;
  const blocks = items.filter(isBlock);
  const out = new Map<string, DayPlace>();
  for (const [key, p] of layoutDay(blocks)) out.set(key, { mode: "block", ...p, clash: p.lanes > 1 });

  const smalls = items.filter((x) => !isBlock(x)).sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));
  const under = (x: T) => blocks.some((b) => x.start >= b.start && x.start < span(b));
  const floats = smalls.filter(under);
  for (const [key, p] of layoutDay(smalls.filter((x) => !under(x)))) out.set(key, { mode: "block", ...p, clash: false });

  let group = -1;
  let members: string[] = [];
  let prevTop = -Infinity;
  const tops = new Map<string, number>();
  const close = () => {
    members.forEach((key, index) => out.set(key, { mode: "float", top: tops.get(key)!, group, index, size: members.length }));
    members = [];
  };
  for (const x of floats) {
    if (x.start >= prevTop + FLOAT_MIN) {
      close();
      group++;
    }
    const top = Math.max(x.start, prevTop + FLOAT_MIN);
    tops.set(x.key, top);
    members.push(x.key);
    prevTop = top;
  }
  close();
  return out;
}

/** Một chồng lịch trên lưới tuần (27/12/2026, thầy Kiên: "chồng thành nhiều lớp, trỏ chuột vào thì nó sẽ tách ra để xem"):
 *  các mục có giờ chồng lên nhau gom thành một chồng; `primary` là mục nằm trên cùng (khối dài nhất, rồi sớm nhất),
 *  `keys` theo giờ bắt đầu, `start` / `end` là khoảng giờ cả chồng, `clash` = có từ 2 khối (buổi dạy / họp) trở lên. */
export type DayStack = { keys: string[]; primary: string; start: number; end: number; clash: boolean };

export function stackDay<T extends { key: string; start: number; end: number; block?: boolean }>(items: T[]): DayStack[] {
  const span = (x: T) => Math.max(x.end, x.start + MIN_SPAN);
  const isBlock = (x: T) => x.block ?? x.end - x.start >= BLOCK_MIN;
  const sorted = [...items].sort((a, b) => a.start - b.start || span(b) - span(a) || a.key.localeCompare(b.key));
  const out: DayStack[] = [];
  let cur: T[] = [];
  let end = -Infinity;
  const close = () => {
    if (!cur.length) return;
    const primary = [...cur].sort((a, b) => Number(isBlock(b)) - Number(isBlock(a)) || span(b) - span(a) || a.start - b.start)[0];
    out.push({ keys: cur.map((x) => x.key), primary: primary.key, start: cur[0].start, end, clash: cur.filter(isBlock).length > 1 });
    cur = [];
  };
  for (const x of sorted) {
    if (x.start >= end) {
      close();
      end = -Infinity;
    }
    cur.push(x);
    end = Math.max(end, span(x));
  }
  close();
  return out;
}
