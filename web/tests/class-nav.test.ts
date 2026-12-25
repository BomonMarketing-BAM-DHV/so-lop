import { describe, expect, it } from "vitest";
import { applyTabs, cleanTabs } from "@/lib/class-layout";
import { CLASS_GROUPS, CLASS_TABS, firstTabOf, groupOf, pickSession } from "@/lib/class-nav";

const ALL = CLASS_TABS.map((t) => t.key);

describe("nhóm việc của trang lớp", () => {
  it("mọi mục nằm đúng 1 nhóm, không mục nào bị mất", () => {
    const tabs = CLASS_GROUPS.flatMap((g) => g.tabs);
    expect(new Set(tabs).size).toBe(tabs.length);
    expect([...tabs].sort()).toEqual([...ALL].sort());
    expect(ALL).toHaveLength(15);
    expect(groupOf("thuyet-trinh")).toBe("len-lop");
    expect(groupOf("nhom")).toBe("sv");
    expect(groupOf("la")).toBe("hom-nay");
  });
  it("bấm nhóm: về mục mở gần nhất, mục đó bị ẩn thì lấy mục đầu đang hiện", () => {
    expect(firstTabOf("diem", ALL)).toBe("diem");
    expect(firstTabOf("diem", ALL, "xac-nhan")).toBe("xac-nhan");
    expect(firstTabOf("len-lop", ["buoi", "bang-tin"], "diem-danh")).toBe("buoi");
    expect(firstTabOf("khong-co", ALL)).toBeUndefined();
  });
  it("Hôm nay và Bảng điểm không ẩn được", () => {
    const p = cleanTabs({ hidden: ["hom-nay", "diem", "sv"] });
    expect(p.hidden).toEqual(["sv"]);
    const shown = applyTabs(ALL.map((key) => ({ key, label: key })), { hidden: ["hom-nay", "sv"] }).map((t) => t.key);
    expect(shown).toContain("hom-nay");
    expect(shown).not.toContain("sv");
  });
});

describe("chọn buổi cho trang Hôm nay", () => {
  const ss = [
    { no: 1, date: "2026-12-10" },
    { no: 2, date: "2026-12-17" },
    { no: 3, date: "2026-12-24" },
    { no: 4, date: "2026-12-31" },
    { no: 5, date: null },
  ];
  it("đúng ngày dạy → buổi hôm nay", () => expect(pickSession(ss, "2026-12-24")).toBe(3));
  it("ngày không dạy → buổi kế tiếp", () => expect(pickSession(ss, "2026-12-20")).toBe(3));
  it("hết buổi → buổi cuối có ngày", () => expect(pickSession(ss, "2027-02-01")).toBe(4));
  it("chưa có ngày → buổi đầu", () => expect(pickSession([{ no: 1, date: null }], "2026-12-24")).toBe(1));
  it("không có buổi", () => expect(pickSession([], "2026-12-24")).toBeNull());
});
