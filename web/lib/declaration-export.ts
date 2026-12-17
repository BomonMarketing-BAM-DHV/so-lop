// Xuất bản kê khai (0029) ra Excel theo khung BM01-QTGLV: 4 phần, cộng từng phần, tổng giờ chuẩn.
// Cột "MC" ghi số thứ tự file trong ZIP minh chứng (cùng thứ tự sortForExport/zipName). Mã CBGD để trống cho người kê khai tự điền.
import { lineHours, SECTIONS, totals, type Declaration, type Line } from "./declaration";
import type { Evidence } from "./evidence";
import { safeName, sortForExport } from "./evidence-export";

export type Cell = string | number | null;
const vnDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Bảng (mảng hàng) cho trang tính; tách riêng để kiểm thử. */
export function declarationRows(d: Pick<Declaration, "title" | "from_date" | "to_date">, lines: Line[], attached: Evidence[], fullName: string): Cell[][] {
  const order = new Map(sortForExport(attached).map((e, i) => [e.id, String(i + 1).padStart(3, "0")]));
  const t = totals(lines);
  const rows: Cell[][] = [
    ["BẢNG KÊ KHAI GIỜ GIẢNG VÀ GIỜ NCKH (bản nháp theo BM01)"],
    [d.title, `Từ ${vnDay(d.from_date)} đến ${vnDay(d.to_date)}`],
    ["Họ và tên:", fullName, "Mã CBGD:", ""],
    [],
    ["TT", "Mã mục", "Nội dung", "ĐVT", "Số lượng", "Định mức", "Số giờ", "Thông tin minh chứng", "MC (số file trong ZIP)"],
  ];
  for (const s of SECTIONS) {
    const ls = lines.filter((l) => l.section === s.v).sort((a, b) => a.position - b.position);
    rows.push([s.roman, "", `${s.label} (${s.unit})`]);
    ls.forEach((l, i) => rows.push([
      i + 1, l.code ?? "", l.content, l.unit ?? "", l.quantity, l.rate, lineHours(l), l.evidence_note ?? "",
      l.evidence_ids.map((id) => order.get(id)).filter(Boolean).join(", "),
    ]));
    rows.push(["", "", `Cộng phần ${s.roman}`, "", null, null, ls.reduce((a, l) => a + lineHours(l), 0)]);
  }
  rows.push([], ["", "", "Tổng giờ chuẩn = I + II/3 + III + IV/3", "", null, null, t.tong]);
  rows.push(["", "", `(I = ${t.giang_day}; II = ${t.nckh} → ${t.nckh_chuan}; III = ${t.huong_dan}; IV = ${t.hanh_chinh} → ${t.hanh_chinh_chuan})`]);
  rows.push([], ["Số liệu do giảng viên tự kê khai, chỉ để tham khảo; Khoa và các phòng xác nhận số chốt."]);
  return rows;
}

export async function downloadDeclarationExcel(d: Pick<Declaration, "title" | "from_date" | "to_date">, lines: Line[], attached: Evidence[], fullName: string) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet(declarationRows(d, lines, attached, fullName));
  ws["!cols"] = [{ wch: 5 }, { wch: 8 }, { wch: 60 }, { wch: 10 }, { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 50 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BM01 nhap");
  XLSX.writeFile(wb, `${safeName(d.title)}.xlsx`);
}
