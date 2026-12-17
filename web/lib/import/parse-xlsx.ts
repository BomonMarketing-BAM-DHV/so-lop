// Đọc file .xlsx / .xls / .csv thành mảng các dòng (chạy trên trình duyệt).
import type { Cell } from "./normalize";

export async function readSheetRows(file: File): Promise<{ sheet: string; rows: Cell[][] }[]> {
  const [XLSX, buf] = await Promise.all([import("xlsx"), file.arrayBuffer()]); // tải thư viện khi cần
  const wb = XLSX.read(buf, { type: "array", cellDates: true, codepage: 65001 });
  // Mã số dài lưu dạng số (vd MSSV 13 chữ số) hiện thành "2.2732E+12": lấy lại đủ chữ số.
  for (const name of wb.SheetNames) {
    for (const [k, c] of Object.entries(wb.Sheets[name])) {
      if (k.startsWith("!") || !c || typeof c !== "object") continue;
      const cell = c as { t?: string; v?: unknown; w?: string };
      if (cell.t === "n" && typeof cell.v === "number" && Number.isInteger(cell.v) && /e\+/i.test(cell.w ?? "")) cell.w = String(cell.v);
    }
  }
  return wb.SheetNames.map((name) => ({
    sheet: name,
    rows: XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[name], { header: 1, raw: false, defval: "" }),
  }));
}
