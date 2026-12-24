// Logic tab "Thuyết trình" (sửa 24/12/2026): đề tài và nhóm cùng nằm trong class_groups.
// - Dòng NHÓM: tên "Nhóm N", hoặc đang có sinh viên. Không bao giờ đổi tên / xoá dòng nhóm ở đây, để sinh viên
//   (kể cả bạn tự chọn nhóm ở Cổng, chỉ thấy được dòng "Nhóm N") giữ nguyên nhóm của mình.
// - Dòng ĐỀ TÀI chưa có nhóm: tên "Đề tài k", không có sinh viên.
// Chọn nhóm = chuyển nội dung đề tài sang dòng nhóm (nhóm đang có đề tài khác thì đổi chỗ hai đề tài).
// Bỏ chọn nhóm = chuyển nội dung ra một dòng "Đề tài k" mới. Hàm ở đây chỉ lập danh sách thao tác, không gọi database.

export type PRow = {
  id: string;
  kind: "TT" | "CK";
  name: string;
  topic: string | null;
  present_session: number | null;
  score: number | null;
  comment: string | null;
  leader_id: string | null;
  detail: Record<string, unknown> | null;
};
export type Content = Pick<PRow, "topic" | "present_session" | "score" | "comment"> & { detail: Record<string, unknown> };
export type Op =
  | { op: "insert"; values: { kind: PRow["kind"]; name: string } & Content }
  | { op: "update"; id: string; values: Content }
  | { op: "delete"; id: string };

export const content = (x: PRow): Content => ({ topic: x.topic, present_session: x.present_session, score: x.score, comment: x.comment, detail: x.detail ?? {} });
export const EMPTY: Content = { topic: null, present_session: null, score: null, comment: null, detail: {} };
export const hasContent = (x: PRow) =>
  !!x.topic?.trim() || x.present_session != null || x.score != null || !!x.comment?.trim() || (typeof x.detail?.guide === "string" && !!x.detail.guide.trim());

/** "Nhóm 3" → 3; tên khác (vd "Đề tài 2") → null. */
export function teamNo(name: string): number | null {
  const m = name.match(/^Nhóm (\d+)$/);
  return m ? Number(m[1]) : null;
}
const numIn = (name: string) => Number(name.match(/\d+/)?.[0] ?? 1e9);
/** Thứ tự đề tài: detail.no nếu có, sau đó số trong tên. */
export function orderOf(g: PRow): number {
  const no = g.detail?.no;
  return typeof no === "number" ? no : numIn(g.name);
}
export const isTeam = (g: PRow, members: ReadonlyMap<string, number>) => teamNo(g.name) != null || (members.get(g.id) ?? 0) > 0;

/** Dòng hiện trong bảng đề tài: đề tài chưa có nhóm + nhóm đang có nội dung (nhóm trống không hiện thành dòng). */
export function topicRows(rows: readonly PRow[], members: ReadonlyMap<string, number>) {
  return rows.filter((g) => !isTeam(g, members) || hasContent(g))
    .sort((a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name, "vi", { numeric: true }));
}
export function teamRows(rows: readonly PRow[], members: ReadonlyMap<string, number>) {
  return rows.filter((g) => isTeam(g, members)).sort((a, b) => numIn(a.name) - numIn(b.name) || a.name.localeCompare(b.name, "vi"));
}

/** Tên "Đề tài k" chưa dùng (k nhỏ nhất ≥ gợi ý). */
export function freeTopicName(rows: readonly PRow[], hint: number) {
  const used = new Set(rows.map((x) => x.name));
  let k = Math.max(1, Math.min(hint, 1e6));
  while (used.has(`Đề tài ${k}`)) k++;
  return `Đề tài ${k}`;
}

/** Chọn nhóm cho đề tài g (rows: mọi dòng cùng loại TT / CK): target = id dòng nhóm, "new" = nhóm mới, null = bỏ chọn. */
export function planPick(rows: readonly PRow[], members: ReadonlyMap<string, number>, g: PRow, target: string | "new" | null): Op[] {
  if (target === g.id) return [];
  const mine = content(g);
  const gTeam = isTeam(g, members);
  if (target == null) {
    if (!gTeam) return [];
    const hint = orderOf(g) < 1e6 ? orderOf(g) : topicRows(rows, members).length + 1;
    return [{ op: "insert", values: { kind: g.kind, name: freeTopicName(rows, hint), ...mine } }, { op: "update", id: g.id, values: EMPTY }];
  }
  if (target === "new") {
    const no = Math.max(0, ...teamRows(rows, members).map((t) => teamNo(t.name) ?? 0)) + 1;
    return [
      { op: "insert", values: { kind: g.kind, name: `Nhóm ${no}`, ...mine } },
      gTeam ? { op: "update", id: g.id, values: EMPTY } : { op: "delete", id: g.id },
    ];
  }
  const t = rows.find((x) => x.id === target);
  if (!t) return [];
  const ops: Op[] = [{ op: "update", id: t.id, values: mine }];
  if (gTeam || hasContent(t)) ops.push({ op: "update", id: g.id, values: content(t) });
  else ops.push({ op: "delete", id: g.id }); // dòng đề tài rỗng, không có sinh viên
  return ops;
}

/** Xoá đề tài: dòng đề tài thì xoá hẳn; dòng nhóm thì chỉ xoá nội dung, sinh viên vẫn ở nhóm. */
export function planRemove(members: ReadonlyMap<string, number>, g: PRow): Op[] {
  return isTeam(g, members) ? [{ op: "update", id: g.id, values: EMPTY }] : [{ op: "delete", id: g.id }];
}
