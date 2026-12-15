import { describe, expect, it } from "vitest";
import { applyNav, clean } from "@/lib/prefs";
import { matchType, typeLabel, typeTree, type ItemType } from "@/lib/my-items";

const NAV = [{ href: "/" }, { href: "/lich" }, { href: "/viec" }, { href: "/bo-mon" }, { href: "/hoi-dap" }];

describe("menu riêng", () => {
  it("sắp theo thứ tự đã lưu, mục không có trong danh sách giữ thứ tự gốc ở cuối", () => {
    expect(applyNav(NAV, { order: ["/viec", "/"] }).map((n) => n.href)).toEqual(["/viec", "/", "/lich", "/bo-mon", "/hoi-dap"]);
  });
  it("ẩn mục đã chọn nhưng không bao giờ ẩn trang Lớp học", () => {
    expect(applyNav(NAV, { hidden: ["/hoi-dap", "/"] }).map((n) => n.href)).toEqual(["/", "/lich", "/viec", "/bo-mon"]);
    expect(applyNav(NAV, { hidden: ["/hoi-dap"] }, true)).toHaveLength(5);
  });
  it("dọn dữ liệu lạ", () => {
    expect(clean({ order: ["/a", 3, "http://x"], hidden: ["/", "/b"], x: 1 })).toEqual({ order: ["/a"], hidden: ["/b"] });
    expect(clean(null)).toEqual({});
  });
});

const T = (id: string, name: string, sort_order: number, parent_id: string | null = null): ItemType =>
  ({ id, name, sort_order, parent_id, color: "cyan", in_report: false });

describe("danh mục việc có mục con", () => {
  const types = [T("b", "Bài báo", 1, "nc"), T("nc", "Nghiên cứu", 1), T("gd", "Giảng dạy", 0), T("dt", "Đề tài", 0, "nc"), T("x", "Mồ côi", 5, "mat")];
  const map = new Map(types.map((t) => [t.id, t]));
  it("cây theo thứ tự; mục con mất cha thành danh mục chính", () => {
    expect(typeTree(types).map((n) => [n.type.name, n.children.map((c) => c.name)])).toEqual([
      ["Giảng dạy", []], ["Nghiên cứu", ["Đề tài", "Bài báo"]], ["Mồ côi", []],
    ]);
  });
  it("tên đầy đủ và bộ lọc gồm cả mục con", () => {
    expect(typeLabel(map.get("b"), map)).toBe("Nghiên cứu › Bài báo");
    expect(typeLabel(map.get("gd"), map)).toBe("Giảng dạy");
    expect(matchType("b", "nc", types)).toBe(true);
    expect(matchType("b", "gd", types)).toBe(false);
    expect(matchType("b", "b", types)).toBe(true);
    expect(matchType(null, "none", types)).toBe(true);
    expect(matchType("b", "", types)).toBe(true);
  });
});
