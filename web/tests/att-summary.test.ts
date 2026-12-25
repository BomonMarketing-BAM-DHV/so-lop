import { describe, expect, it } from "vitest";
import { absencesLeft, attSortValue, DOT_HEX, dotBackground, heldSessions, summarize, type AttSession, type ClassAtt } from "@/lib/att-summary";
import { markKey, type TrackerConfig } from "@/lib/tracker";

const S: AttSession[] = [
  { id: "s1", no: 1, date: "2026-12-01", counted: true },
  { id: "s2", no: 2, date: "2026-12-08", counted: true },
  { id: "s3", no: 3, date: "2026-12-15", counted: false },
  { id: "s4", no: 4, date: "2026-12-22", counted: true },
  { id: "s5", no: 5, date: "2027-01-05", counted: true },
];
const att = (present: string[], cfg: TrackerConfig | null = null, marks: [string, string, string, string][] = []): ClassAtt => {
  const p = new Set(present);
  return { sessions: S, present: p, cfg, marks: new Map(marks.map(([s, e, c, v]) => [markKey(s, e, c), v])), held: heldSessions(S, p) };
};

describe("cột Chuyên cần ở tab Sinh viên", () => {
  it("đếm có mặt / buổi đã học như Bảng điểm, bỏ buổi không tính", () => {
    const a = att(["s1|a", "s2|a", "s1|b", "s3|b"]);
    expect([...a.held].sort()).toEqual(["s1", "s2"]); // s3 không tính, s4 chưa ai có mặt
    const b = summarize(a, "b", "2026-12-24");
    expect(b.present).toBe(1);
    expect(b.held).toBe(2);
    expect(b.pct).toBe(50);
    expect(b.dots.map((d) => d.kind)).toEqual(["present", "absent", "pending", "future"]);
    expect(b.dots.map((d) => d.no)).toEqual([1, 2, 4, 5]);
  });

  it("lớp 2 lần điểm danh: chấm chia đôi theo màu từng lần, gồm cả lựa chọn tự thêm", () => {
    const cfg: TrackerConfig = {
      v: 2, rule: "all",
      cols: [
        { id: "dd1", label: "Đầu giờ", kind: "state", att: true, options: [{ v: "cm", label: "Có mặt", color: "emerald", present: true }, { v: "tre", label: "Đi trễ/về sớm", color: "amber", present: true }, { v: "kp", label: "Nghỉ không phép", color: "rose" }] },
        { id: "dd2", label: "Cuối giờ", kind: "state", att: true, options: [{ v: "cm", label: "Có mặt", color: "emerald", present: true }, { v: "tre", label: "Đi trễ/về sớm", color: "amber", present: true }, { v: "kp", label: "Nghỉ không phép", color: "rose" }] },
      ],
    };
    const a = att(["s1|a", "s1|x"], cfg, [["s1", "a", "dd1", "cm"], ["s1", "a", "dd2", "tre"], ["s2", "a", "dd1", "kp"]]);
    const s = summarize(a, "a", "2026-12-24");
    expect(s.dots[0].colors).toEqual([DOT_HEX.emerald, DOT_HEX.amber]);
    expect(s.dots[0].label).toBe("Đầu giờ: Có mặt · Cuối giờ: Đi trễ/về sớm");
    expect(s.dots[0].kind).toBe("present");
    expect(s.dots[1].kind).toBe("absent");
    expect(s.dots[1].colors).toEqual([DOT_HEX.rose, "#cbd5e1"]);
    expect(dotBackground(s.dots[0].colors)).toContain("linear-gradient");
    expect(dotBackground([DOT_HEX.rose])).toBe(DOT_HEX.rose);
  });

  it("sắp xếp: chưa có buổi nào ở cuối", () => {
    expect(attSortValue(undefined)).toBe(Number.POSITIVE_INFINITY);
    expect(attSortValue({ dots: [], present: 0, held: 0, pct: null })).toBe(Number.POSITIVE_INFINITY);
    expect(attSortValue({ dots: [], present: 3, held: 4, pct: 75 })).toBe(75);
  });

  it("số buổi vắng còn lại trước ngưỡng rớt", () => {
    expect(absencesLeft(4, 15, 0.3)).toBe(1); // vắng 5/15 = 33% là rớt
    expect(absencesLeft(5, 15, 0.3)).toBe(0);
    expect(absencesLeft(1, 10, 0.2)).toBe(1); // 2/10 = 20% là rớt
    expect(absencesLeft(0, 0, 0.3)).toBeNull();
  });
});
