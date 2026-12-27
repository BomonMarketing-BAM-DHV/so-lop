import { describe, expect, it } from "vitest";
import { sessionProgress } from "@/lib/session-progress";

describe("sessionProgress", () => {
  const today = "2026-12-27";
  const sessions = [
    { id: "a", no: 1, date: "2026-12-01" },
    { id: "b", no: 2, date: null }, // nghỉ chờ bù
    { id: "c", no: 3, date: "2026-12-15" },
    { id: "d", no: 4, date: "2026-12-27" },
    { id: "e", no: 5, date: "2027-01-03" },
    { id: "f", no: 6, date: "2026-12-30" }, // nghỉ, đã xếp bù 30/12
  ];
  const moves = [{ session_id: "b", kind: "nghi" }, { session_id: "f", kind: "nghi" }, { session_id: "c", kind: "doi_phong" }];

  it("đếm đã dạy, chờ bù, buổi kế tiếp", () => {
    const p = sessionProgress(sessions, moves, 8, today);
    expect(p.total).toBe(8);
    expect(p.taught).toBe(2);
    expect(p.waiting).toEqual([2]);
    expect(p.next).toEqual({ no: 4, date: "2026-12-27", makeup: false });
    expect(p.segs.map((s) => s.state)).toEqual(["done", "wait", "done", "today", "todo", "makeup", "todo", "todo"]);
  });

  it("buổi bù sắp tới được đánh dấu là bù", () => {
    const p = sessionProgress(sessions.filter((s) => s.no !== 4), moves, 6, today);
    expect(p.next).toEqual({ no: 6, date: "2026-12-30", makeup: true });
  });

  it("không có bảng nghỉ / bù vẫn chạy", () => {
    const p = sessionProgress([{ no: 1, date: "2026-12-01" }, { no: 2, date: null }], null, 0, today);
    expect(p).toMatchObject({ taught: 1, total: 2, waiting: [] });
  });
});
