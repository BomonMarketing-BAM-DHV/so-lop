import { describe, expect, it } from "vitest";
import { boardOf, crumbsOf, entryNoun, entryWhen, goalLists, groupsOf, ncsMove } from "@/lib/project-board";
import type { ItemType, MyItem } from "@/lib/my-items";

const T = (id: string, parent_id: string | null, name = id, sort_order = 0, target?: number): ItemType => ({ id, parent_id, name, sort_order, color: "violet", in_report: false, target });
const I = (id: string, type_id: string | null, starts_at: string | null = null, done = false): MyItem => ({
  id, kind: "task", title: id, notes: null, starts_at, ends_at: null, all_day: false, location: null, priority: "normal",
  done_at: done ? "2026-12-01T00:00:00Z" : null, source: "manual", mail_id: null, created_at: "2026-12-01T00:00:00Z", type_id, status: done ? "done" : "todo", in_report: false,
});

describe("xem theo dự án", () => {
  const types = [
    T("hoc", null, "Học cá nhân", 3), T("ncs", "hoc", "NCS", 1), T("ta", "hoc", "Tiếng Anh", 2),
    T("ktl", "ncs", "Kinh tế định lượng", 1), T("ht", "ncs", "Hội thảo", 2, 8), T("b1", "ktl", "Bài tập"),
    T("gd", null, "Giảng dạy", 1), T("x", null, "Trống", 2),
  ];

  it("mục có mục con thành thẻ mở được, gom việc mục cháu, việc chung lên đầu", () => {
    const items = [I("bai2", "b1", "2027-01-08T02:00:00Z"), I("bai1", "ktl", "2027-01-01T02:00:00Z"), I("doc", "ncs"), I("ht1", "ht", null, true), I("ielts", "ta")];
    expect(boardOf("hoc", types, items).map((c) => [c.type?.name, c.kind, c.items.length])).toEqual([["NCS", "folder", 4], ["Tiếng Anh", "tasks", 1]]);
    expect(boardOf("ncs", types, items).map((c) => [c.type?.name ?? "Việc chung", c.kind, c.items.map((i) => i.id)])).toEqual([
      ["Việc chung", "tasks", ["doc"]], ["Kinh tế định lượng", "folder", ["bai1", "bai2"]], ["Hội thảo", "goal", ["ht1"]],
    ]);
    expect(groupsOf(types, [I("a", "gd")]).map((g) => g.name)).toEqual(["Giảng dạy", "Học cá nhân"]);
    expect(crumbsOf("ht", types).map((t) => t.name)).toEqual(["Học cá nhân", "NCS", "Hội thảo"]);
  });

  it("gợi ý chuyển NCS ở gốc vào Học cá nhân", () => {
    const flat = [T("hoc", null, "Học cá nhân"), T("ncs", null, "NCS"), T("gd", null, "Giảng dạy")];
    expect(ncsMove(flat)).toMatchObject({ ncs: { id: "ncs" }, into: { id: "hoc" } });
    expect(ncsMove(types)).toBeNull();
    expect(ncsMove([T("ncs", null, "NCS")])).toBeNull();
  });

  it("ngày giờ tuỳ chọn, chia đã dự / sắp dự", () => {
    expect(entryWhen(null, "9:00")).toEqual({ starts_at: null, all_day: false });
    expect(entryWhen("2027-03-05", "08:30").starts_at).toBe("2027-03-05T01:30:00.000Z");
    expect(entryWhen("2027-03-05", null).all_day).toBe(true);
    const s = goalLists([I("a", "ht", null, true), I("b", "ht", "2027-03-05T01:30:00Z"), I("c", "ht", "2026-10-01T01:00:00Z", true)]);
    expect([s.done.map((i) => i.id), s.planned.map((i) => i.id)]).toEqual([["c", "a"], ["b"]]);
    expect(entryNoun("Hội thảo")).toBe("hội thảo");
  });
});
