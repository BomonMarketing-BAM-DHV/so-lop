import { describe, expect, it } from "vitest";
import { DEFAULT_GRADING, withDefaults } from "@/lib/grading/config";
import { computeGrade, roundHalfUp, type GradeInput } from "@/lib/grading/compute";
import { fmt, scoreInWords } from "@/lib/grading/words";

// Ca kiểm thử bắt buộc — docs/LEGACY_LOGIC.md §3.4 (lớp MAR42109, dữ liệu thật đã khớp)
const base: GradeInput = {
  sessionTotal: 15,
  heldMarked: 11,
  present: 10,
  late: 0,
  early: 0,
  leave: 1,
  bonusPts: 6,
  minusPts: 0,
  bonusKk: 0.3,
  bt: null,
  ttGroupScore: 7.8,
  ttPct: null,
  ckGroupScore: 8.6,
  ckPct: null,
};

describe("computeGrade — khớp v_grades", () => {
  it("ca bắt buộc §3.4: TX 8,0 · GK 8,2 · CK 8,6 · Cải thiện chuyên cần", () => {
    const r = computeGrade(DEFAULT_GRADING, base);
    expect(r).toMatchObject({ held: 11, absent: 1, absentOk: 1, absentKo: 0, tx: 8, tt: 7.8, gk: 8.2, ck: 8.6, status: "Cải thiện chuyên cần" });
  });

  it("%CK 95% với điểm nhóm 6,6 → 6,3; %CK trống với 5,6 → 5,6", () => {
    expect(computeGrade(DEFAULT_GRADING, { ...base, ckGroupScore: 6.6, ckPct: 95 }).ck).toBe(6.3);
    expect(computeGrade(DEFAULT_GRADING, { ...base, ckGroupScore: 5.6, ckPct: null }).ck).toBe(5.6);
  });

  it("ck_pct_trong = false: %CK trống tính 0", () => {
    expect(computeGrade(withDefaults({ ck_pct_trong: false }), { ...base, ckPct: null }).ck).toBe(0);
  });

  it("chưa có nhóm CK hoặc nhóm chưa có điểm → CK trống", () => {
    expect(computeGrade(DEFAULT_GRADING, { ...base, ckGroupScore: null }).ck).toBeNull();
  });

  it("có điểm bài tập: GK = KK + (TX + BT + TT·2)/4", () => {
    const r = computeGrade(DEFAULT_GRADING, { ...base, bt: 9 });
    // 0,3 + (8 + 9 + 15,6)/4 = 8,45 → 8,5 (làm tròn nửa lên)
    expect(r.gk).toBe(8.5);
  });

  it("chưa có nhóm TT: TT tính 0 trong GK", () => {
    const r = computeGrade(DEFAULT_GRADING, { ...base, ttGroupScore: null });
    expect(r.tt).toBeNull();
    expect(r.gk).toBe(roundHalfUp(0.3 + 8 / 3, 1));
  });

  it("vắng không phép trừ 1, trễ/về sớm trừ 0,25; TX kẹp trong [0, 10]", () => {
    const r = computeGrade(DEFAULT_GRADING, { ...base, leave: 0, late: 2, early: 1, bonusPts: 0 });
    expect(r.tx).toBe(7 - 1 - 0.75);
    expect(computeGrade(DEFAULT_GRADING, { ...base, bonusPts: 100 }).tx).toBe(10);
    expect(computeGrade(DEFAULT_GRADING, { ...base, minusPts: 100 }).tx).toBe(0);
  });

  it("tre_tru_vang: trễ/về sớm bù vào số buổi vắng", () => {
    const r = computeGrade(withDefaults({ tre_tru_vang: true }), { ...base, present: 8, late: 1, leave: 0 });
    expect(r.absent).toBe(2);
  });

  it("Rớt môn khi vắng ≥ 30% tổng số buổi; mau_so = marked chia cho số buổi đã học", () => {
    expect(computeGrade(DEFAULT_GRADING, { ...base, present: 6, leave: 0 }).status).toBe("Rớt môn"); // 5/15
    expect(computeGrade(DEFAULT_GRADING, { ...base, present: 11 }).status).toBe("Đạt chuyên cần");
    expect(computeGrade(withDefaults({ mau_so: "marked" }), { ...base, present: 7, leave: 0 }).status).toBe("Rớt môn"); // 4/11
    expect(computeGrade(DEFAULT_GRADING, { ...base, heldMarked: 0, present: 0 }).status).toBeNull();
  });

  it("dem_buoi = total: số buổi đã học = tổng số buổi", () => {
    expect(computeGrade(withDefaults({ dem_buoi: "total" }), base).held).toBe(15);
  });
});

describe("làm tròn & điểm chữ", () => {
  it("làm tròn nửa lên như Postgres", () => {
    expect(roundHalfUp(8.25, 1)).toBe(8.3);
    expect(roundHalfUp(8.45, 1)).toBe(8.5);
    expect(roundHalfUp(7.849999, 1)).toBe(7.8);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
  });
  it("điểm chữ", () => {
    expect(scoreInWords(7.8)).toBe("Bảy tám");
    expect(scoreInWords(6.4)).toBe("Sáu tư");
    expect(scoreInWords(8)).toBe("Tám không");
    expect(scoreInWords(10)).toBe("Mười");
    expect(scoreInWords(null)).toBe("");
    expect(fmt(8.2)).toBe("8,2");
  });
});
