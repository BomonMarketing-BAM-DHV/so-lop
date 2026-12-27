import { describe, expect, it } from "vitest";
import { goalState, hasNcs, rollup } from "@/lib/goals";

const T = (id: string, parent_id: string | null, name = id) => ({ id, parent_id, name, sort_order: 0 });
const types = [T("ncs", null, "NCS"), T("hp", "ncs"), T("ht", "ncs"), T("kt", "hp"), T("hv", null, "Hùng Vương")];

describe("tiến độ và chỉ tiêu", () => {
  it("cộng dồn việc từ mục con lên nhóm lớn", () => {
    const m = rollup(types, [
      { type_id: "kt", done: true }, { type_id: "kt", done: false }, { type_id: "hp", done: true },
      { type_id: "ht", done: true }, { type_id: "ht", done: true }, { type_id: "hv", done: false },
    ]);
    expect(m.get("kt")).toEqual({ total: 2, done: 1 });
    expect(m.get("hp")).toEqual({ total: 3, done: 2 });
    expect(m.get("ncs")).toEqual({ total: 5, done: 4 });
    expect(m.get("hv")).toEqual({ total: 1, done: 0 });
  });

  it("chỉ tiêu đếm: còn thiếu, hạn, cảnh báo", () => {
    const today = "2026-12-27";
    expect(goalState({ total: 3, done: 3 }, 8, "2028-06-30", today)).toMatchObject({ pct: 38, count: "3/8", left: 5, tone: "ok", text: "Còn thiếu 5, hạn 30/06/2028 (còn 551 ngày)" });
    expect(goalState({ total: 3, done: 3 }, 8, "2027-01-20", today)).toMatchObject({ tone: "warn", daysLeft: 24 });
    expect(goalState({ total: 2, done: 2 }, 8, "2026-12-01", today)).toMatchObject({ tone: "late" });
    expect(goalState({ total: 9, done: 8 }, 8, null, today)).toMatchObject({ pct: 100, tone: "done", text: "Đã đủ chỉ tiêu" });
    expect(goalState({ total: 4, done: 1 }, null, null, today)).toMatchObject({ pct: 25, count: "1/4 việc", text: "Còn 3 việc" });
    expect(goalState({ total: 0, done: 0 }, null, null, today)).toMatchObject({ pct: 0, text: "Chưa có việc" });
  });

  it("nhận ra đã có nhóm NCS", () => {
    expect(hasNcs(types)).toBe(true);
    expect(hasNcs([T("a", null, "Nghiên cứu sinh UFM")])).toBe(true);
    expect(hasNcs([T("a", null, "Nghiên cứu"), T("b", "a", "NCS")])).toBe(false);
  });
});
