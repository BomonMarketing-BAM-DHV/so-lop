import { describe, expect, it } from "vitest";
import { boardOf, entryWhen, groupsOf, parseCardInput, slotsOf } from "@/lib/project-board";
import type { ItemType, MyItem } from "@/lib/my-items";

const T = (id: string, parent_id: string | null, name = id, sort_order = 0): ItemType => ({ id, parent_id, name, sort_order, color: "violet", in_report: false });
const I = (id: string, type_id: string | null, starts_at: string | null = null, done = false): MyItem => ({
  id, kind: "task", title: id, notes: null, starts_at, ends_at: null, all_day: false, location: null, priority: "normal",
  done_at: done ? "2026-12-01T00:00:00Z" : null, source: "manual", mail_id: null, created_at: "2026-12-01T00:00:00Z", type_id, status: done ? "done" : "todo", in_report: false,
});
const types = [T("ncs", null, "NCS"), T("ktl", "ncs", "Kinh tế định lượng", 1), T("ht", "ncs", "Hội thảo", 2), T("b1", "ktl", "Bài tập"), T("hv", null, "Hùng Vương", 1), T("x", null, "Trống")];

describe("xem theo dự án", () => {
  it("chia việc vào thẻ hạng mục, gom việc mục cháu, việc chung lên đầu", () => {
    const items = [I("bai2", "b1", "2027-01-08T02:00:00Z"), I("bai1", "ktl", "2027-01-01T02:00:00Z"), I("doc", "ncs"), I("ht1", "ht", null, true)];
    const cards = boardOf("ncs", types, items);
    expect(cards.map((c) => [c.type?.name ?? "Việc chung", c.items.map((i) => i.id)])).toEqual([
      ["Việc chung", ["doc"]], ["Kinh tế định lượng", ["bai1", "bai2"]], ["Hội thảo", ["ht1"]],
    ]);
    expect(groupsOf(types, [I("a", "hv")]).map((g) => g.name)).toEqual(["NCS", "Hùng Vương"]);
  });

  it("đọc câu gõ trong thẻ: hạn tuỳ chọn, link nộp", () => {
    const today = "2026-12-27"; // CN
    const a = parseCardInput("Bài 2 hồi quy t6 9h https://lms.ufm.edu.vn/nop?id=3", today);
    expect(a).toMatchObject({ title: "Bài 2 hồi quy", location: "https://lms.ufm.edu.vn/nop?id=3", all_day: false });
    expect(a.starts_at).toBe("2027-01-01T02:00:00.000Z");
    expect(parseCardInput("Đọc tài liệu chương 3", today)).toMatchObject({ title: "Đọc tài liệu chương 3", starts_at: null, location: null });
  });

  it("ô chỉ tiêu: ngày giờ tuỳ chọn, đếm ô trống", () => {
    expect(entryWhen(null, "9:00")).toEqual({ starts_at: null, all_day: false });
    expect(entryWhen("2027-03-05", "08:30").starts_at).toBe("2027-03-05T01:30:00.000Z");
    expect(entryWhen("2027-03-05", null).all_day).toBe(true);
    const s = slotsOf([I("a", "ht", null, true), I("b", "ht", "2027-03-05T01:30:00Z"), I("c", "ht", "2026-10-01T01:00:00Z", true)], 8);
    expect([s.done.map((i) => i.id), s.planned.map((i) => i.id), s.empty]).toEqual([["c", "a"], ["b"], 5]);
  });
});
