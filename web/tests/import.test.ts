import { describe, expect, it } from "vitest";
import { detectColumns, extractRoster, normCode, normKey } from "@/lib/import/normalize";

describe("chuẩn hoá", () => {
  it("MSSV chữ hoa, bỏ khoảng trắng", () => expect(normCode(" 241a 370001 ")).toBe("241A370001"));
  it("khoá so khớp bỏ dấu, đ→d", () => expect(normKey("Báo cáo Nhóm 1.pdf")).toBe("baocaonhom1pdf"));
  it("khoá so khớp tên", () => expect(normKey("Đặng Thị Ánh")).toBe("dangthianh"));
});

describe("nhận cột & đọc danh sách", () => {
  it("file của trường: tiêu đề ở dòng 3, tách Họ lót / Tên, có dòng trống và trùng", () => {
    const rows = [
      ["TRƯỜNG ĐẠI HỌC ...", "", "", "", ""],
      ["DANH SÁCH SINH VIÊN LỚP HỌC PHẦN", "", "", "", ""],
      ["STT", "Mã SV", "Họ lót", "Tên", "Email"],
      [1, "241a370001", "Nguyễn Văn", "An", "AN@ST.EXAMPLE.COM"],
      [2, "241A370002", "Trần Thị", "Bình", ""],
      ["", "", "", "", ""],
      [3, "241A370001", "Nguyễn Văn", "An", ""],
      [4, "", "Lê", "Chi", ""],
      [5, "241A370003", "", "", ""],
      [6, "241A370004", "Phạm", "Dũng", ""],
    ];
    const map = detectColumns(rows)!;
    expect(map).toMatchObject({ headerRow: 2, code: 1, lastName: 2, firstName: 3, email: 4 });
    const out = extractRoster(rows, map, ["241A370004"]);
    expect(out.map((r) => [r.mssv, r.ho_ten, r.problem])).toEqual([
      ["241A370001", "Nguyễn Văn An", undefined],
      ["241A370002", "Trần Thị Bình", undefined],
      ["241A370001", "Nguyễn Văn An", "trùng trong file"],
      ["", "Lê Chi", "thiếu MSSV"],
      ["241A370003", "", "thiếu họ tên"],
      ["241A370004", "Phạm Dũng", "đã có trong lớp"],
    ]);
    expect(out[0].email).toBe("an@st.example.com");
    expect(out[0].line).toBe(4);
  });

  it("file của sheet cũ: MSSV + Họ và Tên + SĐT", () => {
    const rows = [["", "MSSV", "Họ và Tên", "Email", "SĐT"], ["", "SV01", "A B", "a@x.com", "0901"]];
    const map = detectColumns(rows)!;
    expect(map).toMatchObject({ headerRow: 0, code: 1, fullName: 2, email: 3, phone: 4 });
    expect(extractRoster(rows, map)[0]).toMatchObject({ mssv: "SV01", ho_ten: "A B", sdt: "0901" });
  });

  it("không có cột MSSV → null", () => {
    expect(detectColumns([["Họ tên", "Lớp"], ["A", "B"]])).toBeNull();
  });
});

import { generateDates, shortDate } from "@/lib/schedule";
describe("lịch học", () => {
  it("sinh ngày theo thứ trong tuần", () => {
    // 07/09/2026 là Thứ 2
    expect(generateDates("2026-09-07", [1, 3], 4)).toEqual(["2026-09-07", "2026-09-09", "2026-09-14", "2026-09-16"]);
    expect(generateDates("2026-09-08", [1], 1)).toEqual(["2026-09-14"]);
    expect(shortDate("2026-09-07")).toBe("T2 07/09");
  });
});
