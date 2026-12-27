import { describe, expect, it } from "vitest";
import { addComment, cleanRubric, complete, levelPoints, matchedLevel, parseMarks, parseRubric, PRESETS, rubricScore, totalMax, validateRubric, type Rubric } from "@/lib/rubric";

const R: Rubric = {
  criteria: [{ id: "a", name: "Nội dung", max: 6 }, { id: "b", name: "Hình thức", max: 4 }],
  levels: [{ label: "Tốt", pct: 100 }, { label: "Khá", pct: 70 }, { label: "Không", pct: 0 }],
};

describe("rubric", () => {
  it("điểm thang 10 từ tổng tiêu chí, kể cả rubric thang 100", () => {
    expect(rubricScore(R, {})).toBeNull();
    expect(rubricScore(R, { a: 5, b: 3.5 })).toBe(8.5);
    expect(rubricScore(R, { a: 6 })).toBe(6);
    expect(complete(R, { a: 6 })).toBe(false);
    const big = PRESETS.find((p) => p.key === "thuc-tap")!.make();
    expect(totalMax(big)).toBe(100);
    const m = Object.fromEntries(big.criteria.map((c) => [c.id, c.max * 0.8]));
    expect(rubricScore(big, m)).toBe(8);
    expect(rubricScore(R, { a: 99, b: 99 })).toBe(10);
  });

  it("điểm mức làm tròn dễ đọc và nhận lại mức đang chọn", () => {
    expect(levelPoints(R.criteria[0], 70)).toBe(4.25);
    expect(levelPoints({ id: "x", name: "x", max: 30 }, 85)).toBe(25.5);
    expect(matchedLevel(R, R.criteria[0], 4.25)).toBe(1);
    expect(matchedLevel(R, R.criteria[0], 5)).toBe(-1);
  });

  it("đọc dữ liệu database an toàn", () => {
    expect(parseRubric(null)).toBeNull();
    expect(parseRubric({ criteria: [] })).toBeNull();
    const r = parseRubric({ criteria: [{ id: "a", name: "A", max: "3" }, { id: 1, name: "bỏ" }], comments: ["x", "", 3] })!;
    expect(r.criteria).toEqual([{ id: "a", name: "A", max: 3 }]);
    expect(r.levels.length).toBeGreaterThan(0);
    expect(r.comments).toEqual(["x"]);
    expect(parseMarks({ a: "4.5", b: null, c: "x" })).toEqual({ a: 4.5 });
    expect(parseMarks([1])).toEqual({});
  });

  it("kiểm tra và làm gọn trước khi lưu", () => {
    expect(validateRubric(R)).toBe("");
    expect(validateRubric({ ...R, criteria: [] })).toMatch(/ít nhất 1/);
    expect(validateRubric({ ...R, criteria: [{ id: "a", name: " ", max: 1 }] })).toMatch(/chưa có tên/);
    expect(validateRubric({ ...R, criteria: [{ id: "a", name: "A", max: 0 }] })).toMatch(/tối đa/);
    expect(cleanRubric({ ...R, comments: [" a ", ""], criteria: [{ id: "a", name: " A ", max: 2, desc: " " }] })).toEqual({
      criteria: [{ id: "a", name: "A", max: 2 }],
      levels: R.levels,
      comments: ["a"],
      show: false,
    });
  });

  it("chèn nhận xét mẫu không lặp", () => {
    expect(addComment("", "Tốt.")).toBe("Tốt.");
    expect(addComment("Bài ổn", "Cần thêm ví dụ.")).toBe("Bài ổn. Cần thêm ví dụ.");
    expect(addComment("Bài ổn. Cần thêm ví dụ.", "Cần thêm ví dụ.")).toBe("Bài ổn. Cần thêm ví dụ.");
  });

  it("mỗi mẫu gợi ý hợp lệ", () => {
    for (const p of PRESETS) expect(validateRubric(p.make()), p.key).toBe("");
  });
});
