import { describe, expect, it } from "vitest";
import { applyTabs, cleanTabs, TAB_LOCKED } from "@/lib/class-layout";

const TABS = [
  { key: "diem", label: "Bảng điểm" },
  { key: "sv", label: "Sinh viên" },
  { key: "buoi", label: "Buổi học" },
  { key: "muc-rieng", label: "Mục riêng" },
];

describe("bố cục thẻ trang lớp", () => {
  it("lọc dữ liệu lạ, không cho ẩn thẻ khoá", () => {
    expect(cleanTabs(null)).toEqual({});
    expect(cleanTabs({ order: ["sv", 3, "../x", "sv"], hidden: [TAB_LOCKED, "buoi"], labels: { sv: "  Danh sách  ", buoi: "", "X!": "a", diem: "x".repeat(50) } }))
      .toEqual({ order: ["sv"], hidden: ["buoi"], labels: { sv: "Danh sách", diem: "x".repeat(30) } });
  });

  it("áp thứ tự, tên riêng, ẩn; thẻ mới giữ chỗ gốc", () => {
    const p = { order: ["buoi", "sv"], hidden: ["sv"], labels: { buoi: "Lịch dạy" } };
    const shown = applyTabs(TABS, p);
    expect(shown.map((t) => t.key)).toEqual(["buoi", "diem", "muc-rieng"]);
    expect(shown[0]).toMatchObject({ label: "Lịch dạy", base: "Buổi học", hidden: false });
    expect(applyTabs(TABS, p, { keep: "sv" }).map((t) => t.key)).toEqual(["buoi", "sv", "diem", "muc-rieng"]);
    expect(applyTabs(TABS, p, { includeHidden: true }).find((t) => t.key === "sv")?.hidden).toBe(true);
  });

  it("không lưu gì thì giữ nguyên thứ tự gốc", () => {
    expect(applyTabs(TABS, {}).map((t) => t.label)).toEqual(TABS.map((t) => t.label));
  });
});
