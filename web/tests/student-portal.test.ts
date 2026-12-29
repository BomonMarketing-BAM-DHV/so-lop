import { describe, expect, it } from "vitest";
import { pendingAssignments, todoItems } from "@/components/student/student-todo";
import { attLabel } from "@/components/student/student-sections";

const NOW = Date.parse("2026-12-28T05:00:00Z");
const asg = (id: string, due: string | null, extra: Partial<{ mode: string; allow_late: boolean }> = {}) =>
  ({ id, no: 1, title: `Bài ${id}`, kind: "individual", due_at: due, mode: "file", allow_late: true, ...extra });

describe("Việc cần làm của sinh viên", () => {
  it("bỏ bài đã nộp, bài nộp trên lớp, bài đã khoá; gần hạn lên trước, không hạn cuối", () => {
    const l = [
      asg("a", "2026-12-30T10:00:00Z"),
      asg("b", null),
      asg("c", "2026-12-28T09:00:00Z"),
      asg("d", "2026-12-29T00:00:00Z", { mode: "offline" }),
      asg("e", "2026-12-27T00:00:00Z", { allow_late: false }),
      asg("f", "2026-12-29T00:00:00Z"),
    ];
    expect(pendingAssignments(l, new Set(["f"]), NOW).map((x) => x.id)).toEqual(["c", "a", "b"]);
  });

  it("chưa có nhóm thì việc chọn nhóm đứng đầu; bài trong 2 ngày là gấp", () => {
    const t = todoItems({ asgs: [asg("a", "2027-01-10T00:00:00Z"), asg("c", "2026-12-28T09:00:00Z")], submitted: new Set(), needGroup: true, groupLabel: "nhóm giữa kỳ", now: NOW });
    expect(t.map((x) => [x.key, x.tab, x.urgent])).toEqual([["nhom", "nhom", true], ["c", "bt", true], ["a", "bt", false]]);
    expect(t[0].title).toBe("Chọn nhóm giữa kỳ");
  });

  it("không có gì thì danh sách rỗng (thẻ không hiện)", () => {
    expect(todoItems({ asgs: [], submitted: new Set(), needGroup: false, groupLabel: "", now: NOW })).toEqual([]);
  });
});

describe("Điểm danh trên Cổng sinh viên", () => {
  const row = (present: boolean | null, source: string | null = null, date = "2026-12-21") => ({ no: 1, date, counted: true, present, source });
  it("cùng màu với sổ của giảng viên", () => {
    expect(attLabel(row(true), [], "2026-12-28")).toEqual({ text: "Có mặt", color: "blue" });
    expect(attLabel(row(true, "qr"), [], "2026-12-28").text).toBe("Có mặt (QR)");
    expect(attLabel(row(false), [], "2026-12-28")).toEqual({ text: "Nghỉ không phép", color: "rose" });
    expect(attLabel(row(false), [{ type: "leave", for_date: "2026-12-21" }], "2026-12-28")).toEqual({ text: "Nghỉ có phép", color: "orange" });
    expect(attLabel(row(true), [{ type: "late", for_date: "2026-12-21" }], "2026-12-28")).toEqual({ text: "Đi trễ", color: "yellow" });
    // đơn của ngày khác không ảnh hưởng
    expect(attLabel(row(false), [{ type: "leave", for_date: "2026-12-14" }], "2026-12-28").color).toBe("rose");
  });
  it("buổi đã qua chưa ghi / buổi sắp tới", () => {
    expect(attLabel(row(null), [], "2026-12-28")).toEqual({ text: "Chưa ghi", color: null });
    expect(attLabel(row(null, null, "2027-01-04"), [], "2026-12-28")).toEqual({ text: "", color: null });
  });
});

import { presentationPlan } from "@/components/student/student-presentations";

describe("Chủ đề thuyết trình trên Cổng sinh viên", () => {
  it("xếp theo buổi, chưa xếp buổi để cuối, bỏ nhóm chưa có gì", () => {
    const g = (id: string, name: string, topic: string | null, s: number | null) => ({ id, name, topic, present_session: s });
    const plan = presentationPlan([
      g("a", "Nhóm 10", "Vinamilk", 3), g("b", "Nhóm 2", "Highlands", 3), g("c", "Nhóm 1", "Biti's", 2),
      g("d", "Nhóm 4", null, null), g("e", "Đề tài 1", "Grab", null),
    ]);
    expect(plan.map((p) => [p.no, p.items.map((x) => x.id)])).toEqual([[2, ["c"]], [3, ["b", "a"]], [null, ["e"]]]);
  });
});
