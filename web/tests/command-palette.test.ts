import { describe, expect, it } from "vitest";
import { fold, matches } from "@/components/command-palette";

describe("ô lệnh Ctrl K: tìm không dấu", () => {
  it("bỏ dấu, chữ thường", () => {
    expect(fold("Thời khoá biểu")).toBe("thoi khoa bieu");
    expect(fold("Đơn từ")).toBe("don tu");
  });
  it("mọi từ gõ vào đều phải khớp, không cần đúng thứ tự", () => {
    expect(matches("thoi khoa", "Thời khoá biểu")).toBe(true);
    expect(matches("mk27 marketing", "Marketing dịch vụ", "MK2701 · HK2")).toBe(true);
    expect(matches("lich hop", "Thời khoá biểu")).toBe(false);
    expect(matches("", "bất kỳ")).toBe(true);
  });
});
