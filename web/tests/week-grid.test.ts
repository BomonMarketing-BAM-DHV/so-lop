import { describe, expect, it } from "vitest";
import { bandOf, hourRange, layoutDay, placeDay, sessionEnd, stackDay, toMin } from "@/lib/week-grid";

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

describe("xếp ô trùng giờ (placeDay)", () => {
  it("buổi dạy giữ đủ bề ngang, việc trùng giờ nổi ở mép", () => {
    const m = placeDay([
      { key: "lop", start: 450, end: 665 },
      { key: "viec", start: 525, end: 525 },
    ]);
    expect(m.get("lop")).toEqual({ mode: "block", lane: 0, lanes: 1, clash: false });
    expect(m.get("viec")).toEqual({ mode: "float", top: 525, group: 0, index: 0, size: 1 });
  });
  it("hai buổi dạy trùng nhau chia cột và báo trùng", () => {
    const m = placeDay([
      { key: "a", start: 450, end: 665 },
      { key: "b", start: 600, end: 700 },
      { key: "c", start: 780, end: 990 },
    ]);
    expect(m.get("a")).toEqual({ mode: "block", lane: 0, lanes: 2, clash: true });
    expect(m.get("b")).toEqual({ mode: "block", lane: 1, lanes: 2, clash: true });
    expect(m.get("c")).toEqual({ mode: "block", lane: 0, lanes: 1, clash: false });
  });
  it("nhiều việc sát nhau xếp chồng thành một nhóm, việc ngoài giờ dạy dùng cả bề ngang", () => {
    const m = placeDay([
      { key: "lop", start: 450, end: 665 },
      { key: "v1", start: 480, end: 480 },
      { key: "v2", start: 485, end: 485 },
      { key: "v3", start: 600, end: 600 },
      { key: "toi", start: 1200, end: 1200 },
    ]);
    expect(m.get("v1")).toMatchObject({ mode: "float", top: 480, group: 0, index: 0, size: 2 });
    expect(m.get("v2")).toMatchObject({ mode: "float", top: 505, group: 0, index: 1, size: 2 });
    expect(m.get("v3")).toMatchObject({ mode: "float", top: 600, group: 1, size: 1 });
    expect(m.get("toi")).toEqual({ mode: "block", lane: 0, lanes: 1, clash: false });
  });
  it("cờ block ghi đè thời lượng", () => {
    const m = placeDay([
      { key: "lop", start: 450, end: 665 },
      { key: "su-kien-dai", start: 500, end: 560, block: false },
    ]);
    expect(m.get("lop")).toMatchObject({ lanes: 1 });
    expect(m.get("su-kien-dai")).toMatchObject({ mode: "float" });
  });
});

describe("stackDay", () => {
  it("gom mục trùng giờ thành một chồng, khối dài nhất nằm trên", () => {
    const s = stackDay([
      { key: "buoi", start: 450, end: 665, block: true },
      { key: "viec", start: 540, end: 540 },
      { key: "chieu", start: 765, end: 980, block: true },
    ]);
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ keys: ["buoi", "viec"], primary: "buoi", start: 450, end: 665, clash: false });
    expect(s[1]).toMatchObject({ keys: ["chieu"], primary: "chieu", clash: false });
  });
  it("hai khối trùng giờ là trùng lịch", () => {
    const s = stackDay([
      { key: "a", start: 480, end: 600, block: true },
      { key: "b", start: 450, end: 665, block: true },
    ]);
    expect(s).toEqual([{ keys: ["b", "a"], primary: "b", start: 450, end: 665, clash: true }]);
  });
});
