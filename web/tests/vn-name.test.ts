import { describe, expect, it } from "vitest";
import { byVnName, compareVnName, splitVnName } from "@/lib/vn-name";

const st = (full_name: string, student_code = "") => ({ students: { full_name, student_code } });

describe("xếp ABC theo tên kiểu Việt Nam", () => {
  it("tách tên và họ đệm", () => {
    expect(splitVnName("  Nguyễn Ngọc  Phương Trinh ")).toEqual({ given: "Trinh", rest: "Nguyễn Ngọc Phương" });
    expect(splitVnName("Duy")).toEqual({ given: "Duy", rest: "" });
  });
  it("so tên trước, có dấu đúng thứ tự tiếng Việt", () => {
    const names = ["Lâm Quốc Thắng", "Văn Đình Duy", "Nguyễn Thị Kim Hoa", "Đỗ Phương Hoa", "Lê Đình Việt", "Nguyễn Trần Kim Ngân", "Đặng Lê Lệ Quyên", "Trần Hữu Thắng", "Lâm Khánh Hà", "Phan Nguyễn Minh Thư", "Nguyễn Văn An", "Trần Thị Ánh"];
    const sorted = names.map((n) => st(n)).sort(byVnName).map((x) => x.students.full_name);
    expect(sorted).toEqual([
      "Nguyễn Văn An", "Trần Thị Ánh", "Văn Đình Duy", "Lâm Khánh Hà",
      // trùng tên Hoa: so họ đệm, "Đỗ" (Đ sau D, trước E) đứng trước "Nguyễn"
      "Đỗ Phương Hoa", "Nguyễn Thị Kim Hoa",
      "Nguyễn Trần Kim Ngân", "Đặng Lê Lệ Quyên",
      "Lâm Quốc Thắng", "Trần Hữu Thắng", "Phan Nguyễn Minh Thư", "Lê Đình Việt",
    ]);
  });
  it("D trước Đ; trùng hẳn họ tên thì theo MSSV", () => {
    expect(compareVnName("Lê Dung", "Lê Đức")).toBeLessThan(0);
    expect([st("Lê An", "SV10"), st("Lê An", "SV9")].sort(byVnName).map((x) => x.students.student_code)).toEqual(["SV9", "SV10"]);
  });
});
