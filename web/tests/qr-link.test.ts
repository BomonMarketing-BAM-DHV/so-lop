import { describe, expect, it } from "vitest";
import { parseQrLink } from "@/lib/qr-link";

const C = "0b5f6a1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b";

describe("đọc link trong mã QR điểm danh", () => {
  it("lấy đủ 4 tham số, tên miền nào cũng được", () => {
    expect(parseQrLink(`https://so-lop-two.vercel.app/sv/qr?c=${C}&n=3&s=29871234&g=ab%2Bcd`)).toEqual({ c: C, n: 3, s: 29871234, g: "ab+cd" });
    expect(parseQrLink(` https://so-lop-git-abc.vercel.app/sv/qr/?c=${C}&n=12&s=5&g=x `)).toEqual({ c: C, n: 12, s: 5, g: "x" });
  });

  it("mã khác, link thiếu / sai tham số thì bỏ qua", () => {
    expect(parseQrLink("Xin chào")).toBeNull();
    expect(parseQrLink("https://example.com/khac?c=1")).toBeNull();
    expect(parseQrLink(`https://so-lop-two.vercel.app/hoi/abc?c=${C}&n=3&s=1&g=x`)).toBeNull();
    expect(parseQrLink(`https://so-lop-two.vercel.app/sv/qr?c=${C}&n=0&s=1&g=x`)).toBeNull();
    expect(parseQrLink(`https://so-lop-two.vercel.app/sv/qr?c=khong-phai-uuid&n=3&s=1&g=x`)).toBeNull();
    expect(parseQrLink(`https://so-lop-two.vercel.app/sv/qr?c=${C}&n=3&s=1`)).toBeNull();
    expect(parseQrLink(`javascript:alert(1)//sv/qr?c=${C}&n=3&s=1&g=x`)).toBeNull();
  });
});
