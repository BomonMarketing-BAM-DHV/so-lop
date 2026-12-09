import { describe, expect, it } from "vitest";
import { detectProgramColumns, parseProgramSheet, semesterOf, TEMPLATE_HEADER, TEMPLATE_ROWS } from "@/lib/import/program";

describe("đọc file CTĐT", () => {
  it("file mẫu của app đọc lại đúng", () => {
    const r = parseProgramSheet([TEMPLATE_HEADER, ...TEMPLATE_ROWS])!;
    expect(r.rows).toHaveLength(3);
    expect(r.rows[1]).toEqual({
      course_code: "MAR421", course_name: "Truyền thông marketing tích hợp", credits: 3, semester_no: 5, kind: "required",
      theory_hours: 30, practice_hours: 30, block: "Chuyên ngành", note: "Học trước: MAR101",
    });
    expect(r.rows[2].kind).toBe("elective");
  });

  it("file kiểu trường: tiêu đề phía dưới, dòng nhóm học kỳ / khối kiến thức, tiêu đề 2 tầng, dòng tổng", () => {
    const rows = [
      ["TRƯỜNG ĐẠI HỌC", "", "", "", "", "", ""],
      ["CHƯƠNG TRÌNH ĐÀO TẠO NGÀNH MARKETING", "", "", "", "", "", ""],
      ["STT", "Mã HP", "Tên học phần", "Số TC", "Số tiết", "", "Bắt buộc"],
      ["", "", "", "", "LT", "TH", ""],
      ["I. KHỐI KIẾN THỨC GIÁO DỤC ĐẠI CƯƠNG", "", "", "", "", "", ""],
      ["", "", "Học kỳ I", "", "", "", ""],
      [1, "dc 101", "Triết học Mác – Lênin", "3", 45, 0, "x"],
      [2, "DC102", "Giáo dục thể chất 1", "1,0", 0, 30, ""],
      ["", "", "Học kỳ 2", "", "", "", ""],
      ["II. Tự chọn (chọn 1 trong 2)", "", "", "", "", "", ""],
      [3, "MAR201", "Hành vi khách hàng", 3, 30, 30, ""],
      ["", "", "Tổng cộng", 7, "", "", ""],
    ];
    expect(detectProgramColumns(rows)?.headerRow).toBe(2);
    const r = parseProgramSheet(rows)!;
    expect(r.rows.map((x) => [x.course_code, x.credits, x.semester_no, x.kind, x.theory_hours, x.practice_hours, x.block])).toEqual([
      ["DC101", 3, 1, "required", 45, 0, "I. KHỐI KIẾN THỨC GIÁO DỤC ĐẠI CƯƠNG"],
      ["DC102", 1, 1, null, 0, 30, "I. KHỐI KIẾN THỨC GIÁO DỤC ĐẠI CƯƠNG"],
      ["MAR201", 3, 2, "elective", 30, 30, "II. Tự chọn (chọn 1 trong 2)"],
    ]);
  });

  it("không có cột tên học phần → null; học kỳ số La Mã", () => {
    expect(parseProgramSheet([["MSSV", "Họ tên"], ["1", "A"]])).toBeNull();
    expect(semesterOf("Học kỳ IV")).toBe(4);
    expect(semesterOf("HK 9")).toBe(9);
    expect(semesterOf("abc")).toBeNull();
  });
});
