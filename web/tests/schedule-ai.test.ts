import { describe as group, expect, it } from "vitest";
import { describe, planChanges, type Change, type Cls } from "@/lib/schedule-ai";

const S = (no: number, date: string | null, note: string | null = null) => ({ id: `s${no}`, no, date, room: "P.101", start_time: null, end_time: null, period_from: null, period_to: null, note });
const cls: Cls[] = [
  { id: "c1", section_code: "MAR42106", course_name: "IMC", sessions: [S(4, "2026-12-10"), S(5, "2026-12-17"), S(6, "2026-12-24"), S(7, null, "Nghỉ 03/12, chưa có lịch bù")] },
  { id: "c2", section_code: "MAR42107", course_name: "IMC", sessions: [S(5, "2026-12-18")] },
];
const ch = (c: Partial<Change>): Change => ({ section_code: "MAR42106", action: "nghi", date: null, new_date: null, session_no: null, start_time: null, end_time: null, period_from: null, period_to: null, room: null, note: null, ...c });

group("planChanges", () => {
  it("nghỉ + bù trong 1 dòng: dời buổi sang ngày bù, giờ + phòng riêng", () => {
    const [p] = planChanges(cls, [ch({ action: "doi_ngay", date: "2026-12-17", new_date: "2026-12-26", start_time: "07:30", end_time: "10:00", room: "P.301" })]);
    expect(p.session?.no).toBe(5);
    expect(p.patch).toEqual({ date: "2026-12-26", start_time: "07:30", end_time: "10:00", room: "P.301", note: "Dạy bù cho buổi nghỉ 17/12" });
    expect(describe(p)).toBe("Buổi 5 · 17/12 → 26/12 · 07:30–10:00 · phòng P.301");
  });

  it("nghỉ và bù ở 2 dòng riêng: ghép thành 1 lần dời buổi", () => {
    const ps = planChanges(cls, [ch({ action: "nghi", date: "2026-12-24" }), ch({ action: "bu", new_date: "2026-12-27", period_from: 1, period_to: 4 })]);
    expect(ps[0].patch).toBeNull();
    expect(ps[0].problem).toMatch(/Gộp/);
    expect(ps[1].session?.no).toBe(6);
    expect(ps[1].patch).toMatchObject({ date: "2026-12-27", period_from: 1, period_to: 4 });
  });

  it("bù riêng: lấy buổi đang chờ bù; nghỉ riêng: buổi thành chưa có ngày", () => {
    const [b] = planChanges(cls, [ch({ action: "bu", date: "2026-12-20" })]);
    expect(b.session?.no).toBe(7);
    expect(b.patch?.date).toBe("2026-12-20");
    const [n] = planChanges(cls, [ch({ action: "nghi", date: "2026-12-10" })]);
    expect(n.patch).toEqual({ date: null, note: "Nghỉ 10/12, chưa có lịch bù" });
  });

  it("đổi phòng, sai mã lớp, sai ngày, mã lớp gõ thiếu", () => {
    const ps = planChanges(cls, [
      ch({ section_code: "mar 42107", action: "doi_phong", date: "2026-12-18", room: "A.204" }),
      ch({ section_code: "MKT999", action: "nghi", date: "2026-12-10" }),
      ch({ action: "nghi", date: "2026-12-11" }),
    ]);
    expect(ps[0].patch).toEqual({ room: "A.204", note: "Đổi phòng 18/12" });
    expect(ps[1].problem).toMatch(/Không có lớp MKT999/);
    expect(ps[2].problem).toMatch(/không có buổi nào ngày 11\/12/);
  });
});

group("cảnh báo báo nghỉ nhầm buổi đã dạy", () => {
  it("buổi đã điểm danh hoặc đã qua thì có cảnh báo", () => {
    const c: Cls[] = [{ id: "c9", section_code: "2621701902", course_name: "Tiếp thị nội dung", sessions: [{ ...S(1, "2026-12-24"), marked: 33 }, S(2, "2026-12-31")] }];
    const [a] = planChanges(c, [ch({ section_code: "2621701902", action: "nghi", date: "2026-12-24" })], "2026-12-24");
    expect(a.warn).toMatch(/33 lượt điểm danh/);
    const [b] = planChanges(c, [ch({ section_code: "2621701902", action: "nghi", date: "2026-12-31" })], "2026-12-24");
    expect(b.warn).toBeFalsy();
    const [d] = planChanges([{ ...c[0], sessions: [S(1, "2026-12-20")] }], [ch({ section_code: "2621701902", action: "nghi", date: "2026-12-20" })], "2026-12-24");
    expect(d.warn).toMatch(/đã qua/);
  });
});
