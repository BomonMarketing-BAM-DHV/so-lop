// "Theo dự án" ở Việc của tôi: chọn nhóm lớn (vd Học cá nhân), mở dần vào dự án con (vd NCS); mỗi mục con là một thẻ.
// Thuần (không gọi database) để kiểm thử được.
import { vnIso } from "./quick-todo";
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
