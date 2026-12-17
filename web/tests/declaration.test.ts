import { describe, expect, it } from "vitest";
import { alreadyListed, catalogOf, classLine, overlapsPeriod, evidenceText, guessSection, lineHours, thisYearPeriod, totals, unattached, type Line } from "@/lib/declaration";
import { declarationRows } from "@/lib/declaration-export";
import type { Evidence } from "@/lib/evidence";

const ev = (id: string, o: Partial<Evidence> = {}) =>
  ({ id, owner_id: "me", kind: "file", category: "khac", title: id, note: null, happened_on: null, storage_path: `mc/me/x_${id}.pdf`, url: null, ...o }) as Evidence;
const ln = (o: Partial<Line>): Line => ({
  id: "l", declaration_id: "d", section: "hanh_chinh", code: null, content: "x", unit: null, quantity: null, rate: null, hours: 0,
  evidence_note: null, evidence_ids: [], position: 0, ...o,
});

describe("lib/declaration", () => {
  it("giờ dòng: số lượng × định mức, không thì giờ nhập tay", () => {
    expect(lineHours({ quantity: 9, rate: 3.125, hours: 0 })).toBe(28.125);
    expect(lineHours({ quantity: null, rate: 4, hours: 12.5 })).toBe(12.5);
  });
  it("tổng BM01 = I + II/3 + III + IV/3", () => {
    const t = totals([ln({ section: "giang_day", hours: 300 }), ln({ section: "nckh", hours: 150 }), ln({ section: "huong_dan", hours: 28.125 }), ln({ section: "hanh_chinh", hours: 60 })]);
    expect(t).toMatchObject({ nckh_chuan: 50, hanh_chinh_chuan: 20, tong: 398.13 });
  });
  it("danh mục định mức chỉ cho phần III, IV; đoán phần theo loại minh chứng", () => {
    expect(catalogOf("giang_day")).toHaveLength(0);
    expect(catalogOf("huong_dan").length).toBeGreaterThan(0);
    expect(guessSection("xuat_ban")).toBe("nckh");
    expect(guessSection("anh")).toBe("hanh_chinh");
  });
  it("minh chứng trong kỳ chưa kê khai; dòng minh chứng gộp tên và ghi chú", () => {
    const list = [ev("a", { happened_on: "2026-03-01" }), ev("b", { happened_on: "2025-12-31" }), ev("c"), ev("d", { happened_on: "2026-05-01" })];
    expect(unattached(list, [ln({ evidence_ids: ["d"] })], { from_date: "2026-01-01", to_date: "2026-12-31" }).map((e) => e.id)).toEqual(["a", "c"]);
    expect(evidenceText([ev("Bìa kỷ yếu", { note: "ISBN 978" }), ev("QĐ 721")])).toBe("Bìa kỷ yếu (ISBN 978); QĐ 721");
  });
  it("kỳ mặc định là năm hiện tại theo giờ Việt Nam", () => {
    expect(thisYearPeriod(new Date("2026-12-31T18:00:00Z"))).toMatchObject({ from_date: "2027-01-01", title: "Kê khai năm 2027" });
  });
  it("bảng Excel: Mã CBGD trống, cộng từng phần, cột MC khớp số file trong ZIP", () => {
    const att = [ev("z", { happened_on: "2026-06-01" }), ev("y", { happened_on: "2026-02-01" })];
    const rows = declarationRows({ title: "KK 2026", from_date: "2026-01-01", to_date: "2026-12-31" },
      [ln({ section: "huong_dan", code: "1.3a", quantity: 2, rate: 3.125, evidence_ids: ["z", "y"] })], att, "Người A");
    expect(rows[2]).toEqual(["Họ và tên:", "Người A", "Mã CBGD:", ""]);
    const line = rows.find((r) => r[1] === "1.3a")!;
    expect(line[6]).toBe(6.25);
    expect(line[8]).toBe("002, 001");
    expect(rows.find((r) => r[2] === "Cộng phần III")![6]).toBe(6.25);
    expect(rows.find((r) => String(r[2]).startsWith("Tổng giờ chuẩn"))![6]).toBe(6.25);
  });
});

describe("lấy lớp đã dạy", () => {
  const c = { id: "1", section_code: "MAR42107", label: "Chiều T2", school: "ĐH Hùng Vương", course_code: "MAR421", course_name: "IMC", students: 42, periods: 45, start: "2026-09-07", end: "2026-12-20" };
  it("giao kỳ: thiếu ngày thì vẫn tính", () => {
    expect(overlapsPeriod(c, "2026-01-01", "2026-12-31")).toBe(true);
    expect(overlapsPeriod(c, "2027-01-01", "2027-06-30")).toBe(false);
    expect(overlapsPeriod({ start: null, end: null }, "2027-01-01", "2027-06-30")).toBe(true);
  });
  it("dòng mục I: số tiết × hệ số 1", () => {
    const l = classLine(c);
    expect(l.section).toBe("giang_day");
    expect(l.content).toBe("IMC — lớp MAR42107 (Chiều T2, ĐH Hùng Vương), sĩ số 42");
    expect(lineHours(l)).toBe(45);
    expect(classLine({ ...c, periods: null }).rate).toBeNull();
  });
  it("nhận ra lớp đã có", () => {
    expect(alreadyListed(c, [{ section: "giang_day", content: "IMC — lớp mar42107" }])).toBe(true);
    expect(alreadyListed(c, [{ section: "nckh", content: "MAR42107" }])).toBe(false);
  });
});
