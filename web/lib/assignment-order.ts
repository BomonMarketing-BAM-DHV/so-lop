// Số thứ tự bài tập (Bài 1, 2, 3…) luôn liền nhau theo thứ tự hiện có.
// Cột (class_id, no) là duy nhất nên đổi số làm 2 bước: đưa các bài cần đổi sang số âm tạm, rồi gán số mới.

export type Numbered = { id: string; no: number };

/** Danh sách id theo thứ tự mới; `moveId` (nếu có) chuyển tới vị trí `target` (1 = đầu). */
export function orderAfterMove(list: Numbered[], moveId?: string, target?: number): string[] {
  const ids = [...list].sort((a, b) => a.no - b.no).map((a) => a.id);
  if (!moveId || target == null) return ids;
  const from = ids.indexOf(moveId);
  if (from < 0) return ids;
  ids.splice(from, 1);
  const at = Math.min(Math.max(1, Math.round(target)), ids.length + 1) - 1;
  ids.splice(at, 0, moveId);
  return ids;
}

/** Các bước cập nhật để bài thứ i trong `order` mang số i+1. Rỗng nếu không cần đổi. */
export function renumberSteps(list: Numbered[], order: string[]): { id: string; no: number }[][] {
  const cur = new Map(list.map((a) => [a.id, a.no]));
  const changed = order.map((id, i) => ({ id, no: i + 1 })).filter((x) => cur.get(x.id) !== x.no);
  if (!changed.length) return [];
  return [changed.map((x, i) => ({ id: x.id, no: -(i + 1) })), changed];
}
