import { describe, expect, it } from "vitest";
import { asLevel, countLevels, LEVELS, levelInfo, toggleLevel, type Level } from "@/lib/participation";

describe("mức tham gia hoạt động", () => {
  it("3 mức đúng tên và màu thầy chốt", () => {
    expect(LEVELS.map((l) => [l.label, l.color])).toEqual([["Có tham gia", "emerald"], ["Tích cực", "teal"], ["Đỉnh", "blue"]]);
  });
  it("đọc mức từ database", () => {
    expect(asLevel(2)).toBe(2);
    expect(asLevel("3")).toBe(3);
    expect(asLevel(0)).toBeNull();
    expect(asLevel(null)).toBeNull();
    expect(levelInfo(1)?.label).toBe("Có tham gia");
    expect(levelInfo(9)).toBeNull();
  });
  it("bấm lại đúng mức thì bỏ chấm", () => {
    expect(toggleLevel(null, 2)).toBe(2);
    expect(toggleLevel(2, 3)).toBe(3);
    expect(toggleLevel(3, 3)).toBeNull();
  });
  it("đếm theo mức, chỉ tính bạn đang trong lớp", () => {
    const m = new Map<string, Level>([["a", 1], ["b", 3], ["c", 3], ["x", 2]]);
    expect(countLevels(m, ["a", "b", "c", "d"])).toEqual({ by: { 1: 1, 2: 0, 3: 2 }, none: 1 });
  });
});
