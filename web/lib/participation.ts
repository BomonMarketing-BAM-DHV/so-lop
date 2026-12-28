// Hoạt động không cần nộp bài (28/12/2026, thầy Kiên): giảng viên tạo "Bài tập / Hoạt động" trong tab Bài tập,
// chọn "Không cần nộp bài" rồi chấm mức tham gia từng bạn: Có tham gia (xanh lá), Tích cực (xanh ngọc), Đỉnh (xanh dương).
// Lưu: assignments.participation = true (mode 'offline', không tính điểm) + submissions.level 1..3 (0050).
// Mức tham gia không đổi thành điểm, không vào công thức điểm.
import type { TrackerColor } from "./tracker";

export type Level = 1 | 2 | 3;
export const LEVELS: { v: Level; label: string; short: string; color: TrackerColor }[] = [
  { v: 1, label: "Có tham gia", short: "Tham gia", color: "emerald" },
  { v: 2, label: "Tích cực", short: "Tích cực", color: "teal" },
  { v: 3, label: "Đỉnh", short: "Đỉnh", color: "blue" },
];

/** File SQL cần chạy để dùng hoạt động chấm mức tham gia. */
export const PARTICIPATION_SQL = "2026-12-28-muc-tham-gia.sql";

/** Đọc mức từ database (smallint / chuỗi / null) → 1..3 hoặc null. */
export function asLevel(v: unknown): Level | null {
  const x = typeof v === "string" ? Number(v) : v;
  return x === 1 || x === 2 || x === 3 ? x : null;
}

export function levelInfo(v: unknown) {
  const l = asLevel(v);
  return l ? LEVELS[l - 1] : null;
}

/** Bấm nút mức: bấm lại đúng mức đang có = bỏ chấm. */
export function toggleLevel(cur: Level | null, pick: Level): Level | null {
  return cur === pick ? null : pick;
}

/** Đếm số bạn theo từng mức + số bạn chưa chấm. */
export function countLevels(levels: Map<string, Level>, enrollmentIds: string[]): { by: Record<Level, number>; none: number } {
  const by: Record<Level, number> = { 1: 0, 2: 0, 3: 0 };
  let none = 0;
  for (const id of enrollmentIds) {
    const l = levels.get(id);
    if (l) by[l]++;
    else none++;
  }
  return { by, none };
}
