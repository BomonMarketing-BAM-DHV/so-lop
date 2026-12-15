// Cây đầu mục dùng chung (0026): danh mục việc, nhóm việc bộ môn, mục riêng trong lớp. Tối đa 5 cấp như database.
export const MAX_DEPTH = 5;

export type TreeNode = { id: string; parent_id: string | null; name: string; sort_order: number; hidden?: boolean };
export type TreeRow<T extends TreeNode> = { node: T; depth: number; children: TreeRow<T>[] };

const by = (a: TreeNode, b: TreeNode) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi");

/** Dựng cây. Mục có mục cha không còn (hoặc vòng lặp) thành mục gốc. */
export function buildTree<T extends TreeNode>(nodes: T[]): TreeRow<T>[] {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string | null, T[]>();
  for (const n of nodes) {
    const p = n.parent_id && ids.has(n.parent_id) && n.parent_id !== n.id ? n.parent_id : null;
    kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  const seen = new Set<string>();
  const grow = (p: string | null, depth: number): TreeRow<T>[] =>
    (kids.get(p) ?? [])
      .sort(by)
      .filter((n) => !seen.has(n.id) && (seen.add(n.id), true))
      .map((node) => ({ node, depth, children: grow(node.id, depth + 1) }));
  const rows = grow(null, 1);
  // mục nằm trong vòng lặp (không tới được từ gốc): đưa lên gốc
  const lost = nodes.filter((n) => !seen.has(n.id)).sort(by);
  for (const n of lost) if (!seen.has(n.id)) { seen.add(n.id); rows.push({ node: n, depth: 1, children: grow(n.id, 2) }); }
  return rows;
}

/** Duyệt cây theo thứ tự hiển thị. */
export function flatten<T extends TreeNode>(rows: TreeRow<T>[]): TreeRow<T>[] {
  return rows.flatMap((r) => [r, ...flatten(r.children)]);
}

/** Danh sách tên từ gốc tới mục này. */
export function pathOf<T extends TreeNode>(id: string | null | undefined, byId: Map<string, T>): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  let cur = id ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return out;
}

export const pathLabel = <T extends TreeNode>(id: string | null | undefined, byId: Map<string, T>) =>
  pathOf(id, byId).map((n) => n.name).join(" › ");

/** id của mục và mọi mục con cháu. */
export function subtreeIds<T extends TreeNode>(id: string, nodes: T[]): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of nodes) if (n.parent_id && out.has(n.parent_id) && !out.has(n.id)) { out.add(n.id); grew = true; }
  }
  return out;
}

/** Số cấp của nhánh tính từ mục này (mục không có con = 1). */
export function heightOf<T extends TreeNode>(id: string, nodes: T[]): number {
  const kids = nodes.filter((n) => n.parent_id === id && n.id !== id);
  return 1 + Math.max(0, ...kids.map((k) => heightOf(k.id, nodes.filter((n) => n.id !== id))));
}

/** Chuyển mục `id` vào dưới `parent` (null = lên gốc) có hợp lệ không: không vào chính nhánh của nó, không quá MAX_DEPTH cấp. */
export function canMoveUnder<T extends TreeNode>(id: string, parent: string | null, nodes: T[], max = MAX_DEPTH): boolean {
  if (parent === null) return heightOf(id, nodes) <= max;
  if (subtreeIds(id, nodes).has(parent)) return false;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return pathOf(parent, byId).length + heightOf(id, nodes) <= max;
}

/** Các mục cùng cấp (cùng mục cha), theo thứ tự. */
export function siblings<T extends TreeNode>(node: T, nodes: T[]): T[] {
  const ids = new Set(nodes.map((n) => n.id));
  const p = node.parent_id && ids.has(node.parent_id) ? node.parent_id : null;
  return nodes.filter((n) => (n.parent_id && ids.has(n.parent_id) ? n.parent_id : null) === p).sort(by);
}

/** Đổi chỗ với mục liền trên / liền dưới: trả về thứ tự id mới của cấp đó, hoặc null nếu không đổi được. */
export function moveWithin<T extends TreeNode>(node: T, nodes: T[], dir: -1 | 1): string[] | null {
  const list = siblings(node, nodes).map((n) => n.id);
  const i = list.indexOf(node.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}

/** Thụt vào: thành mục con cuối của mục liền trên cùng cấp. Trả về id mục cha mới, hoặc null nếu không được. */
export function indentTarget<T extends TreeNode>(node: T, nodes: T[]): string | null {
  const list = siblings(node, nodes);
  const i = list.findIndex((n) => n.id === node.id);
  if (i <= 0) return null;
  const target = list[i - 1].id;
  return canMoveUnder(node.id, target, nodes) ? target : null;
}

/** Lùi ra: lên ngang hàng mục cha. Trả về { parent } mới (có thể null = gốc), hoặc undefined nếu đã ở gốc. */
export function outdentTarget<T extends TreeNode>(node: T, nodes: T[]): { parent: string | null } | undefined {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const p = node.parent_id ? byId.get(node.parent_id) : undefined;
  if (!p) return undefined;
  return { parent: p.parent_id && byId.has(p.parent_id) ? p.parent_id : null };
}

/** Ô chọn: mọi mục theo cây, tên thụt theo cấp ("— " mỗi cấp), bỏ mục ẩn trừ mục đang chọn. */
export function treeOptions<T extends TreeNode>(nodes: T[], keep?: string | null): { id: string; label: string; depth: number }[] {
  return flatten(buildTree(nodes))
    .filter((r) => !r.node.hidden || r.node.id === keep)
    .map((r) => ({ id: r.node.id, label: `${"— ".repeat(r.depth - 1)}${r.node.name}`, depth: r.depth }));
}
