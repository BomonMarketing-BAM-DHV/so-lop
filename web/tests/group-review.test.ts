import { describe, expect, it } from "vitest";
import { fmtScore, parseReviewScore, reviewSummary } from "@/lib/group-review";

describe("các nhóm chấm nhóm thuyết trình", () => {
  it("điểm 0–10, lẻ tới 0,1, gõ phẩy hay chấm đều được", () => {
    expect(parseReviewScore("7,5")).toBe(7.5);
    expect(parseReviewScore(" 8.2 ")).toBe(8.2);
    expect(parseReviewScore("10")).toBe(10);
    expect(parseReviewScore("0")).toBe(0);
    expect(parseReviewScore("")).toBeNull();
    expect(parseReviewScore("7,55")).toBe("bad");
    expect(parseReviewScore("10,1")).toBe("bad");
    expect(parseReviewScore("-1")).toBe("bad");
    expect(parseReviewScore("tám")).toBe("bad");
  });
  it("trung bình: 2 số lẻ để xem, làm tròn 0,1 để ghi điểm nhóm", () => {
    expect(reviewSummary([])).toEqual({ count: 0, avg: null, avg1: null });
    expect(reviewSummary([{ score: 7.5 }, { score: 8.2 }, { score: 8 }])).toEqual({ count: 3, avg: 7.9, avg1: 7.9 });
    expect(reviewSummary([{ score: 7.5 }, { score: 8 }])).toEqual({ count: 2, avg: 7.75, avg1: 7.8 });
    expect(fmtScore(7.75, 2)).toBe("7,75");
    expect(fmtScore(8, 1)).toBe("8");
    expect(fmtScore(7.5)).toBe("7,5");
  });
});
