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
  | { op: "update"; id: string; values: Partial<Content> }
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
/** Thứ tự đề tài: detail.no nếu có; dòng chưa có số (dữ liệu cũ) xếp sau, theo số trong tên. */
export function orderOf(g: PRow): number {
  const no = g.detail?.no;
  return typeof no === "number" ? no : 1e6 + numIn(g.name);
}
export const isTeam = (g: PRow, members: ReadonlyMap<string, number>) => teamNo(g.name) != null || (members.get(g.id) ?? 0) > 0;

/** Tách dòng nhóm với dòng đề tài chưa giao nhóm (29/12/2026, thầy Kiên: "đề tài bị trùng cấp với nhóm thuyết trình, tách ra"):
 *  dòng nhóm = "Nhóm N" hoặc đang có sinh viên; còn lại ("Đề tài k", không sinh viên) là đề tài. */
export function splitTeams<G extends { id: string; name: string }>(rows: readonly G[], members: ReadonlyMap<string, number>): { teams: G[]; topics: G[] } {
  const teams: G[] = [];
  const topics: G[] = [];
  for (const g of rows) (teamNo(g.name) != null || (members.get(g.id) ?? 0) > 0 ? teams : topics).push(g);
  return { teams, topics };
}

/** Số sinh viên mỗi nhóm (cả nhóm giữa kỳ và cuối kỳ). */
export function memberCounts(enrollments: readonly { tt_group_id?: string | null; ck_group_id?: string | null }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of enrollments) for (const id of [e.tt_group_id, e.ck_group_id]) if (id) m.set(id, (m.get(id) ?? 0) + 1);
  return m;
}

/** Dòng hiện trong bảng đề tài: đề tài chưa có nhóm + nhóm đang có nội dung (nhóm trống không hiện thành dòng). */
/** Bảng đề tài sắp theo buổi thuyết trình (24/12/2026, thầy Kiên: đề tài buổi 2 phải nằm trên đầu);
 *  đề tài chưa chọn buổi xếp cuối; cùng buổi thì theo số thứ tự cố định (detail.no). */
const sessionKey = (g: PRow) => g.present_session ?? 1e6;
export function topicRows(rows: readonly PRow[], members: ReadonlyMap<string, number>) {
  return rows.filter((g) => !isTeam(g, members) || hasContent(g))
    .sort((a, b) => sessionKey(a) - sessionKey(b) || orderOf(a) - orderOf(b) || a.name.localeCompare(b.name, "vi", { numeric: true }));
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

/** Số thứ tự cố định cho mọi dòng đề tài (1..n theo thứ tự đang hiện), để đổi nhóm / đổi buổi không làm dòng nhảy chỗ.
 *  Trả về số mới của từng dòng + thao tác ghi số cho dòng nào đang thiếu / trùng số. */
export function normalizeOrder(rows: readonly PRow[], members: ReadonlyMap<string, number>) {
  const no = new Map<string, number>();
  const ops: Op[] = [];
  topicRows(rows, members).forEach((g, i) => {
    no.set(g.id, i + 1);
    if (g.detail?.no !== i + 1) ops.push({ op: "update", id: g.id, values: { detail: { ...(g.detail ?? {}), no: i + 1 } } });
  });
  return { no, ops };
}
const withNo = (c: Content, no: number | undefined): Content => (no == null ? c : { ...c, detail: { ...c.detail, no } });

/** Chọn nhóm cho đề tài g (rows: mọi dòng cùng loại TT / CK): target = id dòng nhóm, "new" = nhóm mới, null = bỏ chọn.
 *  Đề tài nào cũng giữ đúng chỗ của nó trong bảng: số thứ tự (detail.no) đi theo nội dung đề tài. */
export function planPick(rows: readonly PRow[], members: ReadonlyMap<string, number>, g: PRow, target: string | "new" | null): Op[] {
  if (target === g.id) return [];
  const gTeam = isTeam(g, members);
  if (target == null && !gTeam) return [];
  const t = target && target !== "new" ? rows.find((x) => x.id === target) : undefined;
  if (target && target !== "new" && !t) return [];
  const norm = normalizeOrder(rows, members);
  // Dòng sắp được ghi lại toàn bộ nội dung thì không cần thao tác ghi số riêng
  const touched = new Set([g.id, t?.id]);
  const ops: Op[] = norm.ops.filter((o) => o.op !== "update" || !touched.has(o.id));
  const mine = withNo(content(g), norm.no.get(g.id));
  if (target == null) {
    ops.push({ op: "insert", values: { kind: g.kind, name: freeTopicName(rows, norm.no.get(g.id) ?? rows.length + 1), ...mine } }, { op: "update", id: g.id, values: EMPTY });
    return ops;
  }
  if (target === "new") {
    const n = Math.max(0, ...teamRows(rows, members).map((x) => teamNo(x.name) ?? 0)) + 1;
    ops.push({ op: "insert", values: { kind: g.kind, name: `Nhóm ${n}`, ...mine } }, gTeam ? { op: "update", id: g.id, values: EMPTY } : { op: "delete", id: g.id });
    return ops;
  }
  ops.push({ op: "update", id: t!.id, values: mine });
  if (gTeam || hasContent(t!)) ops.push({ op: "update", id: g.id, values: withNo(content(t!), norm.no.get(t!.id)) });
  else ops.push({ op: "delete", id: g.id }); // dòng đề tài rỗng, không có sinh viên
  return ops;
}

/** Xoá đề tài: dòng đề tài thì xoá hẳn; dòng nhóm thì chỉ xoá nội dung, sinh viên vẫn ở nhóm. */
export function planRemove(members: ReadonlyMap<string, number>, g: PRow): Op[] {
  return isTeam(g, members) ? [{ op: "update", id: g.id, values: EMPTY }] : [{ op: "delete", id: g.id }];
}

/** Thêm đề tài mới ở cuối bảng (đánh lại số cho dòng cũ nếu thiếu, để dòng mới không chen lên giữa). */
export function planAdd(rows: readonly PRow[], members: ReadonlyMap<string, number>, kind: PRow["kind"]): Op[] {
  const norm = normalizeOrder(rows, members);
  const no = norm.no.size + 1;
  return [...norm.ops, { op: "insert", values: { kind, name: freeTopicName(rows, no), ...EMPTY, detail: { no } } }];
}
