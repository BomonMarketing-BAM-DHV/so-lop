import { describe, expect, it } from "vitest";
import { boardOf, crumbsOf, deleteOps, entryNoun, entryWhen, goalLists, goalVerb, groupsOf, heightOf, mergeOps, mergeTargets, moveTargets, ncsDuplicate, ncsMove, parseCardInput, parseGoalName, uniqueName } from "@/lib/project-board";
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

describe("sửa cây danh mục trên bảng", () => {
  const types = [
    T("hoc", null, "Học cá nhân"), T("ths", "hoc", "Học thạc sĩ"), T("hncs", "hoc", "Học Nghiên cứu sinh"), T("ncs", "hoc", "NCS"),
    T("hp", "ncs", "Học phần tiến sĩ"), T("ht", "ncs", "Hội thảo", 2, 8), T("bb", "ncs", "Bài báo", 3), T("ht2", "hncs", "hội thảo"), T("ktl", "hncs", "Kinh tế định lượng"),
    T("gd", null, "Giảng dạy"),
  ];

  it("xoá: mục con và việc lên mục cha, tên trùng thì thêm số", () => {
    const t2 = [...types, T("x", "hoc", "Học phần tiến sĩ")];
    expect(deleteOps("ncs", t2)).toEqual([
      { op: "parent", id: "hp", parent_id: "hoc", name: "Học phần tiến sĩ (2)" },
      { op: "parent", id: "ht", parent_id: "hoc", name: "Hội thảo" },
      { op: "parent", id: "bb", parent_id: "hoc", name: "Bài báo" },
      { op: "items", from: "ncs", to: "hoc" },
      { op: "delete", id: "ncs" },
    ]);
    expect(deleteOps("gd", types)).toEqual([{ op: "items", from: "gd", to: null }, { op: "delete", id: "gd" }]);
    expect(uniqueName("A", [{ name: "a" }, { name: "A (2)" }])).toBe("A (3)");
  });

  it("gộp NCS trùng: mục con trùng tên gộp vào nhau, còn lại chuyển sang", () => {
    expect(ncsDuplicate(types)).toMatchObject({ src: { id: "hncs" }, dst: { id: "ncs" } });
    expect(mergeOps("hncs", "ncs", types)).toEqual([
      { op: "items", from: "ht2", to: "ht" }, { op: "delete", id: "ht2" },
      { op: "parent", id: "ktl", parent_id: "ncs", name: "Kinh tế định lượng" },
      { op: "items", from: "hncs", to: "ncs" }, { op: "delete", id: "hncs" },
    ]);
    expect(ncsDuplicate(types.filter((t) => t.id !== "hncs" && t.parent_id !== "hncs"))).toBeNull();
  });

  it("chuyển / gộp: không vào chính nó, không quá 5 cấp", () => {
    expect(moveTargets("ncs", types).map((t) => t.id)).toEqual(["ths", "hncs", "ht2", "ktl", "gd"]);
    const deep = [T("a", null), T("b", "a"), T("c", "b"), T("d", "c"), T("e", "d"), T("f", null), T("g", "f")];
    expect(moveTargets("f", deep).map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(mergeTargets("f", deep).map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
    expect(heightOf("hoc", types)).toBe(3);
  });

  it("gõ nhanh trong thẻ: hạn tuỳ chọn, link nộp", () => {
    const a = parseCardInput("Bài 2 hồi quy t6 9h https://lms.ufm.edu.vn/nop?id=3", "2026-12-27");
    expect(a).toMatchObject({ title: "Bài 2 hồi quy", location: "https://lms.ufm.edu.vn/nop?id=3", all_day: false, starts_at: "2027-01-01T02:00:00.000Z" });
    expect(parseCardInput("Đọc chương 3", "2026-12-27")).toMatchObject({ starts_at: null, location: null });
    expect([goalVerb("Hội thảo"), goalVerb("Bài báo khoa học")]).toEqual(["dự", "xong"]);
  });
});

describe("gõ nhanh hạng mục đếm số lần", () => {
  it("tách tên và số lần", () => {
    expect(parseGoalName("Hội thảo x8")).toEqual({ name: "Hội thảo", target: 8 });
    expect(parseGoalName(" Bài báo  ×2 ")).toEqual({ name: "Bài báo", target: 2 });
    expect(parseGoalName("Seminar 10 lần")).toEqual({ name: "Seminar", target: 10 });
    expect(parseGoalName("Bài báo khoa học x 3")).toEqual({ name: "Bài báo khoa học", target: 3 });
    expect(parseGoalName("Kinh tế định lượng")).toEqual({ name: "Kinh tế định lượng", target: null });
    expect(parseGoalName("Chương 2")).toEqual({ name: "Chương 2", target: null });
    expect(parseGoalName("x8")).toEqual({ name: "x8", target: null });
  });
});
