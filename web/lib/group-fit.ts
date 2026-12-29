// Tối đa mỗi nhóm tự khớp sĩ số (28/12/2026, thầy Kiên: "60 bạn chia 8 nhóm thì tự fit theo số lượng thực tế").
// Sĩ số n (không tính bạn học ghép ở lớp khác) chia đều cho k nhóm: n mod k nhóm được ceil(n/k) bạn, các nhóm còn lại
// floor(n/k) bạn, vd 60 ÷ 8 → 4 nhóm 8 bạn, 4 nhóm 7 bạn. Nhóm nào cũng có thể là nhóm "lớn" (ai vào trước được trước);
// khi đã đủ số nhóm lớn thì các nhóm còn lại dừng ở số nhỏ. Database kiểm cùng luật này (0051, pick_my_group).
// Không bao giờ rút bạn đã vào: nhóm đang vượt số mới chỉ không nhận thêm.

export type FitPlan = { n: number; k: number; big: number; small: number; nBig: number; nSmall: number };

export function fitPlan(n: number, k: number): FitPlan | null {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n <= 0 || k <= 0) return null;
  const small = Math.floor(n / k);
  const nBig = n - small * k;
  return { n, k, big: nBig ? small + 1 : small, small, nBig, nSmall: k - nBig };
}

/** Dòng giải thích, vd "60 SV ÷ 8 nhóm → 4 nhóm 8 bạn, 4 nhóm 7 bạn". */
export function fitText(p: FitPlan): string {
  const parts = [];
  if (p.nBig) parts.push(`${p.nBig} nhóm ${p.big} bạn`);
  if (p.nSmall && p.small > 0) parts.push(`${p.nSmall} nhóm ${p.small} bạn`);
  if (p.nSmall && p.small === 0) parts.push(`${p.nSmall} nhóm trống`);
  return `${p.n} SV ÷ ${p.k} nhóm → ${parts.join(", ")}`;
}

/**
 * Số chỗ của từng nhóm lúc này theo sĩ số (members = số bạn đang có của từng nhóm, cùng thứ tự).
 * Nhóm đã có ≥ số lớn giữ số lớn (hoặc số đang có nếu vượt); còn suất nhóm lớn thì mọi nhóm chưa đủ được tới số lớn,
 * hết suất thì dừng ở số nhỏ (nhóm đang ở số nhỏ không nhận thêm).
 */
export function fitCaps(p: FitPlan, members: number[]): number[] {
  const usedBig = members.filter((m) => m >= p.big && p.big > p.small).length;
  const bigLeft = p.nBig - usedBig > 0;
  return members.map((m) => (m >= p.big ? Math.max(m, p.big) : bigLeft ? p.big : p.small));
}

/** Nhóm này còn nhận thêm được không. */
export const fitOpen = (p: FitPlan, members: number[], i: number) => members[i] < fitCaps(p, members)[i];

/**
 * Ô "Tối đa mỗi nhóm" mở lên là Tự khớp hay Tự đặt (29/12/2026, lớp IMC: thầy đã đổi sang Tự đặt 4 mà ô vẫn hiện Tự khớp,
 * bấm Lưu là quay lại luật cũ). Lớp đã lưu pick_fit thì theo đúng giá trị đó; lớp cũ chưa có pick_fit thì coi số đã lưu
 * bằng số gợi ý cũ (làm tròn lên) là chưa tự đặt.
 */
export function initialFit(pickFit: unknown, savedMax: number | null, n: number, k: number): boolean {
  if (pickFit === true) return true;
  if (pickFit === false) return false;
  return !savedMax || savedMax === Math.ceil(n / Math.max(1, k));
}

export type SplitHint = { ratio: number; maxOther: number; suggest: number };

/**
 * Số nhóm loại này gấp r lần loại kia (vd 18 nhóm cuối kỳ cho 9 nhóm thuyết trình) thường là sinh viên tách mỗi nhóm
 * kia thành r nhóm. Tự khớp chia đều cả lớp có thể chặn nhóm đông nhất tách đều (lớp IMC 29/12: 65 ÷ 18 → 11 nhóm 4,
 * 7 nhóm 3, nhóm thuyết trình 8 bạn không tách 4+4 được). Trả số nên tự đặt (ceil(nhóm đông nhất / r)) khi tự khớp chặn,
 * null khi không liên quan.
 */
export function splitHint(otherSizes: number[], kHere: number, plan: FitPlan | null): SplitHint | null {
  const kOther = otherSizes.length;
  if (!plan || kOther === 0 || kHere < 2 * kOther || kHere % kOther !== 0) return null;
  const ratio = kHere / kOther;
  const maxOther = Math.max(0, ...otherSizes);
  if (maxOther === 0) return null;
  const suggest = Math.ceil(maxOther / ratio);
  return plan.small < suggest ? { ratio, maxOther, suggest } : null;
}
