import { describe, expect, it } from "vitest";
import { AUTO_REASON, cellsForRequest, kindsInMarks, planReqSync, reqKindOfLabel } from "@/lib/att-requests";
import { defaultSessionDate } from "@/components/student/student-sections";
import { cleanTracker, markKey, TRACKER_PRESETS, type TrackerConfig } from "@/lib/tracker";

// Mẫu của lớp 2621701902: 1 cột điểm danh 5 trạng thái.
const ONE = cleanTracker({
  v: 2, rule: "all",
  cols: [{ id: "dd1", att: true, kind: "state", label: "Điểm danh", options: [
    { v: "cm", color: "emerald", label: "Có mặt", present: true },
    { v: "v", color: "rose", label: "Vắng không phép" },
    { v: "o1", color: "violet", label: "Vắng có phép" },
    { v: "o2", color: "blue", label: "Về sớm" },
    { v: "o3", color: "blue", label: "Vào trễ" },
  ] }],
}) as TrackerConfig;
const TWO = TRACKER_PRESETS[0].config; // 2 điểm danh (Có mặt / Đi trễ/về sớm / Nghỉ có phép / Nghỉ không phép)

describe("reqKindOfLabel", () => {
  it("nhận trễ / sớm / có phép theo nhãn, bỏ không phép", () => {
    expect(reqKindOfLabel("Vào trễ")).toBe("late");
    expect(reqKindOfLabel("Đi trễ")).toBe("late");
    expect(reqKindOfLabel("Về sớm")).toBe("early");
    expect(reqKindOfLabel("Vắng có phép")).toBe("leave");
    expect(reqKindOfLabel("Nghỉ có phép")).toBe("leave");
    expect(reqKindOfLabel("Vắng không phép")).toBeNull();
    expect(reqKindOfLabel("Nghỉ không phép")).toBeNull();
    expect(reqKindOfLabel("Có mặt")).toBeNull();
    expect(reqKindOfLabel("Trễ")).toBe("late");
  });
});

describe("cellsForRequest", () => {
  it("1 cột điểm danh: đổi đúng lựa chọn", () => {
    expect(cellsForRequest(ONE, "late")).toEqual([{ col: "dd1", v: "o3" }]);
    expect(cellsForRequest(ONE, "early")).toEqual([{ col: "dd1", v: "o2" }]);
    expect(cellsForRequest(ONE, "leave")).toEqual([{ col: "dd1", v: "o1" }]);
  });
  it("2 cột điểm danh: xin phép vắng → cả 2 cột; trễ → cột đầu, sớm → cột cuối (lựa chọn chung Đi trễ/về sớm)", () => {
    expect(cellsForRequest(TWO, "leave")).toEqual([{ col: "dd1", v: "cp" }, { col: "dd2", v: "cp" }]);
    expect(cellsForRequest(TWO, "late")).toEqual([{ col: "dd1", v: "tre" }]);
    expect(cellsForRequest(TWO, "early")).toEqual([{ col: "dd2", v: "tre" }]);
  });
  it("mẫu không có lựa chọn trễ thì bỏ qua", () => {
    const noLate = cleanTracker({ v: 2, cols: [{ id: "dd1", att: true, kind: "state", label: "Điểm danh", options: [
      { v: "cm", color: "blue", label: "Có mặt", present: true }, { v: "v", color: "rose", label: "Vắng" },
    ] }] }) as TrackerConfig;
    expect(cellsForRequest(noLate, "late")).toEqual([]);
  });
});

describe("planReqSync", () => {
  const m = (v: string) => new Map([[markKey("s", "e", "dd1"), v]]);
  it("bấm Vào trễ: chưa có đơn → ghi đơn; có đơn chờ duyệt → duyệt", () => {
    expect(planReqSync(kindsInMarks(ONE, "s", "e", m("o3")), [])).toEqual({ insert: ["late"], approve: [], remove: [] });
    expect(planReqSync(kindsInMarks(ONE, "s", "e", m("o3")), [{ id: "r1", type: "late", status: "pending", reason: "kẹt xe" }]))
      .toEqual({ insert: [], approve: ["r1"], remove: [] });
  });
  it("đổi sang Có mặt: gỡ đơn app tự ghi, giữ đơn sinh viên gửi", () => {
    const ex = [
      { id: "a", type: "late", status: "approved", reason: AUTO_REASON },
      { id: "b", type: "leave", status: "approved", reason: "ốm" },
      { id: "c", type: "bonus", status: "approved", reason: AUTO_REASON },
    ];
    expect(planReqSync(kindsInMarks(ONE, "s", "e", m("cm")), ex)).toEqual({ insert: [], approve: [], remove: ["a"] });
  });
  it("đơn đã từ chối không tính là còn hiệu lực", () => {
    expect(planReqSync(kindsInMarks(ONE, "s", "e", m("o1")), [{ id: "x", type: "leave", status: "rejected", reason: null }]))
      .toEqual({ insert: ["leave"], approve: [], remove: [] });
  });
});

describe("defaultSessionDate", () => {
  const l = [{ no: 1, date: "2026-12-17" }, { no: 2, date: "2026-12-24" }, { no: 3, date: "2026-12-31" }];
  it("hôm nay → buổi hôm nay; giữa 2 buổi → buổi sắp tới; hết buổi → buổi cuối", () => {
    expect(defaultSessionDate(l, "2026-12-24")).toBe("2026-12-24");
    expect(defaultSessionDate(l, "2026-12-25")).toBe("2026-12-31");
    expect(defaultSessionDate(l, "2027-02-01")).toBe("2026-12-31");
    expect(defaultSessionDate([], "2026-12-24")).toBe("2026-12-24");
  });
});
