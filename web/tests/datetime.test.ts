import { describe, expect, it } from "vitest";
import { dueIn, fromVNInput, lateDays, toVNInput, vnDateTime } from "@/lib/datetime";

describe("giờ Việt Nam", () => {
  it("đổi qua lại giữa ô nhập và ISO", () => {
    const iso = fromVNInput("2026-12-10T23:59")!;
    expect(iso).toBe("2026-12-10T16:59:00.000Z");
    expect(toVNInput(iso)).toBe("2026-12-10T23:59");
    expect(vnDateTime(iso)).toBe("23:59 10/12/2026");
    expect(fromVNInput("")).toBeNull();
  });
  it("số ngày trễ làm tròn lên như database", () => {
    const due = "2026-12-10T16:59:00Z";
    expect(lateDays("2026-12-10T16:59:00Z", due)).toBe(0);
    expect(lateDays("2026-12-10T17:00:00Z", due)).toBe(1);
    expect(lateDays("2026-12-12T16:59:01Z", due)).toBe(3);
    expect(lateDays(null, due)).toBe(0);
  });
  it("còn / quá hạn", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    expect(dueIn("2026-12-10T00:00:00Z", now)).toEqual({ text: "còn 2 ngày", late: false });
    expect(dueIn("2026-12-07T19:00:00Z", now)).toEqual({ text: "quá hạn 5 giờ", late: true });
  });
});
