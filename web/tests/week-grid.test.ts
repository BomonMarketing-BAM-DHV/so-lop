import { describe, expect, it } from "vitest";
import { bandOf, hourRange, layoutDay, sessionEnd, toMin } from "@/lib/week-grid";

describe("lưới giờ Thời khoá biểu", () => {
  it("đọc giờ và chia khung Sáng / Chiều / Tối", () => {
    expect(toMin("07:30")).toBe(450);
    expect(toMin("18:00:00")).toBe(1080);
    expect(toMin("abc")).toBeNull();
    expect(bandOf(450)?.label).toBe("Sáng");
    expect(bandOf(765)?.label).toBe("Chiều");
    expect(bandOf(1080)?.label).toBe("Tối");
    expect(bandOf(null)).toBeNull();
  });
  it("khung giờ mặc định 7–21, nới ra khi có hạn chót 23:59", () => {
    expect(hourRange([{ start: 450, end: 665 }])).toEqual([7, 21]);
    expect(hourRange([{ start: 1439, end: 1439 }])).toEqual([7, 24]);
    expect(hourRange([{ start: 300, end: 330 }])).toEqual([5, 21]);
  });
  it("mục trùng giờ xếp cạnh nhau, mục không trùng dùng cả bề ngang", () => {
    const m = layoutDay([
      { key: "lop", start: 450, end: 665 },
      { key: "hop", start: 540, end: 600 },
      { key: "han", start: 665, end: 665 },
      { key: "toi", start: 1080, end: 1215 },
    ]);
    expect(m.get("lop")).toEqual({ lane: 0, lanes: 2 });
    expect(m.get("hop")).toEqual({ lane: 1, lanes: 2 });
    expect(m.get("han")).toEqual({ lane: 0, lanes: 1 });
    expect(m.get("toi")).toEqual({ lane: 0, lanes: 1 });
  });
  it("giờ kết thúc ước tính theo số tiết", () => {
    expect(sessionEnd(450, 1, 4)).toBe(450 + 4 * 45 + 15);
    expect(sessionEnd(450, null, null)).toBe(450 + 95);
  });
});
