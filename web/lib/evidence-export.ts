// Dùng lại kho minh chứng: tải ZIP các file đang lọc và xuất Excel "Bảng kê minh chứng" để kê khai.
// Tên file trong ZIP có số thứ tự trùng cột STT của bảng kê. Không có cột CCCD, số tài khoản.
import { fileUrl } from "./files";
import { categoryLabel, roleLabel, type Evidence } from "./evidence";

const vnDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

/** Tên an toàn cho file trong ZIP: bỏ ký tự cấm, giữ tiếng Việt, tối đa 80 ký tự. */
export function safeName(s: string) {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim() || "minh-chung";
}

/** Đuôi file theo đường dẫn lưu (vd .pdf). */
export const extOf = (e: Pick<Evidence, "storage_path">) => e.storage_path?.match(/\.[A-Za-z0-9]{1,6}$/)?.[0]?.toLowerCase() ?? "";

/** Sắp theo ngày diễn ra (cũ trước), chưa có ngày để cuối, rồi theo tên. */
export function sortForExport(list: Evidence[]) {
  return [...list].sort((a, b) => (a.happened_on ?? "9999").localeCompare(b.happened_on ?? "9999") || a.title.localeCompare(b.title, "vi"));
}

/** Tên file trong ZIP: "003_Quyet dinh 721.pdf". */
export function zipName(e: Evidence, i: number) {
  const ext = extOf(e);
  const base = safeName(e.title.toLowerCase().endsWith(ext) ? e.title.slice(0, -ext.length) : e.title);
  return `${String(i + 1).padStart(3, "0")}_${base}${ext}`;
}

export type ExportRow = Record<string, string | number>;

/** Các dòng của bảng kê (cùng thứ tự với ZIP). `nameOf`: tên người tải lên (khi là minh chứng của người khác). */
export function exportRows(list: Evidence[], uid: string, nameOf?: (id: string) => string | undefined): ExportRow[] {
  return sortForExport(list).map((e, i) => ({
    "STT": i + 1,
    "Ngày diễn ra": vnDay(e.happened_on),
    "Tên minh chứng": e.title,
    "Loại": categoryLabel(e.category),
    "Thông tin kê khai": e.note ?? "",
    "Việc": e.my_items?.title ?? e.dept_tasks?.title ?? "",
    "Vai trò của tôi": e.owner_id === uid ? roleLabel(e.owner_role) : e.evidence_tags?.some((t) => t.user_id === uid && t.status === "xac_nhan") ? "Được gắn thẻ" : "Xem với tư cách trưởng bộ môn",
    "% đóng góp": e.owner_id === uid && e.owner_share != null ? Number(e.owner_share) : "",
    "Người tải lên": e.owner_id === uid ? "Tôi" : (nameOf?.(e.owner_id) ?? "Đồng nghiệp"),
    "File trong ZIP / link": e.kind === "link" ? (e.url ?? "") : zipName(e, i),
  }));
}

/** Xuất Excel bảng kê minh chứng (tải về máy). */
export async function downloadExcel(fileName: string, rows: ExportRow[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [6, 12, 40, 26, 40, 30, 16, 10, 18, 40].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Bang ke minh chung");
  XLSX.writeFile(wb, fileName);
}

/** Tải các file (bỏ link) rồi nén ZIP; kèm danh sách link trong "000_Danh sach link.txt". Trả số file không tải được. */
export async function downloadZip(fileName: string, list: Evidence[], onProgress?: (done: number, total: number) => void): Promise<number> {
  const { zipSync } = await import("fflate");
  const sorted = sortForExport(list);
  const files: Record<string, Uint8Array> = {};
  const links: string[] = [];
  let failed = 0;
  const total = sorted.filter((e) => e.kind === "file" && e.storage_path).length;
  let done = 0;
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (e.kind === "link") {
      if (e.url) links.push(`${String(i + 1).padStart(3, "0")}. ${e.title}: ${e.url}`);
      continue;
    }
    if (!e.storage_path) continue;
    try {
      const url = await fileUrl("evidence", e.storage_path, e.storage);
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      files[zipName(e, i)] = new Uint8Array(await res.arrayBuffer());
    } catch {
      failed++;
    }
    onProgress?.(++done, total);
  }
  if (links.length) files["000_Danh sach link.txt"] = new TextEncoder().encode(links.join("\r\n"));
  const zip = zipSync(files, { level: 0 }); // ảnh / PDF đã nén sẵn: chỉ đóng gói cho nhanh
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return failed;
}
