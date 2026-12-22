import { describe, expect, it } from "vitest";
import { short } from "@/components/tracker-tab";
import { cleanTemplates, upsertTemplate } from "@/lib/att-templates";
import { ATTEND_SIMPLE, attendanceToMark, cleanTracker, countByOption, cycleValue, derivePresent, markKey, TRACKER_PRESETS, trackerSheet } from "@/lib/tracker";

const preset = TRACKER_PRESETS[0].config;

describe("sổ theo dõi", () => {
  it("mẫu đầu đúng yêu cầu: 2 điểm danh 3 trạng thái, 2 hoạt động 3 màu, 1 ghi chú", () => {
    expect(preset.cols.map((c) => c.kind)).toEqual(["state", "state", "level", "level", "note"]);
    expect(preset.cols[0].options!.map((o) => o.label)).toEqual(["Có mặt", "Nghỉ có phép", "Nghỉ không phép"]);
    expect(preset.cols[2].options!.map((o) => o.color)).toEqual(["emerald", "teal", "blue"]);
    expect(cleanTracker(preset)).toEqual(preset);
  });
  it("chuẩn hoá: bỏ cột hỏng, mã trùng thì đặt lại, màu lạ thành xám", () => {
    const c = cleanTracker({ cols: [
      { id: "a", label: " Cột A ", kind: "state", options: [{ v: "x", label: "X", color: "hong" }] },
      { id: "a", label: "Trùng mã", kind: "note" },
      { id: "b", label: "", kind: "note" },
      { id: "c", label: "Không lựa chọn", kind: "level", options: [] },
      "rác",
    ] });
    expect(c!.cols.map((x) => [x.id, x.label])).toEqual([["a", "Cột A"], ["c1", "Trùng mã"]]);
    expect(c!.cols[0].options![0].color).toBe("slate");
    expect(cleanTracker({ cols: [] })).toBeNull();
    expect(cleanTracker(null)).toBeNull();
  });
  it("bấm ô xoay vòng các lựa chọn rồi trống", () => {
    const col = preset.cols[0];
    expect(cycleValue(col, undefined)).toBe("cm");
    expect(cycleValue(col, "cm")).toBe("cp");
    expect(cycleValue(col, "kp")).toBeNull();
  });
  it("đếm và xuất bảng", () => {
    const m = new Map([[markKey("s1", "e1", "dd1"), "kp"], [markKey("s2", "e1", "dd1"), "kp"], [markKey("s1", "e1", "gc"), "Trễ"]]);
    expect(countByOption(preset.cols[0], ["s1", "s2"], "e1", m)).toEqual({ kp: 2 });
    const { header, rows } = trackerSheet(preset, [{ id: "s1", no: 1, date: null }], [{ id: "e1", code: "SV1", name: "A" }], m);
    expect(header.slice(0, 4)).toEqual(["STT", "MSSV", "Họ tên", "B1 · Điểm danh 1"]);
    expect(rows[0]).toEqual([1, "SV1", "A", "Nghỉ không phép", "", "", "", "Trễ"]);
  });
  it("nhãn ngắn trong ô", () => {
    expect(short("Nghỉ có phép")).toBe("NCP");
    expect(short("Có mặt")).toBe("CM");
    expect(short("Có")).toBe("Có");
  });
});

describe("điểm danh theo mẫu (gộp 22/12/2026)", () => {
  it("mẫu anh Hải: 2 cột điểm danh vào điểm, Có mặt là có mặt", () => {
    expect(preset.cols.filter((c) => c.att).map((c) => c.id)).toEqual(["dd1", "dd2"]);
    expect(preset.cols[0].options!.map((o) => o.present)).toEqual([true, false, false]);
    expect(preset.rule).toBe("all");
  });
  it("suy ra có mặt / vắng từ các cột điểm danh", () => {
    const m = (a?: string, b?: string) => {
      const x = new Map<string, string>();
      if (a) x.set(markKey("s", "e", "dd1"), a);
      if (b) x.set(markKey("s", "e", "dd2"), b);
      return x;
    };
    expect(derivePresent(preset, "s", "e", m())).toBeNull();
    expect(derivePresent(preset, "s", "e", m("cm"))).toBe(true); // mới điểm danh đầu giờ
    expect(derivePresent(preset, "s", "e", m("cm", "kp"))).toBe(false); // về sớm
    expect(derivePresent(preset, "s", "e", m("cp", "cp"))).toBe(false);
    const any = { ...preset, rule: "any" as const };
    expect(derivePresent(any, "s", "e", m("cm", "kp"))).toBe(true);
    // ghi chú / hoạt động không ảnh hưởng
    const x = m();
    x.set(markKey("s", "e", "hd1"), "m1");
    expect(derivePresent(preset, "s", "e", x)).toBeNull();
  });
  it("điểm danh QR / cũ hiện vào cột điểm danh đầu", () => {
    expect(attendanceToMark(preset, true)).toEqual({ col: "dd1", v: "cm" });
    expect(attendanceToMark(preset, false)).toEqual({ col: "dd1", v: "cp" });
    expect(attendanceToMark(ATTEND_SIMPLE, false)).toEqual({ col: "dd1", v: "v" });
  });
  it("chuẩn hoá giữ cờ điểm danh; cột điểm danh không có lựa chọn có mặt thì lấy lựa chọn đầu", () => {
    const c = cleanTracker({ rule: "any", cols: [{ id: "a", label: "ĐD", kind: "state", att: true, options: [{ v: "x", label: "X", color: "emerald" }, { v: "y", label: "Y", color: "rose" }] }, { id: "n", label: "GC", kind: "note", att: true }] })!;
    expect(c.rule).toBe("any");
    expect(c.cols[0].att).toBe(true);
    expect(c.cols[0].options!.map((o) => o.present)).toEqual([true, false]);
    expect(c.cols[1].att).toBeUndefined();
    expect(cleanTracker({ cols: [{ id: "n", label: "GC", kind: "note" }] })!.rule).toBeUndefined();
  });
  it("mẫu riêng của giảng viên: tối đa 4, 1 mẫu mặc định, cùng tên thì thay", () => {
    let l = cleanTemplates([{ name: "A", config: preset, def: true }, { name: "B", config: ATTEND_SIMPLE, def: true }, { name: "", config: preset }, { name: "C", config: { cols: [] } }]);
    expect(l.map((t) => [t.name, !!t.def])).toEqual([["A", true], ["B", false]]);
    l = upsertTemplate(l, { name: "B", config: preset, def: true });
    expect(l.map((t) => [t.name, !!t.def])).toEqual([["B", true], ["A", false]]);
    for (const n of ["C", "D", "E"]) l = upsertTemplate(l, { name: n, config: ATTEND_SIMPLE });
    expect(l.map((t) => t.name)).toEqual(["E", "D", "C", "B"]);
  });
});
