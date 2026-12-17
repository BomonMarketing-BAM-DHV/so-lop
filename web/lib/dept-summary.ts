// Tổng hợp minh chứng và kê khai của bộ môn (0030): chỉ trưởng bộ môn / quản trị gọi được RPC dept_evidence_summary.
import { categoryLabel } from "./evidence";
import { safeName } from "./evidence-export";
import { sb } from "./supabase/client";

export type SummaryRow = {
  user_id: string; full_name: string | null; email: string | null; role: string;
  evidence_count: number; by_category: Record<string, number>; tags_confirmed: number; tags_pending: number;
  declaration_title: string | null; declaration_updated: string | null;
  h_giang_day: number; h_nckh: number; h_huong_dan: number; h_hanh_chinh: number; h_tong: number;
};

export async function fetchDeptSummary(dept: string, from: string, to: string): Promise<SummaryRow[]> {
  const { data, error } = await sb().rpc("dept_evidence_summary", { p_dept: dept, p_from: from, p_to: to });
  if (error) throw error;
  return ((data ?? []) as SummaryRow[]).map((r) => ({
    ...r, by_category: r.by_category ?? {},
    h_giang_day: Number(r.h_giang_day), h_nckh: Number(r.h_nckh), h_huong_dan: Number(r.h_huong_dan), h_hanh_chinh: Number(r.h_hanh_chinh), h_tong: Number(r.h_tong),
  }));
}

export const personName = (r: Pick<SummaryRow, "full_name" | "email">) => r.full_name?.trim() || r.email || "Thành viên";
export const categoryText = (c: Record<string, number>) =>
  Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${categoryLabel(k)} ${n}`).join(", ");

/** Hàng cho Excel; tách riêng để kiểm thử. */
export function summaryRows(rows: SummaryRow[]) {
  return rows.map((r, i) => ({
    STT: i + 1, "Họ tên": personName(r), "Minh chứng tự tải lên": r.evidence_count, "Theo loại": categoryText(r.by_category),
    "Được gắn thẻ (đã xác nhận)": r.tags_confirmed, "Đang chờ xác nhận": r.tags_pending, "Đợt kê khai": r.declaration_title ?? "Chưa lập",
    "I. Giảng dạy": r.h_giang_day, "II. NCKH (giờ NCKH)": r.h_nckh, "III. Hướng dẫn": r.h_huong_dan, "IV. Hành chính (giờ HC)": r.h_hanh_chinh,
    "Tổng giờ chuẩn": r.h_tong,
  }));
}

export async function downloadSummary(deptName: string, from: string, to: string, rows: SummaryRow[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(summaryRows(rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Tong hop");
  XLSX.writeFile(wb, `${safeName(`Tong hop ${deptName} ${from} ${to}`)}.xlsx`);
}
