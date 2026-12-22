import { describe, expect, it } from "vitest";
import { cmpSlotStart, slotStartKey, slotText } from "@/lib/schedule";

describe("sắp ca trong ngày theo giờ bắt đầu", () => {
  it("ca chỉ có tiết thì ước giờ theo tiết", () => {
    expect(slotStartKey({ start_time: "12:45:00", period_from: 6 })).toBe("12:45");
    expect(slotStartKey({ start_time: null, period_from: 1 })).toBe("07:00");
    expect(slotStartKey({ start_time: null, period_from: 6 })).toBe("12:45");
    expect(slotStartKey({ start_time: null, period_from: 12 })).toBe("18:00");
    expect(slotStartKey({ start_time: null, period_from: null })).toBeNull();
  });
  it("tiết 1–5 (chưa nhập giờ) nằm trên tiết 6–10 (có giờ)", () => {
    const day = [
      { id: "chieu", start_time: "12:45:00", period_from: 6 },
      { id: "sang", start_time: null, period_from: 1 },
      { id: "khong-ro", start_time: null, period_from: null },
      { id: "toi", start_time: "18:00:00", period_from: 12 },
    ].sort(cmpSlotStart);
    expect(day.map((d) => d.id)).toEqual(["sang", "chieu", "toi", "khong-ro"]);
  });
  it("chỉ có giờ kết thúc thì ghi 'đến'", () => {
    expect(slotText({ period_from: 1, period_to: 5, start_time: null, end_time: "11:50:00", room: null })).toBe("Tiết 1–5 · đến 11:50");
  });
});
