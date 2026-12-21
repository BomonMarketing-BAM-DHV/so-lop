import { describe, expect, it } from "vitest";
import { short } from "@/components/tracker-tab";
import { cleanTracker, countByOption, cycleValue, markKey, TRACKER_PRESETS, trackerSheet } from "@/lib/tracker";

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
