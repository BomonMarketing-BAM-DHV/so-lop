import { describe, expect, it } from "vitest";
import { shortLabel as short } from "@/lib/tracker";
import { cleanTemplates, upsertTemplate } from "@/lib/att-templates";
import { absentOption, ATTEND_SIMPLE, attendanceToMark, presentOption, standardAttColor, cleanTracker, countByOption, cycleValue, derivePresent, markKey, setAttCount, TRACKER_PRESETS, trackerSheet } from "@/lib/tracker";

const preset = TRACKER_PRESETS[0].config;

describe("sổ theo dõi", () => {
  it("mẫu đầu đúng yêu cầu: 2 điểm danh 4 trạng thái, 2 hoạt động 3 mức tham gia, 1 ghi chú", () => {
    expect(preset.cols.map((c) => c.kind)).toEqual(["state", "state", "level", "level", "note"]);
    // thứ tự và màu chuẩn 28/12/2026: không phép đỏ, có phép cam, trễ / sớm vàng, có mặt xanh dương
    expect(preset.cols[0].options!.map((o) => o.label)).toEqual(["Nghỉ không phép", "Nghỉ có phép", "Đi trễ/về sớm", "Có mặt"]);
    expect(preset.cols[0].options!.map((o) => o.color)).toEqual(["rose", "orange", "yellow", "blue"]);
    expect(preset.cols[2].options!.map((o) => o.label)).toEqual(["Có tham gia", "Tích cực", "Đỉnh"]);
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
    expect(cycleValue(col, "cm")).toBe("tre");
    expect(cycleValue(col, "tre")).toBe("cp");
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
    expect(preset.cols[0].options!.map((o) => o.present)).toEqual([false, false, true, true]);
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
    expect(attendanceToMark(preset, false)).toEqual({ col: "dd1", v: "kp" });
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

describe("số lần điểm danh mỗi buổi + mẫu cũ", () => {
  it("mẫu cũ của Sổ theo dõi (chưa có cờ) tự nhận 2 cột Có mặt là cột điểm danh", () => {
    const old = JSON.parse(JSON.stringify({ cols: preset.cols }), (k, v) => (k === "att" || k === "present" ? undefined : v));
    const c = cleanTracker(old)!;
    expect(c.cols.filter((x) => x.att).map((x) => x.id)).toEqual(["dd1", "dd2"]);
    expect(c.cols[0].options!.map((o) => [o.label, o.present])).toEqual([["Nghỉ không phép", false], ["Nghỉ có phép", false], ["Đi trễ/về sớm", false], ["Có mặt", true]]);
    expect(c.rule).toBe("all");
    // đã lưu theo bản mới mà bỏ hết cột điểm danh thì giữ nguyên, không tự bật lại
    const off = cleanTracker(JSON.parse(JSON.stringify(c), (k, v) => (k === "att" ? undefined : v)))!;
    expect(off.cols.some((x) => x.att)).toBe(false);
  });
  it("chọn 1 hoặc 2 lần điểm danh", () => {
    const one = setAttCount(preset.cols, 1);
    expect(one.map((c) => c.label)).toEqual(["Điểm danh", "Hoạt động 1", "Hoạt động 2", "Ghi chú"]);
    const two = setAttCount(one, 2);
    expect(two.map((c) => [c.id, c.label, !!c.att])).toEqual([["dd1", "Điểm danh 1", true], ["dd2", "Điểm danh 2", true], ["hd1", "Hoạt động 1", false], ["hd2", "Hoạt động 2", false], ["gc", "Ghi chú", false]]);
    const none = setAttCount([{ id: "gc", label: "Ghi chú", kind: "note" }], 1);
    expect(none.map((c) => [c.id, !!c.att])).toEqual([["dd1", true], ["gc", false]]);
    expect(setAttCount(preset.cols, 2)).toBe(preset.cols);
  });
});

describe("màu chuẩn điểm danh + mức tham gia (28/12/2026)", () => {
  it("lớp cũ đổi màu theo nhãn khi đọc, nhãn lạ giữ màu giảng viên chọn", () => {
    const c = cleanTracker({ v: 2, rule: "all", cols: [{ id: "dd1", label: "Điểm danh", kind: "state", att: true, options: [
      { v: "cm", label: "Có mặt", color: "emerald", present: true },
      { v: "cp", label: "Nghỉ có phép", color: "amber" },
      { v: "kp", label: "Nghỉ không phép", color: "violet" },
      { v: "o1", label: "Đi trễ/về sớm", color: "blue", present: true },
      { v: "o2", label: "Vào trễ", color: "slate", present: true },
      { v: "o3", label: "Bận thi", color: "violet" },
    ] }, { id: "x", label: "Khác", kind: "state", options: [{ v: "a", label: "Có mặt", color: "emerald" }] }] })!;
    // xếp lại theo thứ tự chuẩn, nhãn lạ ("Bận thi") ở cuối
    expect(c.cols[0].options!.map((o) => [o.label, o.color])).toEqual([
      ["Nghỉ không phép", "rose"], ["Nghỉ có phép", "orange"], ["Đi trễ/về sớm", "yellow"], ["Vào trễ", "yellow"], ["Có mặt", "blue"], ["Bận thi", "violet"],
    ]);
    expect(presentOption(c.cols[0])?.label).toBe("Có mặt");
    expect(absentOption(c.cols[0])?.label).toBe("Nghỉ không phép");
    // bấm ô: có mặt trước, rồi trễ / sớm, có phép, không phép, nhãn lạ
    const order: string[] = [];
    for (let v = cycleValue(c.cols[0], undefined); v; v = cycleValue(c.cols[0], v)) order.push(c.cols[0].options!.find((o) => o.v === v)!.label);
    expect(order).toEqual(["Có mặt", "Đi trễ/về sớm", "Vào trễ", "Nghỉ có phép", "Nghỉ không phép", "Bận thi"]);
    // cột không phải điểm danh: giữ nguyên
    expect(c.cols[1].options![0].color).toBe("emerald");
  });
  it("mức hoạt động đặt tên theo màu (mẫu lớp thầy Hải) đổi thành Có tham gia / Tích cực / Đỉnh", () => {
    const c = cleanTracker({ v: 2, cols: [{ id: "hd1", label: "Hoạt động 1", kind: "level", options: [
      { v: "m1", label: "Xanh lá", color: "emerald" }, { v: "m2", label: "Xanh ngọc", color: "teal" }, { v: "m3", label: "Xanh dương", color: "blue" },
    ] }] })!;
    expect(c.cols[0].options!.map((o) => [o.v, o.label, o.color])).toEqual([["m1", "Có tham gia", "emerald"], ["m2", "Tích cực", "teal"], ["m3", "Đỉnh", "blue"]]);
  });
  it("standardAttColor", () => {
    expect(standardAttColor("Vắng")).toBe("rose");
    expect(standardAttColor("Vắng có phép")).toBe("orange");
    expect(standardAttColor("Về sớm")).toBe("yellow");
    expect(standardAttColor("Có")).toBeNull();
  });
});
