// Bài nhóm (28/12/2026): một bạn nộp là cả nhóm được ghi nộp, nên giảng viên cần đếm theo NHÓM
// ("3/8 nhóm đã nộp"), không đếm theo từng sinh viên ("12/60") như trước.
type Member = { id: string; tt_group_id: string | null; ck_group_id: string | null };

export function groupKeyOf(kind: string | null | undefined): "tt_group_id" | "ck_group_id" | null {
  return kind === "group_mid" ? "tt_group_id" : kind === "group_final" ? "ck_group_id" : null;
}

/** Số nhóm đã nộp / số nhóm có sinh viên, kèm số bạn chưa có nhóm. null = bài cá nhân. */
export function groupProgress(kind: string | null | undefined, members: Member[], submitted: Set<string>): { done: number; total: number; noGroup: number } | null {
  const key = groupKeyOf(kind);
  if (!key) return null;
  const all = new Set<string>();
  const done = new Set<string>();
  let noGroup = 0;
  for (const m of members) {
    const g = m[key];
    if (!g) {
      noGroup++;
      continue;
    }
    all.add(g);
    if (submitted.has(m.id)) done.add(g);
  }
  return { done: done.size, total: all.size, noGroup };
}
