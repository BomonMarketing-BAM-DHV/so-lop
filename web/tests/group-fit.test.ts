import { describe, expect, it } from "vitest";
import { fitCaps, fitOpen, fitPlan, fitText } from "@/lib/group-fit";

describe("tối đa mỗi nhóm tự khớp sĩ số", () => {
  it("60 SV ÷ 8 nhóm → 4 nhóm 8 bạn, 4 nhóm 7 bạn", () => {
    const p = fitPlan(60, 8)!;
    expect(p).toEqual({ n: 60, k: 8, big: 8, small: 7, nBig: 4, nSmall: 4 });
    expect(fitText(p)).toBe("60 SV ÷ 8 nhóm → 4 nhóm 8 bạn, 4 nhóm 7 bạn");
    expect(fitText(fitPlan(61, 8)!)).toBe("61 SV ÷ 8 nhóm → 5 nhóm 8 bạn, 3 nhóm 7 bạn");
    expect(fitText(fitPlan(64, 8)!)).toBe("64 SV ÷ 8 nhóm → 8 nhóm 8 bạn");
    expect(fitText(fitPlan(5, 8)!)).toBe("5 SV ÷ 8 nhóm → 5 nhóm 1 bạn, 3 nhóm trống");
    expect(fitPlan(0, 8)).toBeNull();
  });
  it("còn suất nhóm lớn thì nhóm nào cũng lên được số lớn; hết suất thì dừng ở số nhỏ", () => {
    const p = fitPlan(60, 8)!;
    expect(fitCaps(p, [3, 1, 2, 2, 2, 1, 1, 0])).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    // đã có 4 nhóm 8 bạn: các nhóm khác tối đa 7
    const m = [8, 8, 8, 8, 7, 6, 5, 2];
    expect(fitCaps(p, m)).toEqual([8, 8, 8, 8, 7, 7, 7, 7]);
    expect(fitOpen(p, m, 4)).toBe(false);
    expect(fitOpen(p, m, 5)).toBe(true);
    // tổng chỗ đúng bằng sĩ số khi đủ người
    expect(fitCaps(p, m).reduce((a, b) => a + b, 0)).toBe(60);
  });
  it("không rút ai: nhóm đang vượt giữ số đang có và không nhận thêm", () => {
    const p = fitPlan(60, 8)!;
    expect(fitCaps(p, [9, 0, 0, 0, 0, 0, 0, 0])[0]).toBe(9);
    expect(fitOpen(p, [9, 0, 0, 0, 0, 0, 0, 0], 0)).toBe(false);
  });
  it("chia hết: mọi nhóm cùng số", () => {
    const p = fitPlan(56, 8)!;
    expect(fitCaps(p, [7, 3, 0, 0, 0, 0, 0, 0])).toEqual([7, 7, 7, 7, 7, 7, 7, 7]);
  });
});
