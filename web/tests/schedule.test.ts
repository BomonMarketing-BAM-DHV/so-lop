import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/export";
import { mondayOf, planSessions, scheduleSummary, slotText } from "@/lib/schedule";

describe("lịch học cố định", () => {
  it("planSessions xếp giống apply_class_schedule (T2 + T5 từ 22/02/2027 → B15 = 12/04)", () => {
    const slots = [
      { weekday: 4, period_from: null, period_to: null, start_time: "13:00", end_time: "15:30", room: "B.205" },
      { weekday: 1, period_from: null, period_to: null, start_time: "07:00", end_time: "09:30", room: "A.301" },
    ];
    const p = planSessions("2027-02-22", "", slots, 15);
    expect(p).toHaveLength(15);
    expect(p[0]).toEqual({ no: 1, date: "2027-02-22", slot: 1 });
    expect(p[1]).toEqual({ no: 2, date: "2027-02-25", slot: 0 });
    expect(p[14].date).toBe("2027-04-12");
    expect(planSessions("2027-02-22", "2027-03-01", slots, 15)).toHaveLength(3); // dừng ở ngày kết thúc
  });
  it("hai ca cùng ngày xếp theo giờ rồi tiết; mô tả ca", () => {
    const p = planSessions("2027-02-22", "", [
      { weekday: 1, period_from: 7, period_to: 9, start_time: null, end_time: null, room: "" },
      { weekday: 1, period_from: 1, period_to: 3, start_time: null, end_time: null, room: "" },
    ], 2);
    expect(p.map((x) => x.slot)).toEqual([1, 0]);
    expect(slotText({ period_from: 1, period_to: 4, start_time: "07:00:00", end_time: "10:30:00", room: "A.201" })).toBe("Tiết 1–4 · 07:00–10:30 · A.201");
    expect(mondayOf("2027-02-28")).toBe("2027-02-22");
  });
});

describe("xuất CSV", () => {
  it("có BOM, bọc ô có dấu phẩy / ngoặc kép", () => {
    const csv = toCsv([{ MSSV: "SV1", "Họ tên": 'Nguyễn "A", B', GK: 8.5, CK: null }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('MSSV,Họ tên,GK,CK\r\nSV1,"Nguyễn ""A"", B",8.5,');
  });
});

describe("scheduleSummary", () => {
  const row = (weekday: number, from: number, to: number, start: string, end: string, room: string) =>
    ({ weekday, period_from: from, period_to: to, start_time: start, end_time: end, room });
  it("gộp các dòng cùng thứ, cùng giờ, cùng phòng và lấy khoảng tiết rộng nhất", () => {
    expect(scheduleSummary([row(4, 6, 9, "12:45:00", "16:20:00", "PM601"), row(4, 6, 10, "12:45", "16:20", "PM601")]))
      .toBe("T5 Tiết 6–10 · 12:45–16:20 · PM601");
  });
  it("giữ riêng các ca khác phòng hoặc khác thứ", () => {
    expect(scheduleSummary([row(5, 1, 4, "07:30", "11:05", "505"), row(5, 1, 4, "07:30", "11:05", "405"), row(2, 12, 14, "18:00", "20:15", "LMS")]))
      .toBe("T3 Tiết 12–14 · 18:00–20:15 · LMS; T6 Tiết 1–4 · 07:30–11:05 · 505; T6 Tiết 1–4 · 07:30–11:05 · 405");
  });
});
