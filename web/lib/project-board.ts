// "Theo dự án" ở Việc của tôi: chọn nhóm lớn (vd Học cá nhân), mở dần vào dự án con (vd NCS); mỗi mục con là một thẻ.
// Thuần (không gọi database) để kiểm thử được.
import { parseQuick, quickWhen, vnIso } from "./quick-todo";
import { linkOf } from "./repeat";
import { subtreeIds } from "./tree";
import type { ItemType, MyItem } from "./my-items";

/** folder = mục có mục con (bấm để mở); goal = có chỉ tiêu (vd 8 hội thảo); tasks = danh sách việc. */
export type CardKind = "folder" | "goal" | "tasks";
export type BoardCard = {
  /** Mục con; null = việc gắn thẳng vào mục đang mở ("Việc chung"). */
  type: ItemType | null;
  kind: CardKind;
  items: MyItem[];
};

const byDue = (a: MyItem, b: MyItem) => (a.starts_at ?? "9999").localeCompare(b.starts_at ?? "9999") || a.created_at.localeCompare(b.created_at);
const byOrder = (a: ItemType, b: ItemType) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi");
export const kidsOf = (id: string, types: ItemType[]) => types.filter((t) => t.parent_id === id && !t.hidden).sort(byOrder);

/** Thẻ của mục đang mở: mỗi mục con một thẻ (việc ở mục cháu gom vào thẻ mục con), việc gắn thẳng vào mục đang mở lên đầu. */
export function boardOf(nodeId: string, types: ItemType[], items: MyItem[]): BoardCard[] {
  const cards: BoardCard[] = kidsOf(nodeId, types).map((t) => {
    const ids = subtreeIds(t.id, types);
    const kind: CardKind = kidsOf(t.id, types).length ? "folder" : t.target ? "goal" : "tasks";
    return { type: t, kind, items: items.filter((i) => i.type_id && ids.has(i.type_id)).sort(byDue) };
  });
  const own = items.filter((i) => i.type_id === nodeId).sort(byDue);
  return own.length ? [{ type: null, kind: "tasks", items: own }, ...cards] : cards;
}

/** Nhóm lớn: danh mục gốc đang hiện có mục con hoặc có việc. */
export function groupsOf(types: ItemType[], items: Pick<MyItem, "type_id">[]): ItemType[] {
  const used = new Set(items.map((i) => i.type_id));
  return types.filter((t) => !t.parent_id && !t.hidden && (kidsOf(t.id, types).length > 0 || used.has(t.id))).sort(byOrder);
}

/** Đường từ gốc tới mục (để hiện "Học cá nhân › NCS"). */
export function crumbsOf(id: string | null | undefined, types: ItemType[]): ItemType[] {
  const byId = new Map(types.map((t) => [t.id, t]));
  const out: ItemType[] = [];
  const seen = new Set<string>();
  for (let cur = id ? byId.get(id) : undefined; cur && !seen.has(cur.id); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    out.unshift(cur);
  }
  return out;
}

export const isNcs = (name: string) => /^ncs\b|nghiên cứu sinh/i.test(name.trim());
const isStudy = (name: string) => /^học\b|học tập|học cá nhân/i.test(name.trim());

/** NCS đang là nhóm riêng ở gốc trong khi đã có nhóm học tập (vd "Học cá nhân") → gợi ý chuyển NCS vào đó. */
export function ncsMove(types: ItemType[]): { ncs: ItemType; into: ItemType } | null {
  const ncs = types.find((t) => !t.parent_id && isNcs(t.name));
  const into = types.find((t) => !t.parent_id && !t.hidden && t.id !== ncs?.id && isStudy(t.name));
  return ncs && into ? { ncs, into } : null;
}

/** Nhóm học tập ở gốc để đặt NCS mẫu vào (nếu có). */
export const studyGroup = (types: ItemType[]) => types.find((t) => !t.parent_id && !t.hidden && isStudy(t.name)) ?? null;

/** Ngày (yyyy-mm-dd) + giờ (HH:MM, tuỳ chọn). Không ngày → không có hạn, không lên lịch. */
export function entryWhen(day: string | null | undefined, time: string | null | undefined): { starts_at: string | null; all_day: boolean } {
  if (!day) return { starts_at: null, all_day: false };
  return time ? { starts_at: vnIso(day, time), all_day: false } : { starts_at: vnIso(day, "23:59"), all_day: true };
}

/** Thẻ chỉ tiêu: đã dự (theo ngày) và sắp dự / chưa dự. */
export function goalLists(items: MyItem[]) {
  return { done: items.filter((i) => i.done_at).sort(byDue), planned: items.filter((i) => !i.done_at).sort(byDue) };
}

/** Tên ngắn của một lần ghi, theo tên hạng mục: "Hội thảo" → "hội thảo". */
export const entryNoun = (typeName: string) => {
  const n = typeName.trim();
  return n ? n[0].toLocaleLowerCase("vi") + n.slice(1) : "mục";
};

// ===== Sửa cây danh mục ngay trên bảng (27/12/2026 chiều) =====
// Mỗi thao tác (xoá, gộp, chuyển) đổi thành danh sách bước đơn giản để chạy lần lượt và kiểm thử được.
export type TypeOp =
  | { op: "parent"; id: string; parent_id: string | null; name: string }
  | { op: "items"; from: string; to: string | null }
  | { op: "delete"; id: string };

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("vi") === b.trim().toLocaleLowerCase("vi");
const childrenOf = (id: string | null, types: ItemType[]) => types.filter((t) => (t.parent_id ?? null) === id);

/** Tên không trùng với các mục khác cùng chỗ: "Hội thảo" → "Hội thảo (2)". */
export function uniqueName(name: string, siblings: { name: string }[]): string {
  if (!siblings.some((s) => same(s.name, name))) return name;
  for (let i = 2; ; i++) if (!siblings.some((s) => same(s.name, `${name} (${i})`))) return `${name} (${i})`;
}

/** Số cấp của cây con (mục không có con = 1). */
export function heightOf(id: string, types: ItemType[]): number {
  const kids = childrenOf(id, types);
  return 1 + (kids.length ? Math.max(...kids.map((k) => heightOf(k.id, types))) : 0);
}
export const depthOf = (id: string, types: ItemType[]) => crumbsOf(id, types).length;

/** Xoá một danh mục: mục con và việc bên trong chuyển lên mục cha (danh mục chính thì việc thành chưa có danh mục). */
export function deleteOps(id: string, types: ItemType[]): TypeOp[] {
  const t = types.find((x) => x.id === id);
  if (!t) return [];
  const parent = t.parent_id ?? null;
  const taken = childrenOf(parent, types).filter((s) => s.id !== id).map((s) => ({ name: s.name }));
  const ops: TypeOp[] = [];
  for (const k of childrenOf(id, types)) {
    const name = uniqueName(k.name, taken);
    taken.push({ name });
    ops.push({ op: "parent", id: k.id, parent_id: parent, name });
  }
  ops.push({ op: "items", from: id, to: parent }, { op: "delete", id });
  return ops;
}

/** Gộp src vào dst: mục con trùng tên thì gộp tiếp vào nhau, còn lại chuyển sang; việc của src sang dst; xoá src. */
export function mergeOps(src: string, dst: string, types: ItemType[]): TypeOp[] {
  const ops: TypeOp[] = [];
  const dstKids = childrenOf(dst, types);
  const taken = dstKids.map((d) => ({ name: d.name }));
  for (const k of childrenOf(src, types)) {
    const twin = dstKids.find((d) => same(d.name, k.name));
    if (twin) ops.push(...mergeOps(k.id, twin.id, types));
    else {
      const name = uniqueName(k.name, taken);
      taken.push({ name });
      ops.push({ op: "parent", id: k.id, parent_id: dst, name });
    }
  }
  ops.push({ op: "items", from: src, to: dst }, { op: "delete", id: src });
  return ops;
}

/** Nơi có thể chuyển mục id vào (không vào chính nó / mục con của nó, không quá maxDepth cấp). */
export function moveTargets(id: string, types: ItemType[], maxDepth = 5): ItemType[] {
  const inside = subtreeIds(id, types);
  const h = heightOf(id, types);
  const cur = types.find((t) => t.id === id)?.parent_id ?? null;
  return types.filter((t) => !inside.has(t.id) && t.id !== cur && !t.hidden && depthOf(t.id, types) + h <= maxDepth);
}

/** Nơi có thể gộp mục id vào: mục khác không nằm trong nó, cây sau khi gộp không quá maxDepth cấp. */
export function mergeTargets(id: string, types: ItemType[], maxDepth = 5): ItemType[] {
  const inside = subtreeIds(id, types);
  const h = heightOf(id, types) - 1;
  return types.filter((t) => !inside.has(t.id) && !t.hidden && depthOf(t.id, types) + h <= maxDepth);
}

/** Hai danh mục NCS trở lên (vd "Học Nghiên cứu sinh" và "NCS") → gợi ý gộp mục ít mục con hơn vào mục nhiều hơn. */
export function ncsDuplicate(types: ItemType[]): { src: ItemType; dst: ItemType } | null {
  const all = types.filter((t) => isNcs(t.name) && !t.hidden);
  if (all.length < 2) return null;
  const sorted = [...all].sort((a, b) => childrenOf(b.id, types).length - childrenOf(a.id, types).length || depthOf(a.id, types) - depthOf(b.id, types));
  const dst = sorted[0];
  const src = sorted.find((t) => t.id !== dst.id && !subtreeIds(t.id, types).has(dst.id) && !subtreeIds(dst.id, types).has(t.id));
  return src ? { src, dst } : null;
}

/** Thẻ chỉ tiêu đếm "dự" (hội thảo, hội nghị…) hay "đạt" (bài báo, tín chỉ…). */
export const goalVerb = (name: string) => (/hội thảo|hội nghị|seminar|tọa đàm|toạ đàm|sinh hoạt/i.test(name) ? "dự" : "xong");

/** Câu gõ nhanh trong thẻ: "Bài 2 t6 9h https://…" → tên, hạn (tuỳ chọn), link nộp. Không gõ ngày = không có hạn. */
export function parseCardInput(text: string, today: string) {
  const link = linkOf(text);
  const rest = link ? text.replace(link, " ").replace(/\s+/g, " ").trim() : text.trim();
  const p = parseQuick(rest || link || "", today);
  const w = quickWhen(p, null, today);
  return { title: (p.title || rest || link || "").trim(), starts_at: w.starts_at, all_day: w.all_day, priority: p.priority, location: link };
}

/** Tên hạng mục kèm chỉ tiêu gõ nhanh: "Hội thảo x8", "Bài báo ×2", "Seminar 10 lần" → tên + số lần. Không có số thì target = null. */
export function parseGoalName(text: string): { name: string; target: number | null } {
  const t = text.trim().replace(/\s+/g, " ");
  const m = t.match(/^(.*?)\s*(?:[x×*]\s*(\d{1,3})|(\d{1,3})\s*(?:lần|bài|buổi|cái|lượt))\s*$/i);
  const n = m ? Number(m[2] ?? m[3]) : 0;
  if (!m || !m[1].trim() || n < 1 || n > 999) return { name: t, target: null };
  return { name: m[1].trim(), target: n };
}
