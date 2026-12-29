// Các nhóm nhận xét và chấm điểm nhóm thuyết trình (29/12/2026, thầy Kiên; SQL 0054).
// Điểm 0–10, lẻ tới 0,1. Gõ "7,5" hay "7.5" đều được.

export type GroupReview = { id: string; target_id: string; reviewer_id: string; score: number; comment: string; updated_at: string };

/** Đọc điểm sinh viên gõ: null = để trống, "bad" = sai (ngoài 0–10 hoặc lẻ quá 0,1). */
export function parseReviewScore(raw: string): number | null | "bad" {
  const t = raw.trim().replace(",", ".");
  if (!t) return null;
  if (!/^\d{1,2}(\.\d)?$/.test(t)) return "bad";
  const v = Number(t);
  return v >= 0 && v <= 10 ? v : "bad";
}

/** "7,5" (dấu phẩy như bảng điểm của trường). */
export const fmtScore = (v: number, digits = 1) => v.toFixed(digits).replace(/\.?0+$/, (m) => (m.startsWith(".") ? "" : m)).replace(".", ",");

export type ReviewSummary = { count: number; avg: number | null; avg1: number | null };

/** Điểm trung bình các nhóm chấm cho một nhóm: avg (2 số lẻ để xem), avg1 (làm tròn 0,1 để ghi vào điểm nhóm). */
export function reviewSummary(reviews: Pick<GroupReview, "score">[]): ReviewSummary {
  if (!reviews.length) return { count: 0, avg: null, avg1: null };
  const s = reviews.reduce((a, r) => a + Number(r.score), 0) / reviews.length;
  return { count: reviews.length, avg: Math.round(s * 100) / 100, avg1: Math.round(s * 10 + 1e-9) / 10 };
}
