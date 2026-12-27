// Tiến độ theo danh mục việc + chỉ tiêu đếm (0049). Danh mục nhiều cấp (0025 / 0026) làm phân cấp:
// Nhóm lớn (vd NCS) › Hạng mục (môn học phần, bài báo, hội thảo…) › Việc con. Mỗi danh mục tính số việc xong / tổng
// gồm cả mục con; danh mục có chỉ tiêu thì tính số việc xong / chỉ tiêu và còn thiếu bao nhiêu trước hạn.
import { subtreeIds } from "./tree";
import type { ItemType, TypeColor } from "./my-items";

export type Tally = { total: number; done: number };
export type TypeCountRow = { type_id: string; done: boolean };

/** Đếm việc (task) theo danh mục, cộng dồn từ mục con lên mục cha. */
export function rollup(types: Pick<ItemType, "id" | "parent_id" | "name" | "sort_order">[], rows: TypeCountRow[]): Map<string, Tally> {
  const own = new Map<string, Tally>();
  for (const r of rows) {
    const t = own.get(r.type_id) ?? { total: 0, done: 0 };
    t.total++;
    if (r.done) t.done++;
    own.set(r.type_id, t);
  }
  const out = new Map<string, Tally>();
  for (const t of types) {
    const ids = subtreeIds(t.id, types);
    const sum = { total: 0, done: 0 };
    for (const id of ids) {
      const x = own.get(id);
      if (x) { sum.total += x.total; sum.done += x.done; }
    }
    out.set(t.id, sum);
  }
  return out;
}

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

export const hasNcs = (types: Pick<ItemType, "name" | "parent_id">[]) =>
  types.some((t) => !t.parent_id && /^ncs\b|nghiên cứu sinh/i.test(t.name.trim()));
