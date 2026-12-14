import { describe, expect, it } from "vitest";
import { DEFAULT_QUERY, gmailScript } from "../lib/mail-script";

describe("script Gmail (0019)", () => {
  it("là JavaScript hợp lệ, có mã + địa chỉ + câu tìm kiếm đã thoát ký tự", () => {
    const tok = "ab".repeat(32);
    const code = gmailScript("https://so-lop-two.vercel.app", tok, `in:inbox from:"Phòng 'Đào tạo'"`);
    expect(() => new Function(code)).not.toThrow();
    expect(code).toContain(`const SOLOP_TOKEN = "${tok}"`);
    expect(code).toContain('"https://so-lop-two.vercel.app/api/mail/inbound"');
    expect(code).toContain(JSON.stringify(`in:inbox from:"Phòng 'Đào tạo'"`));
    expect(code).toMatch(/function caiDat\(\)/);
    expect(gmailScript("https://x", tok)).toContain(JSON.stringify(DEFAULT_QUERY));
  });
});
