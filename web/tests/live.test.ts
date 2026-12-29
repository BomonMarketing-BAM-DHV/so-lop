import { describe, expect, it } from "vitest";
import { cleanCode, cleanSlide, leaderboard, newOptionId, secondsLeft, slideProblem, sortQuestions, spacedCode, tally, wordCloud } from "@/lib/live";

describe("tương tác trực tiếp (0055)", () => {
  it("kiểm câu trước khi lưu", () => {
    const opts = [{ id: "o1", label: "A" }, { id: "o2", label: " " }];
    expect(slideProblem({ kind: "poll", prompt: " ", options: opts, correct: [] })).toMatch(/chưa có nội dung/);
    expect(slideProblem({ kind: "poll", prompt: "Hỏi", options: opts, correct: [] })).toMatch(/2 lựa chọn/);
    const two = [{ id: "o1", label: "A" }, { id: "o2", label: "B" }];
    expect(slideProblem({ kind: "quiz", prompt: "Hỏi", options: two, correct: [] })).toMatch(/đáp án đúng/);
    expect(slideProblem({ kind: "quiz", prompt: "Hỏi", options: two, correct: ["o2"] })).toBe("");
    expect(slideProblem({ kind: "cloud", prompt: "Một từ về marketing", options: [], correct: [] })).toBe("");
    expect(cleanSlide({ kind: "quiz", prompt: " Hỏi ", options: [...two, { id: "o3", label: "" }], correct: ["o3", "o1"] }))
      .toEqual({ kind: "quiz", prompt: "Hỏi", options: two, correct: ["o1"] });
    expect(newOptionId([{ id: "o1", label: "" }, { id: "o3", label: "" }])).toBe("o2");
  });

  it("đếm bình chọn và phần trăm theo số người", () => {
    const opts = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
    expect(tally(opts, [{ value: ["a"] }, { value: ["a", "b"] }, { value: ["b"] }, { value: ["a"] }]))
      .toEqual([{ id: "a", label: "A", n: 3, pct: 75 }, { id: "b", label: "B", n: 2, pct: 50 }]);
    expect(tally(opts, [])[0].pct).toBe(0);
  });

  it("đám mây từ gom không phân biệt hoa thường / dấu", () => {
    const c = wordCloud([{ value: ["Sáng tạo", "Gen Z"] }, { value: ["sáng tạo"] }, { value: ["Sáng  tạo"] }, { value: ["TikTok"] }]);
    expect(c[0]).toEqual({ word: "Sáng tạo", n: 3, size: 5 });
    expect(c.map((x) => x.word)).toEqual(["Sáng tạo", "Gen Z", "TikTok"]);
    expect(c[2].size).toBe(1);
  });

  it("bảng xếp hạng cùng điểm cùng hạng", () => {
    const players = [{ id: "1", name: "An" }, { id: "2", name: "Bình" }, { id: "3", name: "Châu" }];
    const r = leaderboard(players, [
      { player_id: "1", points: 900, correct: true },
      { player_id: "2", points: 900, correct: true },
      { player_id: "3", points: 0, correct: false },
      { player_id: "1", points: 600, correct: true },
    ]);
    expect(r.map((x) => [x.name, x.points, x.rank, x.right])).toEqual([["An", 1500, 1, 2], ["Bình", 900, 2, 1], ["Châu", 0, 3, 0]]);
    expect(leaderboard(players.slice(1), [{ player_id: "2", points: 500, correct: true }, { player_id: "3", points: 500, correct: true }]).map((x) => x.rank)).toEqual([1, 1]);
  });

  it("giờ còn lại, thứ tự câu hỏi, mã phiên", () => {
    const t0 = Date.parse("2026-12-29T06:00:00Z");
    expect(secondsLeft("2026-12-29T06:00:00Z", 20, t0 + 5_000)).toBe(15);
    expect(secondsLeft("2026-12-29T06:00:00Z", 20, t0 + 25_000)).toBe(-5);
    expect(secondsLeft("2026-12-29T06:00:00Z", 20, t0, 3_000)).toBe(17);
    expect(secondsLeft(null, 20)).toBe(20);
    const q = (id: string, votes: number, answered = false, t = "1") => ({ id, votes, answered, created_at: t });
    expect(sortQuestions([q("a", 1), q("b", 5, true), q("c", 3), q("d", 3, false, "0")]).map((x) => x.id)).toEqual(["d", "c", "a", "b"]);
    expect(spacedCode("123456")).toBe("123 456");
    expect(cleanCode("12 34-56 7")).toBe("123456");
  });
});
