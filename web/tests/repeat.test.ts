import { describe, expect, it } from "vitest";
import { linkOf, nextDue, parseRepeat, presetKey, repeatLabel, shiftDue } from "@/lib/repeat";

const vn = (iso: string) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ");

describe("việc lặp lại", () => {
  it("kỳ sau giống database: tuần, ngày làm việc, tháng thiếu ngày, tick trễ, hết hạn lặp", () => {
    expect(vn(nextDue("2026-12-28T01:00:00Z", { freq: "week" })!)).toBe("2027-01-04 08:00");
    expect(vn(nextDue("2026-12-25T02:00:00Z", { freq: "weekday" })!)).toBe("2026-12-28 09:00");
    expect(vn(nextDue("2026-01-31T02:00:00Z", { freq: "month" })!)).toBe("2026-02-28 09:00");
    expect(vn(nextDue("2026-12-01T02:00:00Z", { freq: "day", every: 2 }, "2026-12-10T05:00:00Z")!)).toBe("2026-12-11 09:00");
    expect(nextDue("2026-12-25T10:00:00Z", { freq: "month", until: "2027-01-10" })).toBeNull();
  });

  it("đọc dữ liệu, nhãn, ô chọn", () => {
    expect(parseRepeat(null)).toBeNull();
    expect(parseRepeat({ freq: "year" })).toBeNull();
    expect(parseRepeat({ freq: "week", every: "2", until: "2027-06-30" })).toEqual({ freq: "week", every: 2, until: "2027-06-30" });
    expect(repeatLabel({ freq: "week", every: 1 })).toBe("Hằng tuần");
    expect(repeatLabel({ freq: "day", every: 3, until: "2027-01-15" })).toBe("3 ngày một lần, đến 15/01");
    expect(presetKey({ freq: "week", every: 2 })).toBe("week2");
    expect(presetKey({ freq: "day", every: 3 })).toBe("custom");
    expect(presetKey(null)).toBe("none");
  });

  it("dời hạn và nhận link", () => {
    const now = Date.parse("2026-12-27T03:00:00Z"); // 10:00 VN 27/12
    expect(vn(shiftDue("2026-12-20T08:31:00Z", "mai", now))).toBe("2026-12-28 15:31");
    expect(vn(shiftDue(null, "+7d", now))).toBe("2026-12-28 17:00");
    expect(vn(shiftDue("2026-12-20T08:31:00Z", "+7d", now))).toBe("2026-12-27 15:31");
    expect(linkOf("Phòng A, https://docs.google.com/x?y=1 xem")).toBe("https://docs.google.com/x?y=1");
    expect(linkOf("Phòng A")).toBeNull();
  });
});
