import { describe, expect, it } from "vitest";
import { xh, xhCall, xhWord } from "@/lib/xung-ho";

describe("xưng hô", () => {
  it("đổi thầy/cô theo người dùng, giữ 'các thầy cô'", () => {
    expect(xh("Đồng nghiệp gắn thẻ thầy/cô. Thầy/cô mở kho.", "co")).toBe("Đồng nghiệp gắn thẻ cô. Cô mở kho.");
    expect(xh("Gửi các thầy cô trong bộ môn", "thay")).toBe("Gửi các thầy cô trong bộ môn");
    expect(xh("Sổ lớp của thầy cô", "thay")).toBe("Sổ lớp của thầy");
    expect(xh("thầy / cô thử lại", "co")).toBe("cô thử lại");
  });
  it("chưa chọn thì giữ nguyên", () => {
    expect(xh("thầy/cô thử lại", null)).toBe("thầy/cô thử lại");
    expect(xhWord(null)).toBe("thầy/cô");
  });
  it("cách gọi", () => {
    expect(xhCall({ xh: "co", ten: "Linh" })).toBe("cô Linh");
    expect(xhCall({ xh: "thay", ten: "Hải" }, true)).toBe("Thầy Hải");
    expect(xhCall({ xh: null, ten: "Kiên" })).toBe("Kiên");
  });
});
