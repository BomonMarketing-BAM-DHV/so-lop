import { describe, expect, it } from "vitest";
import { checkDeckFile, deckFilePath, deckState, fmtDue, normalizeDeckUrl } from "@/lib/group-decks";

describe("nộp bài thuyết trình nhóm", () => {
  it("đường dẫn tt/<lớp>/<nhóm>/<ngẫu nhiên>_<tên bỏ dấu>", () => {
    expect(deckFilePath("c1", "g1", "Bài thuyết trình Nhóm 3.pptx", "ab12")).toBe("tt/c1/g1/ab12_Bai_thuyet_trinh_Nhom_3.pptx");
  });
  it("chỉ nhận pptx, ppt, pdf, key, odp; ≤ 50 MB; ≤ 5 file", () => {
    expect(checkDeckFile({ name: "a.PPTX", size: 10 }, 0)).toBeNull();
    expect(checkDeckFile({ name: "a.pdf", size: 10 }, 4)).toBeNull();
    expect(checkDeckFile({ name: "a.docx", size: 10 }, 0)).toMatch(/chỉ nhận/);
    expect(checkDeckFile({ name: "a.pdf", size: 51 * 1048576 }, 0)).toMatch(/50 MB/);
    expect(checkDeckFile({ name: "a.pdf", size: 10 }, 5)).toMatch(/tối đa 5/);
  });
  it("link: thêm https:// khi thiếu, chặn link lạ", () => {
    expect(normalizeDeckUrl("  ")).toBe("");
    expect(normalizeDeckUrl("canva.com/design/abc/view")).toBe("https://canva.com/design/abc/view");
    expect(normalizeDeckUrl("https://docs.google.com/presentation/d/x")).toBe("https://docs.google.com/presentation/d/x");
    expect(normalizeDeckUrl("javascript:alert(1)")).toBe("bad");
    expect(normalizeDeckUrl("có khoảng trắng")).toBe("bad");
  });
  it("trạng thái: đã nộp / nộp trễ / còn n ngày / quá hạn / chưa có hạn", () => {
    const due = "2027-01-05T16:59:00Z"; // 23:59 05/01 giờ VN
    const now = Date.parse("2027-01-01T00:00:00Z");
    const base = { due_at: due, first_at: null, late: false, files: [], url: null };
    expect(deckState({ ...base, url: "https://x.vn" }, now)).toEqual({ tone: "green", label: "Đã nộp" });
    expect(deckState({ ...base, url: "https://x.vn", late: true }, now).label).toBe("Nộp trễ");
    expect(deckState(base, now).label).toBe("Chưa nộp · còn 4 ngày");
    expect(deckState(base, Date.parse("2027-01-05T10:00:00Z")).label).toBe("Chưa nộp · còn 6 giờ");
    expect(deckState(base, Date.parse("2027-01-06T00:00:00Z"))).toEqual({ tone: "rose", label: "Quá hạn, chưa nộp" });
    expect(deckState({ ...base, due_at: null }, now).label).toBe("Chưa nộp · chưa có hạn");
  });
  it("hạn hiện theo giờ VN", () => {
    expect(fmtDue("2027-01-05T16:59:00Z")).toBe("T3 05/01 23:59");
  });
});
