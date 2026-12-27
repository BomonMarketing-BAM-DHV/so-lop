// Tiến độ + chỉ tiêu đếm (0049) cho xem "Theo dự án" (components/project-board.tsx): Học cá nhân › NCS › Hạng mục › Việc.
// Hạng mục có chỉ tiêu thì tính số việc xong / chỉ tiêu và còn thiếu bao nhiêu trước hạn.
import type { ItemType, TypeColor } from "./my-items";

export type Tally = { total: number; done: number };

export type GoalState = {
  /** 0–100 */
  pct: number;
  /** "3/8" hoặc "5/12 việc" */
  count: string;
  /** Còn thiếu (chỉ tiêu) / còn lại (việc). */
  left: number;
  daysLeft: number | null;
  tone: "done" | "ok" | "warn" | "late";
  text: string;
};

const dayMs = 86400e3;
const fmtDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** today: yyyy-mm-dd (giờ VN). */
export function goalState(t: Tally, target: number | null | undefined, due: string | null | undefined, today: string): GoalState {
  const goal = target && target > 0 ? target : null;
  const denom = goal ?? t.total;
  const pct = denom > 0 ? Math.min(100, Math.round((t.done / denom) * 100)) : 0;
  const left = Math.max(0, denom - t.done);
  const daysLeft = due ? Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / dayMs) : null;
  const count = goal ? `${t.done}/${goal}` : `${t.done}/${t.total} việc`;
  if (denom > 0 && left === 0) return { pct: 100, count, left, daysLeft, tone: "done", text: goal ? "Đã đủ chỉ tiêu" : "Đã xong hết" };
  if (denom === 0) return { pct: 0, count, left, daysLeft, tone: "ok", text: "Chưa có việc" };
  const what = goal ? `Còn thiếu ${left}` : `Còn ${left} việc`;
  if (daysLeft == null) return { pct, count, left, daysLeft, tone: "ok", text: what };
  if (daysLeft < 0) return { pct, count, left, daysLeft, tone: "late", text: `${what}, đã quá hạn ${fmtDay(due!)}` };
  // Cảnh báo khi phải làm nhanh hơn 1 lần / 2 tuần, hoặc còn dưới 30 ngày
  const tight = daysLeft <= 30 || left * 14 > daysLeft;
  return { pct, count, left, daysLeft, tone: tight ? "warn" : "ok", text: `${what}, hạn ${fmtDay(due!)} (còn ${daysLeft} ngày)` };
}

/** Bộ mẫu cho nghiên cứu sinh: không tự vào báo cáo tháng (in_report false). Chỉ tiêu hội thảo 8 theo lời thầy Kiên. */
export const NCS_STARTER: { name: string; color: TypeColor; children: { name: string; target?: number }[] } = {
  name: "NCS",
  color: "violet",
  children: [
    { name: "Học phần tiến sĩ" },
    { name: "Chuyên đề tiến sĩ" },
    { name: "Tiểu luận tổng quan" },
    { name: "Bài báo khoa học" },
    { name: "Hội thảo", target: 8 },
  ],
};

/** Đã có danh mục NCS (ở bất kỳ cấp nào, vd Học cá nhân › NCS). */
export const hasNcs = (types: Pick<ItemType, "name">[]) => types.some((t) => /^ncs\b|nghiên cứu sinh/i.test(t.name.trim()));
