// Mở file trên điện thoại: chỉ mở tab mới cho file trình duyệt hiện được; Word / Excel / ZIP tải thẳng (không để lại tab trắng).
import { describe, expect, it } from "vitest";
import { opensInline } from "@/lib/files";

describe("mở file ở tab mới hay tải thẳng", () => {
  it("PDF, ảnh mở tab; Word, Excel, PowerPoint, ZIP, HEIC tải thẳng", () => {
    for (const f of ["De bai.pdf", "anh.JPG", "chup.png", "ghi am.m4a", "de/x/y/abc_De.PDF "]) expect(opensInline(f), f).toBe(true);
    for (const f of ["Bai_tap_Buoi_1.docx", "bang.xlsx", "slide.pptx", "nop.zip", "IMG_1.HEIC", "khong-duoi", "", null, undefined]) expect(opensInline(f), String(f)).toBe(false);
  });
});
