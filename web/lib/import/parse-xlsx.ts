// Đọc file .xlsx / .xls / .csv thành mảng các dòng (chạy trên trình duyệt).
import type { Cell } from "./normalize";

export async function readSheetRows(file: File): Promise<{ sheet: string; rows: Cell[][] }[]> {
  const [XLSX, buf] = await Promise.all([import("xlsx"), file.arrayBuffer()]); // tải thư viện khi cần
  const wb = XLSX.read(buf, { type: "array", cellDates: true, codepage: 65001 });
  return wb.SheetNames.map((name) => ({
    sheet: name,
    rows: XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[name], { header: 1, raw: false, defval: "" }),
  }));
}
