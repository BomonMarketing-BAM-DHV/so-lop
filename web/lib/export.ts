// Xuất "Phiếu điểm quá trình – cuối kỳ" (28/12/2026: GK đổi tên thành điểm quá trình) ra Excel (LEGACY_LOGIC §8, bản rút gọn).
// xlsx (~400 KB) chỉ tải khi bấm xuất, không nằm sẵn trong trang lớp.
import { scoreInWords } from "./grading/words";
import { todayVN } from "./schedule";

export type ExportRow = { mssv: string; name: string; ckGroup: string; gk: number | null; ck: number | null; note: string };

export async function exportGradeSheet(opts: { courseName: string; sectionCode: string; semester: string; school: string; lecturer?: string; rows: ExportRow[] }) {
  const aoa: (string | number | null)[][] = [
    [opts.school.toUpperCase()],
    ["PHIẾU ĐIỂM QUÁ TRÌNH – CUỐI KỲ"],
    [`Học phần: ${opts.courseName}`],
    [`Mã lớp: ${opts.sectionCode}`, "", "", `Học kỳ: ${opts.semester}`],
    [`Giảng viên: ${opts.lecturer ?? ""}`],
    [],
    ["STT", "MSSV", "Họ tên", "Nhóm tiểu luận", "Điểm QT (số)", "Điểm QT (chữ)", "Điểm CK (số)", "Điểm CK (chữ)", "Ghi chú"],
    ...opts.rows.map((r, i) => [
      i + 1,
      r.mssv,
      r.name,
      r.ckGroup,
      r.gk,
      scoreInWords(r.gk),
      r.ck,
      scoreInWords(r.ck),
      r.note,
    ]),
    [],
    ["", "", "", "", "", "", `Ngày ${new Date().getDate()} tháng ${new Date().getMonth() + 1} năm ${new Date().getFullYear()}`],
    ["", "", "", "", "", "", "GIẢNG VIÊN"],
    [],
    [],
    ["", "", "", "", "", "", opts.lecturer ?? ""],
  ];
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 5 }, { wch: 13 }, { wch: 28 }, { wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 22 }];
  // Định dạng 1 chữ số thập phân cho cột điểm
  for (let r = 7; r < 7 + opts.rows.length; r++) {
    for (const c of [4, 6]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && typeof cell.v === "number") cell.z = "0.0";
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Phiếu điểm");
  XLSX.writeFile(wb, `Phieu-diem-${opts.sectionCode}.xlsx`);
}

/** Bảng điểm chi tiết (dùng cho "Xuất Excel/CSV" ở thanh công cụ nổi). */
export type DetailRow = Record<string, string | number | null>;

function detailFileName(sectionCode: string, ext: string) {
  return `Bang-diem-${sectionCode}-${todayVN()}.${ext}`;
}

export async function exportDetailXlsx(sectionCode: string, rows: DetailRow[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Bảng điểm");
  XLSX.writeFile(wb, detailFileName(sectionCode, "xlsx"));
}

/** CSV UTF-8 có BOM để Excel trên Mac/Windows hiện đúng tiếng Việt. */
export function toCsv(rows: DetailRow[]): string {
  if (!rows.length) return "";
  const head = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + [head.map(esc).join(","), ...rows.map((r) => head.map((h) => esc(r[h])).join(","))].join("\r\n");
}

export function exportDetailCsv(sectionCode: string, rows: DetailRow[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = detailFileName(sectionCode, "csv");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
